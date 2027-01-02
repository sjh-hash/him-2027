// Keeps the app opening offline. Bump VERSION when you deploy changes.
var VERSION = "him-v116";
var SHELL = ["/", "/index.html", "/app.js", "/verse-card.js?v=101", "/auth.js", "/styles.css", "/plan.js", "/videos.js", "/bible.js?v=92", "/lamb.png", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.indexOf("/api/") === 0) return;
  e.respondWith(fetch(r).then(function (res) {
    var cp = res.clone();
    caches.open(VERSION).then(function (c) { c.put(r, cp); });
    return res;
  }).catch(function () {
    return caches.match(r).then(function (m) {
      if (m) return m;
      if (r.mode === "navigate") return caches.match("/index.html");
      return Response.error();
    });
  }));
});
