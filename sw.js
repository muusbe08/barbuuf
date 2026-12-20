// Service worker: la app abre al instante (desde la copia guardada) y sin conexión.
// Los archivos se sirven de la caché y se renuevan por detrás; cada versión nueva usa otro nombre
// de caché, así que al publicar se descarga entera y la app se recarga sola con lo nuevo.
const CACHE = 'barbuuf-v12';
const SHELL = ['/', 'index.html', 'styles.css', 'app.js', 'calc.js', 'charts.js', 'logo.js', 'seed.js', 'i18n.js', 'revisor.js', 'excel.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'fonts/jost-300.woff2'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('barbuuf-v') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  const key = e.request.mode === 'navigate' ? 'index.html' : e.request;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(key, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok && r.type === 'basic') c.put(key, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }       // rápido: copia guardada, se renueva por detrás
    return net.catch(() => c.match('index.html'));
  }));
});
