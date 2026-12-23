// The app itself is precached. The text recogniser is large, so it is fetched
// and kept the first time it is used.
const VERSION = 'flatbed-1', OCR = 'flatbed-ocr-1';
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'icons/180.png', 'icons/192.png', 'icons/512.png',
  ...['main', 'ui', 'store', 'imaging', 'worker', 'detect', 'process', 'pdf', 'camera', 'crop', 'export', 'ocr'].map(f => `src/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('flatbed-') && n !== VERSION && n !== OCR).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(async hit => {
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok && url.pathname.includes('/vendor/ocr/')) { const copy = res.clone(); e.waitUntil(caches.open(OCR).then(c => c.put(e.request, copy))); }
    return res;
  }));
});
