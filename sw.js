// Service worker: la app abre sin conexión; los cambios se suben al volver la red.
const CACHE = 'barbuuf-v10';
const SHELL = ['/', 'index.html', 'styles.css', 'app.js', 'calc.js', 'charts.js', 'logo.js', 'seed.js', 'i18n.js', 'excel.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png', 'fonts/jost-300.woff2'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // Primero la red (para recibir actualizaciones); sin conexión, la copia guardada
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
