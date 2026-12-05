const cacheName = 'folio-app-v3'
const basePath = new URL('.', self.location.href).pathname
const appPath = path => new URL(path.replace(/^\/+/, ''), new URL(basePath, self.location.origin)).pathname
const appUrl = path => new URL(path, new URL(basePath, self.location.origin))
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName)
  const shellPath = appPath('')
  const shell = await fetch(shellPath, {cache:'reload'})
  if (!shell.ok) throw Error('Could not cache Folio')
  const html = await shell.clone().text()
  const assets = Array.from(html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g), match => new URL(match[1], self.location.origin).pathname)
  const fonts = []
  for (const asset of assets.filter(path => path.endsWith('.css'))) {
    const response = await fetch(asset)
    if (!response.ok) throw Error('Could not cache Folio styles')
    const css = await response.text()
    for (const match of css.matchAll(/url\(([^)]+\.woff2)\)/g)) {
      fonts.push(new URL(match[1].replace(/['"]/g, ''), new URL(asset, self.location.origin)).pathname)
    }
  }
  const staticAssets = ['lake.jpg','icon-192.png','icon-512.png','manifest.webmanifest'].map(appPath)
  await cache.addAll([...new Set([...assets, ...fonts, ...staticAssets])])
  await cache.put(shellPath, shell)
  await self.skipWaiting()
})()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('folio-app-') && key !== cacheName) await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match(appPath(''), {ignoreSearch:true})))
    return
  }
  if (url.pathname.startsWith(appPath('assets/')) || ['lake.jpg','manifest.webmanifest','icon-192.png','icon-512.png'].map(appPath).includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName)
      const cached = await cache.match(event.request, {ignoreVary:true})
      if (cached) return cached
      const response = await fetch(event.request)
      if (response.ok) await cache.put(event.request, response.clone())
      return response
    })())
  }
})

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== appPath('share')) return
  event.respondWith((async () => {
    const data = await event.request.formData()
    const share = {
      title: String(data.get('title') || ''),
      text: String(data.get('text') || ''),
      url: String(data.get('url') || ''),
      files: data.getAll('files').filter(file => file instanceof File && file.size > 0 && file.size <= 52428800),
    }
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('folio-v1', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('posts', {keyPath:'id'})
        request.result.createObjectStore('settings')
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('settings', 'readwrite')
        tx.oncomplete = resolve
        tx.onabort = () => reject(tx.error)
        tx.objectStore('settings').put(share, 'incoming-share')
      })
    } finally { db.close() }
    return Response.redirect(appUrl('?shared=1'), 303)
  })().catch(() => Response.redirect(appUrl('?shared=error'), 303)))
})
