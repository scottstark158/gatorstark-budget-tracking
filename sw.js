// Opens the app without a connection. Uses the newest files when the network answers within 3 seconds.
const CACHE = 'spending-v1';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'store.js', 'config.js', 'firebase.js', 'font.woff2',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('spending-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => {
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    });
    if (!saved) return net;
    net.catch(() => {});
    const late = new Promise(done => setTimeout(done, 3000, saved));
    return Promise.race([net.then(r => r.ok ? r : saved).catch(() => saved), late]);
  })());
});
