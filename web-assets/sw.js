// Forma offline: die App-Dateien kommen aus dem Zwischenspeicher, neue Versionen werden im Hintergrund geholt.
const VERSION = '__VERSION__';
const CACHE = 'forma-' + VERSION;
const OCC = 'forma-occ-1'; // CAD-Kern ändert sich selten, bleibt über Updates hinweg
const CORE = ['./', 'index.html', 'app.js', 'style.css', 'manifold.wasm', 'logo.svg', 'icon.png', 'icon-180.png', 'manifest.webmanifest', 'viewer.js'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('forma-') && k !== CACHE && k !== OCC).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.headers.has('range')) return; // Videos mit Teil-Anfragen direkt laden
  const occ = /\/occ\//.test(req.url);
  e.respondWith(caches.open(occ ? OCC : CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.status === 200) c.put(req, res.clone());
    return res;
  }).catch(() => caches.match('index.html')));
});
