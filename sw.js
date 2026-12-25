// Guarda solo los archivos de la app para que abra sin conexión. Nunca guarda correos.
const CACHE = 'correo-v11';
const ARCHIVOS = ['./', 'index.html', 'estilo.css', 'config.js', 'reglas.js', 'accesos.js', 'app.js', 'manifest.webmanifest', 'icono-192.png', 'icono.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && !new URL(e.request.url).search) { const copia = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copia))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
