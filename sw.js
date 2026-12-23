/* Service worker. Para publicar una versión nueva: cambia VERSION. Solo cachea archivos de la app; los registros están en IndexedDB y no se tocan. */
var VERSION = 'v3-2-0';
var CACHE = 'bm-' + VERSION;
var FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'plan.json', 'js/store.js', 'js/timer.js', 'js/app.js', 'js/fase3.js', 'fichas.json',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'img/tabla.jpg', 'img/presa_prof4.svg', 'img/presa_media4.svg', 'img/presa_ag3m.svg', 'img/presa_romo20.svg', 'img/presa_cazo.svg'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('bm-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('message', function (e) { if (e.data === 'skipWaiting') self.skipWaiting(); if (e.data === 'version') e.source.postMessage({ version: VERSION }); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || fetch(e.request); }));
});
