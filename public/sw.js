// Keeps the app itself and pictures on the device, so decks open without internet. New versions always win.
const APP = 'tejas-app-1', FILES = 'tejas-files-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== APP && x !== FILES).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
const keep = async (name, req, res, max) => { if (res.ok) { const c = await caches.open(name); await c.put(req, res.clone()); const all = await c.keys(); for (const old of all.slice(0, Math.max(0, all.length - max))) await c.delete(old); } return res; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/files/')) return e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((x) => keep(FILES, e.request, x, 400))));
  if (u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') return e.respondWith(fetch(e.request).then((x) => keep(APP, '/', x, 300)).catch(async () => (await caches.match('/')) || Response.error()));
  if (u.pathname.startsWith('/assets/')) return e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((x) => keep(APP, e.request, x, 300))));
  e.respondWith(fetch(e.request).then((x) => keep(APP, e.request, x, 300)).catch(async () => (await caches.match(e.request)) || Response.error()));
});
