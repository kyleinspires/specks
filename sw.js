// Offline support. Saves the app's files on the first visit so it works without a connection.
// The build step fills in VERSION and the file list. Files are always fetched
// fresh here, never from the browser's own short-term memory, or an update could
// save old files under a new version.
const VERSION = '48d27d1db1d9';
const CACHE = 'specks-' + VERSION;
const ASSETS = ["./","./about.html","./v/48d27d1db1d9/config.js","./img/icon-180.png","./img/icon-192.png","./index.html","./v/48d27d1db1d9/js/analyze.js","./v/48d27d1db1d9/js/classics.js","./v/48d27d1db1d9/js/clip.js","./v/48d27d1db1d9/js/creatures.js","./v/48d27d1db1d9/js/entitlements.js","./v/48d27d1db1d9/js/founders.js","./v/48d27d1db1d9/js/genes.js","./v/48d27d1db1d9/js/life.js","./v/48d27d1db1d9/js/main.js","./v/48d27d1db1d9/js/names.js","./v/48d27d1db1d9/js/pool.js","./v/48d27d1db1d9/js/render.js","./v/48d27d1db1d9/js/rng.js","./v/48d27d1db1d9/js/sim.js","./v/48d27d1db1d9/js/sound.js","./v/48d27d1db1d9/js/store.js","./v/48d27d1db1d9/js/thumbs.js","./v/48d27d1db1d9/js/worker.js","./v/48d27d1db1d9/js/world.js","./v/48d27d1db1d9/lib/qrcode.mjs","./manifest.webmanifest","./v/48d27d1db1d9/style.css"];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()));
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
