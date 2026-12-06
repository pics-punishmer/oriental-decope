/* Oriental Decope - service worker: makes the app work offline.
   When you change any file, change CACHE_VERSION (and APP_VERSION in app.js) so phones download the update. */
const CACHE_VERSION = '1.0';
const CACHE = 'oriental-decope-' + CACHE_VERSION;
const ASSETS = [
  './', './index.html', './style.css', './core.js', './strings.js', './app.js', './manifest.webmanifest',
  './fonts/cairo.ttf', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png', './icons/favicon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
