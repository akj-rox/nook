/* Nook — offline cache. Network first so edits show up straight away; cache when offline. */
const CACHE = 'nook-v1';

/** Without this the page reuses its scripts from memory on a refresh and never asks for new ones. */
function alwaysRecheck(res) {
  if (res.status !== 200) return res;
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'no-cache');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Scene videos come from disk anyway and arrive as partial (range) responses, which a cache can't store.
  if (url.pathname.endsWith('.mp4')) return;
  // GitHub Pages lets the browser reuse files for 10 minutes; ask it for the app's own code every time.
  const isCode = /(\/|\.html|\.js|\.css)$/.test(url.pathname);
  e.respondWith(
    fetch(e.request, isCode ? { cache: 'no-cache' } : {})
      .then((res) => {
        // Keep only complete, successful answers, so an error page is never what you get offline.
        if (res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch((err) => console.warn('Nook: not cached', err));
        }
        return isCode ? alwaysRecheck(res) : res;
      })
      .catch(() => caches.match(e.request)),
  );
});
