/* Vimocol · Sistema del equipo · copia de las páginas para usar sin señal en obra.
 * Solo guarda archivos de este sitio (páginas, estilos, scripts). Nunca guarda respuestas de Supabase.
 * Estrategia: primero la red; si no hay señal, la última copia guardada.
 */
const CACHE = 'vm-equipo-v1';
const BASICOS = ['/', '/proyectos', '/proyecto', '/cortes', '/inventario',
  '/css/base.css', '/css/cortes.css', '/css/proyecto.css',
  '/js/vendor/supabase.js', '/js/vendor/jspdf.umd.min.js', '/js/config.js', '/js/sesion.js',
  '/js/catalogo.js', '/js/vanos-motor.js', '/js/proyectos.js', '/js/proyecto.js', '/js/cotizacion-pdf.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(BASICOS.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  const llave = r.mode === 'navigate' ? u.pathname : u.pathname + u.search;
  e.respondWith(fetch(r).then(res => {
    if (res.ok && res.type === 'basic') { const copia = res.clone(); caches.open(CACHE).then(c => c.put(llave, copia)); }
    return res;
  }).catch(() => caches.match(llave).then(m => m || caches.match(u.pathname)).then(m => m || new Response('Sin conexión y sin copia guardada de esta página.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))));
});
