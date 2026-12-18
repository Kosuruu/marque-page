// Permet d'ouvrir l'appli sans réseau (avec la dernière liste connue).
const VERSION = 'mp-v2';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png',
  'fonts/bodoni-moda-latin-500-italic.woff2', 'fonts/bodoni-moda-latin-600-normal.woff2', 'fonts/figtree-latin-400-normal.woff2', 'fonts/figtree-latin-600-normal.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('mp-') && k !== VERSION && k !== 'mp-covers').map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // La liste et le code : réseau d'abord (toujours à jour), cache si hors ligne
  if (url.origin === location.origin) {
    e.respondWith(fetch(e.request).then(r => {
      const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r;
    }).catch(() => caches.match(e.request)));
    return;
  }
  // Couvertures : cache d'abord
  if (url.hostname === 'covers.openlibrary.org' || url.hostname.endsWith('books.google.com')) {
    e.respondWith(caches.open('mp-covers').then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { c.put(e.request, r.clone()); return r; })));
  }
});
