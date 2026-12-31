/* Réseau d'abord pour recevoir les mises à jour, copie locale si hors ligne. */
const C = "ruthless-2";
const F = ["./", "index.html", "engine.js", "app.js", "confidentialite.html", "manifest.webmanifest", "icon-192.png", "fonts/bebas.woff2", "fonts/barlow-500.woff2", "fonts/barlow-700.woff2"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("ruthless-") && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request)));
});
