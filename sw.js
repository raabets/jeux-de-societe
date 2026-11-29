/* Service worker : le site s'installe comme une application et reste jouable hors ligne.
   Pages : réseau d'abord (toujours la dernière version), copie locale si pas de connexion.
   Scripts, styles, images : copie locale tout de suite, mise à jour en arrière-plan.
   Les échanges avec Supabase (comptes, jeu à distance) ne passent jamais par le cache. */
'use strict';
var CACHE = 'jeux-v1';
var PAGES = ['./', 'index.html', 'regles.html', 'compte.html', 'fanorona/index.html', 'fanorona/tsivy.html', 'fanorona/dimy.html',
  'fanorona/telo.html', 'echecs/index.html', 'domino/index.html'];
var EXTRA = ['manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-192.png', 'icons/maskable-512.png',
  'icons/apple-touch-icon.png', 'js/vendor/supabase.js?v=2.119.0'];

function abs(u, base) { return new URL(u, base || self.registration.scope).href; }

/* Installation : chaque page est mise en cache avec les scripts et styles qu'elle charge. */
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (cache) {
    var urls = {};
    EXTRA.forEach(function (u) { urls[abs(u)] = true; });
    return Promise.all(PAGES.map(function (p) {
      var url = abs(p);
      return fetch(url, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) return;
        var copy = r.clone();
        return r.text().then(function (html) {
          var re = /(?:src|href)="([^"#:]+\.(?:js|css|png|svg|webmanifest)(?:\?[^"]*)?)"/g, m;
          while ((m = re.exec(html))) urls[abs(m[1], url)] = true;
          return cache.put(url, copy);
        });
      }).catch(function () { });
    })).then(function () {
      return Promise.all(Object.keys(urls).map(function (u) {
        return fetch(u).then(function (r) { if (r.ok) return cache.put(u, r); }).catch(function () { });
      }));
    });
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
  if (url.origin !== location.origin) return; // Supabase et autres sites : directement par le réseau

  if (req.mode === 'navigate') {
    // Page : réseau d'abord ; sans connexion, la copie locale (l'adresse ?salle=… revient à la page seule).
    e.respondWith(fetch(req).then(function (r) {
      if (r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(url.origin + url.pathname, copy); }); }
      return r;
    }).catch(function () {
      return caches.match(url.origin + url.pathname).then(function (r) {
        return r || caches.match(abs('index.html'));
      });
    }));
    return;
  }

  // Fichiers : copie locale immédiate, rafraîchie en arrière-plan.
  e.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req).then(function (hit) {
      var net = fetch(req).then(function (r) { if (r.ok) cache.put(req, r.clone()); return r; }).catch(function () { return hit; });
      return hit || net;
    });
  }));
});
