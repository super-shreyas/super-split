/* super.split service worker. Bump VERSION on every release. */
const VERSION = 'v8';
const CACHE = 'super-split-' + VERSION;
const SHELL = ['./', 'index.html', 'offline.html', 'manifest.webmanifest', 'manifest-lime.webmanifest', 'css/app.css',
  'js/money.js', 'js/assets.js', 'js/icons.js', 'js/avatars.js', 'js/store.js', 'js/links.js', 'js/sync.js', 'js/screens_e.js', 'js/ui.js', 'js/screens_a.js', 'js/screens_b.js',
  'js/screens_c.js', 'js/screens_d.js', 'js/actions.js', 'js/app.js', 'js/tools.js', 'js/pwa.js',
  'assets/mascot.webp', 'assets/you.jpg', 'assets/karan.jpg', 'assets/priya.jpg',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon-180.png', 'icons/favicon-32.png',
  'icons/lime/icon-192.png', 'icons/lime/icon-512.png', 'icons/lime/maskable-512.png', 'icons/lime/apple-touch-icon-180.png', 'icons/lime/favicon-32.png'];

self.addEventListener('install', e => {
  // Activation waits for the user: the page posts SKIP_WAITING after they accept the update prompt.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('super-split-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return;       // never cache live data
  if (req.mode === 'navigate') {            // network-first for pages, cached shell offline
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put('index.html', cp)); return r; })
      .catch(() => caches.match('index.html').then(r => r || caches.match('offline.html'))));
    return;
  }
  if (url.origin === location.origin) {      // same-origin static: cache-first
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); } return r; })));
    return;
  }
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {   // fonts: stale-while-revalidate
    e.respondWith(caches.open(CACHE).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })));
  }
});
