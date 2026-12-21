// Service worker: aplicația funcționează și fără internet.
const CACHE = 'ferma-v21';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'rasaduri.js', 'seminte.js', 'culturi.js', 'sync.js', 'config.js', 'vendor/supabase.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Întâi rețeaua (pentru actualizări), apoi copia locală dacă nu e internet.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    // no-cache: întreabă mereu serverul dacă fișierul s-a schimbat (altfel telefonul ține versiunea veche ~10 minute)
    fetch(e.request.url, { cache: 'no-cache' }).then(r => {
      if (!r.ok) return r;
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
