import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import JSZip from 'jszip'

const baseURL = process.env.FOLIO_URL || 'http://127.0.0.1:3000'
const binary = process.env.CHROMIUM_PATH || '/usr/bin/chromium'
const screenshotDir = process.env.FOLIO_SCREENSHOTS
async function browserSession(run, options = {}) {
  const browser = await chromium.launch({executablePath: binary, args:['--no-sandbox', ...options.args ?? []]})
  try {
    const context = await browser.newContext({baseURL, viewport:{width:1440,height:1000}, ...options.context})
    const page = await context.newPage()
    await page.goto('/')
    await page.getByText('A morning at Lago di Braies.', {exact:false}).waitFor()
    await run(page, context)
  } finally { await browser.close() }
}
const entry = (page, text) => page.locator('article').filter({hasText:text})
const selectFile = (page, files) => page.locator('input[type=file]').first().setInputFiles(files)
async function publish(page, text) {
  if (text) await page.getByLabel('Entry text').fill(text)
  await page.getByRole('button',{name:'Add entry'}).click()
  await page.getByText('Entry added to your timeline',{exact:true}).waitFor()
}
test('timeline, images, mixed media, edit, delete, search, export and restore', async () => {
  await browserSession(async (page, context) => {
    if (screenshotDir) {
      await page.getByAltText('Lago di Braies',{exact:true}).evaluate(image => image.decode())
      await page.screenshot({path:screenshotDir+'/desktop.png'})
    }
    await publish(page,'Train window notes')
    await entry(page,'Train window notes').waitFor()
    const image = {name:'window.jpg', mimeType:'image/jpeg', buffer:await readFile('public/lake.jpg')}
    await selectFile(page,image)
    await publish(page)
    await page.locator('article img[alt="window.jpg"]').waitFor()
    await selectFile(page,[image,{...image,name:'window-two.jpg'}])
    await publish(page,'Mountain photos')
    await entry(page,'Mountain photos').locator('img').nth(1).waitFor()
    await page.reload()
    await entry(page,'Mountain photos').waitFor()
    const note = entry(page,'Train window notes')
    await note.getByRole('button',{name:'Bookmark entry'}).click()
    await note.getByRole('button',{name:'Remove bookmark'}).waitFor()
    await page.getByRole('button',{name:'Bookmarks',exact:true}).click()
    await note.waitFor()
    await note.getByRole('button',{name:'Remove bookmark'}).click()
    await note.waitFor({state:'detached'})
    await page.getByLabel('Search archive').fill('Train window')
    await note.waitFor()
    assert.equal(await page.locator('article').count(),1)
    await note.getByRole('button',{name:'Entry options'}).click()
    await page.getByRole('button',{name:'Edit entry'}).click()
    await page.getByLabel('Entry text').fill('Edited train notes')
    await page.getByRole('button',{name:'Save changes'}).click()
    await entry(page,'Edited train notes').waitFor()
    await page.getByRole('button',{name:'Photos',exact:true}).click()
    await entry(page,'Edited train notes').waitFor({state:'detached'})
    await page.getByRole('button',{name:'Rediscover',exact:true}).click()
    await page.locator('article').first().waitFor()
    await page.getByRole('button',{name:'Reshuffle'}).click()
    await page.getByText('No unseen entries', {exact:false}).waitFor()
    await page.getByRole('button',{name:'Archive',exact:true}).click()
    await page.getByLabel('Jump to date').fill('2026-08-24')
    await entry(page,'Lago di Braies').waitFor()
    assert.equal(await page.locator('article').count(),1)
    await page.getByRole('button',{name:'Settings',exact:true}).click()
    await page.getByRole('button',{name:'Use dark theme'}).click()
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark')
    const downloaded = page.waitForEvent('download')
    await page.getByRole('button',{name:'Export archive'}).click()
    const download = await downloaded
    const zip = await JSZip.loadAsync(await readFile(await download.path()))
    const archive = JSON.parse(await zip.file('archive.json').async('string'))
    assert.equal(archive.posts.find(post => post.text === 'Mountain photos').media.length,2)
    assert.ok(await zip.file('archive.md').async('string'))
    const second = await context.browser().newPage({baseURL})
    await second.goto('/')
    await second.getByRole('button',{name:'Settings',exact:true}).click()
    await second.getByLabel('Restore from ZIP').setInputFiles({name:'backup.zip',mimeType:'application/zip',buffer:await readFile(await download.path())})
    await second.getByText('Archive restored',{exact:true}).waitFor()
    await second.getByRole('button',{name:'Timeline',exact:true}).click()
    await entry(second,'Mountain photos').waitFor()
    await page.getByRole('button',{name:'Timeline',exact:true}).click()
    await entry(page,'Mountain photos').getByRole('button',{name:'Entry options'}).click()
    await page.getByRole('button',{name:'Delete entry',exact:true}).click()
    await page.getByRole('dialog').getByRole('button',{name:'Delete entry',exact:true}).click()
    await entry(page,'Mountain photos').waitFor({state:'detached'})
  })
})
test('media validation, microphone capture and video playback', async () => {
  await browserSession(async page => {
    await selectFile(page,{name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('invalid')})
    await page.getByRole('alert').getByText('Choose a supported image',{exact:false}).waitFor()
    await page.getByLabel('Dismiss error').click()
    const temporary = await mkdtemp(join(tmpdir(), 'folio-upload-'))
    try {
      const oversized = join(temporary, 'large.jpg')
      await writeFile(oversized, '')
      await truncate(oversized, 52428801)
      await selectFile(page,oversized)
      await page.getByRole('alert').getByText('Choose a supported image',{exact:false}).waitFor()
    } finally { await rm(temporary, {recursive:true}) }
    await page.getByRole('button',{name:'Record audio',exact:true}).click()
    await page.getByRole('button',{name:'Stop recording'}).waitFor()
    await page.getByText('0:01',{exact:true}).waitFor()
    await page.getByRole('button',{name:'Stop recording'}).click()
    await page.locator('.draft-media audio').waitFor()
    await publish(page,'Sound journal')
    await entry(page,'Sound journal').locator('audio').evaluate(async audio => { await audio.play(); audio.pause() })
    if (process.env.FOLIO_TEST_VIDEO) {
      await selectFile(page,process.env.FOLIO_TEST_VIDEO)
      await publish(page,'Video journal')
      await entry(page,'Video journal').locator('video').evaluate(async video => { await video.play(); video.pause() })
    }
  },{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
})
test('mobile navigation, local draft and denied microphone', async () => {
  await browserSession(async page => {
    await page.addInitScript(() => Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {value:async () => { throw new DOMException('Permission denied','NotAllowedError') }}))
    await page.reload()
    const mobile = page.getByRole('navigation',{name:'Mobile navigation'})
    await mobile.waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390)
    if (screenshotDir) {
      await page.getByAltText('Lago di Braies',{exact:true}).evaluate(image => image.decode())
      await page.screenshot({path:screenshotDir+'/mobile.png'})
    }
    await mobile.getByRole('button',{name:'Capture'}).click()
    await page.getByLabel('Entry text').fill('Draft on my phone')
    await page.getByRole('button',{name:'Record audio',exact:true}).click()
    await page.getByRole('alert').getByText('Could not start recording.',{exact:false}).waitFor()
    await page.reload()
    await page.waitForFunction(() => document.querySelector('textarea')?.value === 'Draft on my phone')
  },{context:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}})
})

test('display name can be changed in settings and persists across reloads', async () => {
  await browserSession(async page => {
    assert.equal(await page.locator('.profile strong').textContent(),'You')
    await page.getByRole('button',{name:'Settings',exact:true}).click()
    const name = page.getByLabel('Display name')
    await name.fill('Jamie Rivera')
    await page.getByRole('button',{name:'Timeline',exact:true}).click()
    assert.equal(await page.locator('.profile strong').textContent(),'Jamie Rivera')
    assert.equal(await page.locator('.post-head strong').first().textContent(),'Jamie Rivera')
    await page.reload()
    await page.getByRole('button',{name:'Settings',exact:true}).click()
    assert.equal(await page.getByLabel('Display name').inputValue(),'Jamie Rivera')
  })
})

test('production shell supports offline drafts and receives shared content', {skip: !process.env.FOLIO_PWA_URL}, async () => {
  const browser = await chromium.launch({executablePath:binary,args:['--no-sandbox']})
  try {
    const context = await browser.newContext({baseURL:process.env.FOLIO_PWA_URL})
    const page = await context.newPage()
    await page.goto('/')
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
    const form = page.locator('#test-share')
    await page.evaluate(() => {
      const element = document.createElement('form')
      element.id = 'test-share'
      element.method = 'post'
      element.enctype = 'multipart/form-data'
      element.action = '/share'
      const text = document.createElement('input')
      text.name = 'text'
      text.value = 'Shared field notes'
      element.append(text)
      document.body.append(element)
    })
    await form.evaluate(element => element.submit())
    await page.waitForFunction(() => document.querySelector('textarea')?.value === 'Shared field notes')
    await context.setOffline(true)
    await page.getByLabel('Entry text').fill('Offline field notes')
    await page.waitForFunction(async () => {
      const request = indexedDB.open('folio-v1')
      const db = await new Promise(resolve => { request.onsuccess = () => resolve(request.result) })
      const lookup = db.transaction('settings').objectStore('settings').get('draft:demo')
      return new Promise(resolve => {
        lookup.onsuccess = () => { db.close(); resolve(lookup.result?.text === 'Offline field notes') }
      })
    })
    await page.reload()
    await page.getByText('Offline. Drafts stay on this device.').waitFor()
    await page.waitForFunction(() => document.querySelector('textarea')?.value === 'Offline field notes')
  } finally { await browser.close() }
})
