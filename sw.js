/* Kobsworträtsel – Service Worker (Offline-Cache)
 * Bei Änderungen an App-Dateien CACHE_VERSION erhöhen,
 * damit iPads die neue Version bekommen. */
var CACHE_VERSION = 'v1';
var CACHE_NAME = 'kobswortraetsel-' + CACHE_VERSION;

var APP_SHELL = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'generator.js',
  'manifest.webmanifest',
  'data/woerter.json',
  'data/kobs.enc.json',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // Einzeln cachen: eine fehlende Datei (z. B. Icon noch nicht
      // erzeugt) darf die Installation nicht verhindern.
      .then(function (cache) {
        return Promise.all(APP_SHELL.map(function (url) {
          return cache.add(url).catch(function () { return null; });
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        return name === CACHE_NAME ? null : caches.delete(name);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  var isData = /\/data\/[^/]+\.json$/.test(url.pathname);
  if (isData) {
    // Daten (Wortliste, Kobs-Datei): erst Netzwerk, sonst Cache.
    // So wirken neue Fragen/Wörter sofort, offline geht es trotzdem.
    event.respondWith(
      fetch(request).then(function (response) {
        var copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) { cache.put(request, copy); });
        return response;
      }).catch(function () {
        return caches.match(request);
      })
    );
    return;
  }

  // App-Shell: erst Cache (schnell + offline), im Hintergrund aktualisieren.
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cached) {
      var network = fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});
