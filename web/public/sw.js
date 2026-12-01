// Offline: app shell is cached on install; API reads are network-first with a cache fallback.
const SHELL = 'pt-shell-v1', DATA = 'pt-data-v1';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/icon.svg', '/manifest.webmanifest']))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/socket.io')) return;
  if (u.pathname.startsWith('/api/')) {
    if (u.pathname.startsWith('/api/me') || u.pathname.startsWith('/api/auth')) return;
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(DATA).then((x) => x.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request, { ignoreVary: true }).then((r) => r || new Response(JSON.stringify({ error: 'offline' }), { status: 503 }))));
    return;
  }
  // assets: cache-first; navigation: network then shell
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).catch(() => caches.match('/'))); return; }
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => { const c = res.clone(); caches.open(SHELL).then((x) => x.put(e.request, c)); return res; })));
});
