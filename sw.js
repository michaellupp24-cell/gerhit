// GERMAN HIT Service Worker: speichert nur die App selbst (für schnelles Starten).
// Musik/Hörproben von Apple werden NIE gespeichert, sondern immer live gestreamt.
const CACHE = 'germanhit-v6';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/songs.js', 'js/i18n.js', 'js/colors.js', 'js/chochloma.js', 'js/music.js', 'js/config.js', 'js/fx.js', 'js/disco.js', 'js/years.js', 'js/store.js', 'js/decks.js', 'js/online.js', 'js/app.js', 'js/plop.js',
  'logo.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'assets/deutschrap-card-back-v1.png', 'assets/deutschrap-menu-v1.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Apple (Hörproben, Suche) und Audio grundsätzlich nicht anfassen
  if (e.request.destination === 'audio' || /apple\.com$|mzstatic\.com$/.test(url.hostname) || e.request.method !== 'GET') return;
  // Eigene Dateien: erst Netz (damit Updates der Liederliste sofort ankommen), sonst Cache
  if (url.origin === location.origin) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  // Bibliotheken & Schriften (GSAP, Lottie, Konfetti, Google Fonts): Cache zuerst
  if (/jsdelivr\.net$|fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })));
  }
});
