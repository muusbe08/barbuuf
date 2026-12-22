// Service worker: la app abre al instante (desde la copia guardada) y sin conexión.
// Los archivos se sirven de la caché y se renuevan por detrás; cada versión nueva usa otro nombre
// de caché, así que al publicar se descarga entera y la app se recarga sola con lo nuevo.
const CACHE = 'barbuuf-v14';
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

// Subida en segundo plano (Android/Chrome): si se guardó algo sin conexión, el navegador avisa
// aquí en cuanto vuelve la red, aunque la app esté cerrada, y se envía la «bandeja de salida».
const idb = (fn) => new Promise((ok, ko) => {
  const q = indexedDB.open('barbuuf', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('kv');
  q.onerror = () => ko(q.error);
  q.onsuccess = () => { const db = q.result, tx = db.transaction('kv', 'readwrite'), r = fn(tx.objectStore('kv')); tx.oncomplete = () => { db.close(); ok(r && r.result); }; tx.onerror = () => { db.close(); ko(tx.error); }; };
});
async function flushOutbox() {
  const o = await idb((st) => st.get('outbox'));
  if (!o) return;
  const r = await fetch('/api/data', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'x-pin': o.pin || '' }, body: JSON.stringify({ data: o.data, v: o.v }) });
  // 409 = alguien cambió algo mientras tanto: la app lo fusiona al abrirse (sus datos siguen guardados en el móvil)
  if (r.ok || r.status === 409 || r.status === 401) await idb((st) => st.delete('outbox'));
  else throw new Error('reintentar');
}
self.addEventListener('sync', (e) => { if (e.tag === 'bb-push') e.waitUntil(flushOutbox()); });
