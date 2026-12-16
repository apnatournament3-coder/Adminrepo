/* App-shell service worker: keeps the app openable and shows the offline screen
   instead of a blank/black page when the device has no internet. */
const CACHE = 'apka-shell-v2'
const SHELL = ['/', '/index.html', '/logo.png', '/logo-192.png', '/logo-512.png', '/apple-touch-icon.png', '/favicon.png', '/manifest.webmanifest']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  let url
  try {
    url = new URL(req.url)
  } catch {
    return
  }
  if (url.origin !== self.location.origin) return

  // Page navigations: fresh page when online, cached shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((cache) => cache.put('/index.html', copy)).catch(() => null)
          }
          return res
        })
        .catch(() =>
          caches.match('/index.html').then((cached) => cached || caches.match('/')).then((cached) => cached || Response.error()),
        ),
    )
    return
  }

  // Hashed build assets are immutable: serve from cache first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached
        return fetch(req).then((res) => {
          if (res && res.ok && res.status === 200) {
            const copy = res.clone()
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => null)
          }
          return res
        })
      }),
    )
    return
  }

  // Other same-origin files (logo, sounds, manifest): network first, cache fallback.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.status === 200) {
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => null)
        }
        return res
      })
      .catch(() => caches.match(req).then((cached) => cached || Response.error())),
  )
})
