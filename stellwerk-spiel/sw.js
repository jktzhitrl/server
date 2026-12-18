// Offline-Betrieb: Dateien beim ersten Besuch speichern, danach erst aus dem Speicher laden.
const SPEICHER = 'stellwerk-v1';
const DATEIEN = ['./', 'index.html', 'css/style.css', 'js/main.js', 'js/game.js', 'js/render.js',
  'data/rosslau.json', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SPEICHER).then(c => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== SPEICHER).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
// Netz zuerst, damit neue Versionen sofort ankommen; ohne Netz der gespeicherte Stand.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok && new URL(e.request.url).origin === location.origin) {
        const kopie = r.clone();
        caches.open(SPEICHER).then(c => c.put(e.request, kopie));
      }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
