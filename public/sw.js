const CACHE_PREFIX = 'alphaplay-shell-'
const CACHE_NAME = `${CACHE_PREFIX}__ALPHAPLAY_BUILD_ID__`
const OFFLINE_URL = '/offline.html'
const CORE_URLS = [
  '/',
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/favicon.svg',
  '/audio/alphaplay-intro.wav',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/apple-touch-icon.png',
]

self.addEventListener('install', event => {
  // Activate the new shell as soon as it is precached instead of waiting
  // for every PWA window to close, so a fixed build reaches installed
  // PWAs on their next launch rather than stranding them on a stale
  // (possibly broken) shell.
  self.skipWaiting()
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)
    const shellResponse = await fetch('/', { cache: 'reload' })
    if (!shellResponse.ok) throw new Error('Unable to precache the ALPHAPLAY application shell.')
    await cache.put('/', shellResponse.clone())
    const html = await shellResponse.text()
    const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g)]
      .map(match => new URL(match[1], self.location.origin).href)
      .filter(url => new URL(url).origin === self.location.origin)
    await cache.addAll([...CORE_URLS.slice(1), ...assets])
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys
      .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (
    request.method !== 'GET'
    || url.origin !== self.location.origin
    || url.pathname.startsWith('/api/')
    || url.pathname === '/api'
    || url.pathname === '/admin'
    || url.pathname.startsWith('/admin/')
  ) return

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        if (response.ok && url.pathname === '/') {
          const cache = await caches.open(CACHE_NAME)
          await cache.put('/', response.clone())
        }
        return response
      } catch {
        if (url.pathname.startsWith('/watch/')) {
          return await caches.match(OFFLINE_URL)
        }
        return await caches.match('/') || await caches.match(OFFLINE_URL)
      }
    })())
    return
  }

  if (url.pathname.startsWith('/assets/') || /\.(?:css|js|svg|png|ico|wav|webmanifest)$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cached = await caches.match(request)
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME)
        await cache.put(request, response.clone())
      }
      return response
    })())
  }
})
