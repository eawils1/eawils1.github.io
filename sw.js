const root = self.registration.scope
const prefix = 'linger-reader:' + encodeURIComponent(root) + ':'
const edition = '3af8d7f2bb9f6540117048bf4a53c489'
const name = prefix + edition
const assets = ["manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png"].map(file => new URL(file, root).href)
const index = new URL('index.html', root).href

// Don't replace a working offline copy during a partial upload or a CDN rollout.
// The marker is at the start, so a large illustrated book needn't be decoded.
async function matchesEdition(response) {
  if (!response || !response.body) return false
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let head = ''
  try {
    while (head.length < 4096) {
      const {done, value} = await reader.read()
      if (done) break
      head += decoder.decode(value.subarray(0, 4096), {stream: true})
      if (head.includes('name="linger-edition" content="' + edition + '"')) return true
    }
    return false
  } finally {
    reader.cancel().catch(() => {})
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(name)
    try {
      await cache.addAll([root, ...assets].map(url => new Request(url, {cache: 'no-cache'})))
      if (!await matchesEdition(await cache.match(root))) throw Error('Edition unavailable')
      await self.skipWaiting()
    } catch (error) {
      await caches.delete(name)
      throw error
    }
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== name) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

async function openBook(request) {
  try {
    const response = await fetch(request, {cache: 'no-cache'})
    if (response.status < 500) return response
    return await caches.match(root, {cacheName: name}) || response
  } catch (error) {
    const book = await caches.match(root, {cacheName: name})
    if (book) return book
    throw error
  }
}

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  url.search = ''
  url.hash = ''
  if (request.mode === 'navigate' && (url.href === root || url.href === index)) {
    event.respondWith(openBook(request))
  } else if (assets.includes(url.href)) {
    event.respondWith(caches.match(url.href, {cacheName: name}).then(hit => hit || fetch(request)))
  }
})
