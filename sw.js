/* Service worker: guarda la app en el móvil para que abra sin conexión.
 * Responde desde la caché y, si hay internet, se actualiza por detrás.
 * Cambia VERSION cuando publiques cambios importantes.
 */
const VERSION = 'cuadre-v9';
const ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './js/calculations.js',
  './js/store.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async cache => {
      const cached = await cache.match(e.request, { ignoreSearch: true });
      const red = fetch(e.request)
        .then(res => {
          if (res.ok) cache.put(e.request, res.clone());
          return res;
        })
        .catch(() => null);
      if (cached) return cached;
      const res = await red;
      if (res) return res;
      if (e.request.mode === 'navigate') return cache.match('./index.html');
      return Response.error();
    })
  );
});
