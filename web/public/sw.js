// Service worker: a script the browser keeps running for this site, even when the page is closed.
// It has two jobs: open the app without a network, and show wicket notifications.
const CACHE = 'krikbuzz-shell-v1';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // The built file names change with every release, so read them from the page itself.
    const html = await (await fetch('/', { cache: 'no-store' })).text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
    await cache.addAll(['/', '/manifest.webmanifest', '/icon-192.png', ...assets]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Live data must never come from the cache.
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(event.request).then((hit) => hit ?? fetchAndCache(event.request)));
    return;
  }
  // The page itself: newest version first, and the saved one when offline.
  const key = event.request.mode === 'navigate' ? '/' : event.request;
  event.respondWith(fetchAndCache(event.request, key).catch(async () => (await caches.match(key)) ?? Response.error()));
});

async function fetchAndCache(request, key = request) {
  const response = await fetch(request);
  if (response.ok) await (await caches.open(CACHE)).put(key, response.clone());
  return response;
}

self.addEventListener('push', (event) => {
  const { title, body } = event.data.json();
  // The same tag replaces the previous wicket, so they do not pile up.
  event.waitUntil(self.registration.showNotification(title, { body, icon: '/icon-192.png', badge: '/icon-192.png', tag: 'wicket', renotify: true }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    return open ? open.focus() : self.clients.openWindow('/');
  })());
});
