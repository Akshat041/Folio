import { openDB } from 'idb'
import { createClient } from '@supabase/supabase-js'
import JSZip from 'jszip'

export type Media = { id: string; kind: 'image' | 'audio' | 'video' | 'link'; name: string; url?: string; blob?: Blob; path?: string }
export type Post = { id: string; text: string; tags: string[]; date: string; bookmarked: boolean; media: Media[] }
export type Draft = Pick<Post, 'text' | 'tags' | 'media'>
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const configured = Boolean(url || key)
export const cloud = url && key ? createClient(url, key) : null
const db = () => openDB('folio-v1', 1, { upgrade(database) { database.createObjectStore('posts', { keyPath: 'id' }); database.createObjectStore('settings') } })
const sample: Post[] = [
  { id: 'lake', text: 'A morning at Lago di Braies. We got there before the boats went out, and for a little while the whole lake felt like it belonged to the fog.', date: '2026-08-24T08:42:00', tags: ['travel', 'slow mornings'], bookmarked: false, media: [{ id: 'lake-image', kind: 'image', name: 'Lago di Braies', url: '/lake.jpg' }] },
  { id: 'note', text: 'A small reminder to leave a little space between things. A walk without headphones, coffee without a screen, a morning without a plan.', date: '2026-08-22T09:30:00', tags: ['notes'], bookmarked: false, media: [] },
  { id: 'link', text: 'Something to come back to when I need a fresh perspective.', date: '2025-12-05T11:00:00', tags: ['reading'], bookmarked: true, media: [{id: 'reading', kind: 'link', name: 'The Marginalian', url: 'https://www.themarginalian.org/'}] },
]
export async function list() {
  if (cloud) {
    const posts: Post[] = []
    for (let offset = 0;; offset += 100) {
      const { data, error } = await cloud.from('posts').select('entry').order('created_at', { ascending: false }).order('id').range(offset, offset + 99)
      if (error) throw error
      posts.push(...data.map(row => row.entry as Post))
      if (data.length < 100) return posts
    }
  }
  const database = await db()
  const tx = database.transaction(['posts', 'settings'], 'readwrite')
  if (!await tx.objectStore('settings').get('seeded')) {
    for (const post of sample) await tx.objectStore('posts').put(post)
    await tx.objectStore('settings').put(true, 'seeded')
  }
  const posts = await tx.objectStore('posts').getAll() as Post[]
  await tx.done
  return posts.sort((a,b) => Date.parse(b.date) - Date.parse(a.date))
}
export async function save(post: Post, owner: string, previous?: Post, progress?: (completed: number, total: number) => void) {
  if (!cloud) { await (await db()).put('posts', post); return }
  const uploaded: string[] = []
  const total = post.media.filter(item => item.blob).length
  if (total) progress?.(0, total)
  try {
    const media = await Promise.allSettled(post.media.map(async item => {
      if (!item.blob) return item
      const path = owner + '/' + post.id + '/' + item.id
      const { error } = await cloud!.storage.from('media').upload(path, item.blob, { contentType: item.blob.type })
      if (error) throw error
      uploaded.push(path)
      progress?.(uploaded.length, total)
      return { id: item.id, kind: item.kind, name: item.name, path }
    }))
    const attachments = media.map(result => { if (result.status === 'rejected') throw result.reason; return result.value })
    const { error } = await cloud.from('posts').upsert({ id: post.id, user_id: owner, created_at: post.date, entry: {...post, media: attachments} })
    if (error) throw error
  } catch (error) {
    if (uploaded.length) await cloud.storage.from('media').remove(uploaded)
    throw error
  }
  await cleanup(previous?.media.filter(item => !post.media.some(next => next.id === item.id)) ?? [])
}
async function cleanup(media: Media[]) {
  const paths = media.flatMap(item => item.path ? [item.path] : [])
  if (!cloud || !paths.length) return
  const { error } = await cloud.storage.from('media').remove(paths)
  if (error) throw new Error('The post was saved, but some original files could not be removed from storage.')
}
export async function remove(post: Post) {
  if (!cloud) { await (await db()).delete('posts', post.id); return }
  const { error } = await cloud.from('posts').delete().eq('id', post.id)
  if (error) throw error
  await cleanup(post.media)
}
export function safeUrl(value: string) {
  try { const parsed = new URL(value); return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : '' } catch { return '' }
}
export async function mediaUrl(item: Media) {
  if (item.blob) return URL.createObjectURL(item.blob)
  if (item.path && cloud) {
    const { data, error } = await cloud.storage.from('media').createSignedUrl(item.path, 3600)
    if (error) throw error
    return data.signedUrl
  }
  return item.url?.startsWith('/') && !item.url.startsWith('//') ? item.url : safeUrl(item.url ?? '')
}
export async function readDraft(owner: string) { return (await db()).get('settings', 'draft:' + owner) as Promise<Draft | undefined> }
export async function writeDraft(owner: string, draft?: Draft) { const database = await db(); if (draft) await database.put('settings', draft, 'draft:' + owner); else await database.delete('settings','draft:' + owner) }
export async function exportArchive(posts: Post[]) {
  const zip = new JSZip()
  const copy = []
  for (const post of posts) {
    const media = []
    for (const item of post.media) {
      const { blob, id, kind, name, url } = item
      const metadata = {id, kind, name, url}
      if (item.kind === 'link') { media.push(metadata); continue }
      const source = blob ? '' : await mediaUrl(item)
      let contents = blob
      if (!contents) { const response = await fetch(source); if (!response.ok) throw new Error('Could not download ' + item.name); contents = await response.blob() }
      const file = 'media/' + post.id + '/' + item.id + '-' + item.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      zip.file(file, contents)
      media.push({ ...metadata, url: undefined, file, mime: contents.type, bytes: contents.size })
    }
    copy.push({...post, media})
  }
  zip.file('archive.json', JSON.stringify({ version: 1, posts: copy }, null, 2))
  zip.file('archive.md', posts.map(post => '## ' + post.date + '\n\n' + post.text + '\n\n' + post.tags.map(tag => '#' + tag).join(' ')).join('\n\n'))
  const uri = URL.createObjectURL(await zip.generateAsync({type:'blob'}))
  const link = document.createElement('a')
  link.href = uri; link.download = 'folio-archive.zip'; link.click()
  setTimeout(() => URL.revokeObjectURL(uri), 1000)
}

export async function importArchive(file: File, owner: string, progress: (completed: number, total: number) => void) {
  const zip = await JSZip.loadAsync(file)
  const manifest = zip.file('archive.json')
  if (!manifest) throw new Error('The ZIP does not contain archive.json.')
  const data = JSON.parse(await manifest.async('string'))
  if (data.version !== 1 || !Array.isArray(data.posts)) throw new Error('Unsupported Folio archive format.')
  const existing = new Set((await list()).map(post => post.id))
  let completed = 0
  for (const entry of data.posts) {
    if (typeof entry.id !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(entry.id) || typeof entry.text !== 'string' || typeof entry.date !== 'string' || !Number.isFinite(Date.parse(entry.date)) || !Array.isArray(entry.tags) || !entry.tags.every((tag: unknown) => typeof tag === 'string') || !Array.isArray(entry.media)) throw new Error('Invalid entry in archive.')
    if (!existing.has(entry.id)) {
      const media: Media[] = []
      for (const item of entry.media) {
        if (typeof item.id !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(item.id) || typeof item.name !== 'string') throw new Error('Invalid attachment metadata.')
        if (item.kind === 'link') {
          const url = safeUrl(item.url)
          if (!url) throw new Error('Invalid saved link.')
          media.push({ id:item.id, kind:'link', name:item.name, url })
        } else {
          const source = typeof item.file === 'string' && item.file.startsWith('media/' + entry.id + '/') ? zip.file(item.file) : null
          if (!source || !['image','audio','video'].includes(item.kind) || typeof item.mime !== 'string' || !item.mime.startsWith(item.kind + '/') || !Number.isSafeInteger(item.bytes) || item.bytes <= 0 || item.bytes > 52428800) throw new Error('Invalid media attachment.')
          const bytes = await source.async('arraybuffer')
          if (bytes.byteLength !== item.bytes) throw new Error('Attachment size does not match the archive manifest.')
          media.push({ id:item.id, kind:item.kind, name:item.name, blob:new Blob([bytes], {type:item.mime}) })
        }
      }
      await save({id:entry.id, text:entry.text, date:entry.date, tags:entry.tags, bookmarked:entry.bookmarked === true, media}, owner)
      existing.add(entry.id)
    }
    progress(++completed, data.posts.length)
  }
}

export async function receiveShare(existing: Draft): Promise<Draft> {
  const tx = (await db()).transaction('settings', 'readwrite')
  const share = await tx.store.get('incoming-share') as {title: string; text: string; url: string; files: File[]} | undefined
  if (!share) { await tx.done; return existing }
  await tx.store.delete('incoming-share')
  await tx.done
  const url = safeUrl(share.url || share.text.trim())
  const text = [existing.text, share.text === url ? '' : share.text || (url ? '' : share.title)].filter(Boolean).join('\n\n')
  const media = [...existing.media]
  if (url) media.push({id:crypto.randomUUID(), kind:'link', name:share.title || url, url})
  for (const file of share.files) {
    const kind = file.type.split('/')[0]
    if (kind === 'image' || kind === 'audio' || kind === 'video') {
      media.push({id:crypto.randomUUID(), kind, name:file.name, blob:file})
    }
  }
  return {...existing, text, media}
}
