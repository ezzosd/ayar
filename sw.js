// Bump this name whenever the service-worker caching rules change.
const CACHE_NAME = 'ayar-static-v10';
const STATIC_ASSETS = ['/', '/index.html', '/gold-price/'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((name) => name.startsWith('ayar-static-') && name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Do not intercept third-party requests. Their own caching/CORS rules apply.
  if (url.origin !== self.location.origin) return;

  // API responses must always be checked against the live source.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request));
    return;
  }

  // Pages: network first, with a cached offline fallback.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
        }
        return response;
      }).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const hit = (await cache.match(request)) || (await cache.match('/index.html'));
        if (!hit) return Response.error();
        // Mark the copy so a cached page can be told apart from a fresh one.
        const body = await hit.blob();
        return new Response(body, {
          status: hit.status,
          headers: { 'Content-Type': hit.headers.get('Content-Type') || 'text/html; charset=utf-8', 'X-Ayar-Cached-Page': '1' }
        });
      })
    );
    return;
  }

  // Same-origin static files: serve the cached copy at once and refresh it in the
  // background. Cache-first without a refresh kept an old /assets/ayar-banner.js alive on
  // phones after the ad switch was flipped, so the page looked ad-free until the cache name
  // changed. The cache name still forces one clean reload when the rules change.
  event.respondWith(
    caches.match(request).then(async (cached) => {
      const network = fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
        }
        return response;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
