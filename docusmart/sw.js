/* DocuSmart service worker — offline shell. */
var CACHE = 'docusmart-v20';
var ASSETS = [
  './',
  'index.html',
  'css/app.css?v=20',
  'js/app.js?v=20',
  'js/flows.js?v=20',
  'js/i18n.js?v=20',
  'js/imageio.js?v=20',
  'js/warp.js?v=20',
  'js/detect.js?v=20',
  'js/enhance.js?v=20',
  'js/pdf.js?v=20',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () {
    return self.skipWaiting();
  }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
      return caches.delete(k);
    }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(function (hit) {
    return hit || fetch(e.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      return res;
    }).catch(function () { return caches.match('index.html'); });
  }));
});
