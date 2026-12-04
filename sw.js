/* Shivaaye Dental — offline shell service worker.
   Strategy: network-first for page HTML (always fresh when online),
   cache-first for hashed /assets and images (immutable), stale-while-
   revalidate for other same-origin GETs. Versioned cache: bump
   CACHE_VERSION on breaking changes; old caches are deleted on activate.
   HashRouter-safe: navigations all serve index.html, cached as './'. */
const CACHE_VERSION = 'shivaaye-v38'
const CORE = ['./', './index.html', './manifest.json', './logo-symbol.png', './favicon.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return // fonts/maps: leave to network

  // Page navigations: network-first, fall back to cached shell offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE_VERSION).then((cache) => cache.put('./index.html', copy))
          }
          return res
        })
        .catch(() => caches.match('./index.html'))
    )
    return
  }

  // Hashed build assets: cache-first (the hash in the name means the
  // file never changes in place).
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy))
            }
            return res
          })
      )
    )
    return
  }

  // Images have stable names (doctor-hero.jpg etc.) and CAN be replaced
  // in place, so cache-first would serve a stale photo forever.
  // Stale-while-revalidate: instant from cache, refreshed in background.
  if (/\.(png|jpe?g|webp|svg|ico)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((hit) => {
        const network = fetch(request)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy))
            }
            return res
          })
          .catch(() => hit)
        return hit || network
      })
    )
    return
  }

  // Everything else same-origin: stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy))
          }
          return res
        })
        .catch(() => hit)
      return hit || network
    })
  )
})
