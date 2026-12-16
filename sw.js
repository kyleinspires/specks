// Offline support. Saves the app's files on the first visit so it works without a connection.
// The build step fills in VERSION and the file list.
const VERSION = '9b90616fa696';
const CACHE = 'specks-' + VERSION;
const ASSETS = ["./","./about.html","./config.js","./img/icon-180.png","./img/icon-192.png","./index.html","./js/analyze.js","./js/clip.js","./js/entitlements.js","./js/founders.js","./js/genes.js","./js/main.js","./js/names.js","./js/render.js","./js/rng.js","./js/sim.js","./js/sound.js","./js/store.js","./js/thumbs.js","./js/worker.js","./lib/qrcode.mjs","./manifest.webmanifest","./style.css"];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('specks-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Pages: try the network first so updates show up, fall back to the saved copy.
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          if (res.ok) caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
    );
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }))
  );
});
