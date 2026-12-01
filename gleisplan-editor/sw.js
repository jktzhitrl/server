// Service Worker: legt die App beim ersten Aufruf im Cache ab, danach läuft sie ohne Netz.
// Bei jeder Änderung an den Dateien die Versionsnummer erhöhen, damit Geräte die neue Fassung laden.
const VERSION = 'gleisplan-v5';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-180.png',
  'src/app.js',
  'src/autolabel.js',
  'src/bausteine-ui.js',
  'src/bausteine.js',
  'src/bauplan-ui.js',
  'src/bauplan.js',
  'src/bildfahrplan.js',
  'src/demo.js',
  'src/export.js',
  'src/fahrplan-ui.js',
  'src/fahrplan.js',
  'src/fixes.js',
  'src/geometry.js',
  'src/model.js',
  'src/ops.js',
  'src/palette.js',
  'src/renderer.js',
  'src/report.js',
  'src/symbols.js',
  'src/validator.js',
  'src/zusatz.js'
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // erst Netz (neueste Fassung), bei Ausfall den Cache -> Aktualisierungen kommen an, Offline funktioniert trotzdem
  e.respondWith(fetch(e.request).then((r) => { if (r.ok && new URL(e.request.url).origin === location.origin) { const c = r.clone(); caches.open(VERSION).then((x) => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((m) => m || caches.match('index.html'))));
});
