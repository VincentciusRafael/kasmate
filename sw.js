/* KasMate service worker: offline app shell + runtime cache for CDN extras.
 * /api/* is ALWAYS network-only and never cached. */
const CACHE = 'kasmate-shell-v2';
const RUNTIME = 'kasmate-runtime-v1';
const SHELL = [
  '/',
  '/index.html',
  '/css/style.css',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/js/icons.js',
  '/js/country-rules.js',
  '/js/data.js',
  '/js/storage.js',
  '/js/calculator.js',
  '/js/transactions.js',
  '/js/parser.js',
  '/js/receipt-parser.js',
  '/js/image-processor.js',
  '/js/invoices.js',
  '/js/animations.js',
  '/js/charts.js',
  '/js/three-scene.js',
  '/js/ui.js',
  '/js/i18n.js',
  '/js/ai-parser.js',
  '/js/pwa.js',
  '/js/views-dashboard.js',
  '/js/views-smart-entry.js',
  '/js/views-cashbook.js',
  '/js/views-tax.js',
  '/js/views-invoices.js',
  '/js/views-misc.js',
  '/js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Smart Draft endpoint must never be served from cache: offline mode falls back on the client.
  if (url.pathname.startsWith('/api/')) return;

  // Cross-origin CDN assets (Tailwind, fonts, Chart.js, Three.js, Tesseract and its language data):
  // cache after first successful load so offline mode keeps those extras.
  if (url.origin !== self.location.origin) {
    if (url.protocol !== 'https:') return;
    event.respondWith(
      caches.open(RUNTIME).then((cache) => cache.match(req).then((cached) => {
        const network = fetch(req).then((res) => {
          if (res && (res.status === 200 || res.type === 'opaque')) cache.put(req, res.clone());
          return res;
        }).catch(() => cached || Response.error());
        return cached || network;
      }))
    );
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
