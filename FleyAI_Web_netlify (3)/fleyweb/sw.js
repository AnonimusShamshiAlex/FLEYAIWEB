/* FLEY AI Web — оффлайн-оболочка (PWA). API-запросы, прокси и сторонние домены не кэшируются. */
const V = 'fley-v3';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/core.js', 'js/tools.js', 'js/app.js', 'kb.json', 'manifest.webmanifest', 'icons/favicon.svg', 'icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/.netlify/')) return;
  // сначала сеть (чтобы обновления доходили), при отсутствии сети — кэш
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('index.html'))));
});
