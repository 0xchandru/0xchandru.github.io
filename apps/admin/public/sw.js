const CACHE_NAME = 'admin-portfolio-shell-v1';
const OFFLINE_ASSETS = ['/icons/admin-icon-192.png', '/icons/admin-icon-512.png', '/favicon.ico'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(OFFLINE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Never intercept or cache API, auth, or session endpoints
  if (url.pathname.startsWith('/v1/') || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Admin Portfolio — Offline</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#ffffff;color:#0f172a;font-family:system-ui,sans-serif;text-align:center;padding:24px}h1{font-size:1.4rem;margin-bottom:8px;color:#2563eb}p{color:#475569;max-width:360px;line-height:1.5}</style></head><body><main><h1>Admin Portfolio Offline</h1><p>An active internet connection is required to authenticate and manage your portfolio securely.</p></main></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          ),
      ),
    );
    return;
  }

  if (url.pathname.startsWith('/icons/') || url.pathname === '/favicon.ico') {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
  }
});
