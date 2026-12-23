// The app itself is precached. The PDF, QR and text libraries are large, so each
// is fetched and kept the first time it is used.
const VERSION = 'flatbed-5', LIBS = 'flatbed-ocr-1', SHARED = 'flatbed-shared';
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'icons/180.png', 'icons/192.png', 'icons/512.png',
  ...['main', 'app', 'ui', 'store', 'imaging', 'worker', 'detect', 'process', 'marks', 'pdf', 'pdfkit', 'zip', 'office', 'camera', 'crop', 'export', 'ocr', 'text', 'pick', 'name', 'print', 'install', 'lock', 'backup', 'views/home', 'views/files', 'views/doc', 'views/page', 'views/mark', 'views/scan', 'views/tools', 'views/settings'].map(f => `src/${f}.js`), 'vendor/qr/jsqr.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const first = (await caches.keys()).includes('flatbed-1'); // replacing version 1: pages that are open still show it, so reload them once
  await caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('flatbed-') && ![VERSION, LIBS, SHARED].includes(n)).map(n => caches.delete(n)))).then(() => self.clients.claim());
  if (first) for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));
async function receive(request) { // files shared from another app wait here until the page picks them up
  const box = await caches.open(SHARED), files = (await request.formData()).getAll('files').filter(f => f.size);
  await Promise.all(files.map((f, i) => box.put(`shared/${Date.now()}-${i}`, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'Shared') } }))));
  return Response.redirect('./#/shared', 303);
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url); if (url.origin !== location.origin) return;
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) { e.respondWith(receive(e.request)); return; }
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(async hit => {
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok && url.pathname.includes('/vendor/')) { const copy = res.clone(); e.waitUntil(caches.open(LIBS).then(c => c.put(e.request, copy))); }
    return res;
  }));
});
