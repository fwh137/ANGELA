const CACHE = 'angela-1080-ts-shell-v10';
const base = self.registration.scope;
const index = new URL('./index.html', base).href;
const shell = new Set([
  './', './index.html', './styles.css?layout=1', './app.js?layout=1', './recorder-bookmark.js?v=3', './local-ts.js?layout=1', './vendor/mpegts-1.8.0.js', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png'
].map(path => new URL(path, base).href));

self.addEventListener('install', event => {
  const requests = [...shell].map(url => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('angela-1080-ts-shell-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !shell.has(request.url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok) return response;
      return await cache.match(request.url) || response;
    } catch {
      const fallback = await cache.match(request.mode === 'navigate' ? index : request.url);
      return fallback || Response.error();
    }
  })());
});
