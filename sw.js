/* Nook — offline cache. Network first so edits show up straight away; cache when offline. */
const CACHE = 'nook-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Scene videos come from disk anyway and arrive as partial (range) responses, which a cache can't store.
  if (url.pathname.endsWith('.mp4')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        // Keep only complete, successful answers, so an error page is never what you get offline.
        if (res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch((err) => console.warn('Nook: not cached', err));
        }
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
