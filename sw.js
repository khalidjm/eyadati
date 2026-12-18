// Bump V on every release, or installed copies keep the old files.
const V = 'eyadati-v4';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'logic.js', 'store.js', 'ui.js', 'registry.js', 'patients.js', 'appts.js',
  'finance.js', 'rx.js', 'comms.js', 'settings.js', 'draw.js', 'cloud.js', 'config.js', 'account.js', 'manifest.webmanifest', 'icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'fonts/Alexandria-arabic.woff2', 'fonts/Alexandria-latin.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
// Other apps share the github.io origin: delete only this app's old caches.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('eyadati-') && k !== V).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
