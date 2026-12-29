// AranKo · service worker
// Guarda solo los archivos de la propia app para que abra sin internet.
// Nunca guarda respuestas de Gemini, Google, el tiempo ni BTC.
const VERSION = "aranko-v6-1-carrito-correo";
const ARCHIVOS = ["./", "index.html", "carrito.js", "manifest.json", "icon-192.png", "icon-512.png", "icon-maskable-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // lo de fuera va directo a internet
  if (e.request.mode === "navigate") {
    // La página: primero internet (para recibir actualizaciones); sin internet, la copia guardada
    e.respondWith(
      fetch(e.request)
        .then((r) => { if (r.ok && /\/(index\.html)?$/.test(url.pathname)) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put("index.html", copia)); } return r; })
        .catch(() => caches.match("index.html"))
    );
    return;
  }
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
