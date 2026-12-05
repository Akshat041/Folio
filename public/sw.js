const cacheName = 'folio-app-v2'
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName)
  const shell = await fetch('/', {cache:'reload'})
  if (!shell.ok) throw Error('Could not cache Folio')
  const html = await shell.clone().text()
  const assets = Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g), match => match[1])
  const fonts = []
  for (const asset of assets.filter(path => path.endsWith('.css'))) {
    const response = await fetch(asset)
    if (!response.ok) throw Error('Could not cache Folio styles')
    const css = await response.text()
    for (const match of css.matchAll(/url\(([^)]+\.woff2)\)/g)) {
      fonts.push(new URL(match[1].replace(/['"]/g, ''), new URL(asset, self.location.origin)).pathname)
    }
  }
  await cache.addAll([...new Set([...assets, ...fonts, '/lake.jpg','/icon-192.png','/icon-512.png','/manifest.webmanifest'])])
  await cache.put('/', shell)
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
    event.respondWith(fetch(event.request).catch(() => caches.match('/')))
    return
  }
  if (url.pathname.startsWith('/assets/') || ['/lake.jpg','/manifest.webmanifest','/icon-192.png','/icon-512.png'].includes(url.pathname)) {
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
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== '/share') return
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
    return Response.redirect(new URL('/?shared=1', self.location.origin), 303)
  })().catch(() => Response.redirect(new URL('/?shared=error', self.location.origin), 303)))
})
