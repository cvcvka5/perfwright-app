// Keeps the hosted page for use without a network. The build fills in the name of the cache.
const CACHE = '__CACHE__';
const FILES = ['./', 'manifest.webmanifest', 'icon.svg', 'icon.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

// other pages on the same host may keep caches of their own
self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(names => names.filter(name => name.startsWith('perfwright-') && name !== CACHE))
      .then(old => Promise.all(old.map(name => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

// the network first, so a new release arrives; what was kept when there is none
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const page = request.mode === 'navigate';
  event.respondWith(
    fetch(request).catch(async () => {
      const cache = await caches.open(CACHE),
        kept = await cache.match(page ? './' : request);
      return kept || Response.error();
    }),
  );
});
