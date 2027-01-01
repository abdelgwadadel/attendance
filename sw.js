/* sw.js — يخلي النظام يفتح ويشتغل من غير إنترنت */
var CACHE = 'hudur-v1';
var ASSETS = [
  './', 'index.html', 'app.html', 'login.html', 'ended.html',
  'app.css', 'calc.js', 'ui.js', 'store.js', 'auth.js', 'seed.js', 'print.js', 'app.js',
  'manifest.json', 'icon-192.png', 'icon-512.png',
  'tajawal-400-ar.woff2', 'tajawal-400-lat.woff2', 'tajawal-500-ar.woff2', 'tajawal-700-ar.woff2',
  'screen-day.jpg', 'screen-payroll.jpg', 'screen-attendance.jpg', 'screen-reports.jpg'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(ASSETS.map(function (u) {
      return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  /* صفحات: جرّب النت الأول، ولو مفيش نت افتح المحفوظ */
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || caches.match('app.html'); });
    }));
    return;
  }

  /* ملفات: من الكاش فورًا مع تحديث في الخلفية */
  e.respondWith(caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (res) {
      if (res && res.status === 200) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () { return hit; });
    return hit || net;
  }));
});
