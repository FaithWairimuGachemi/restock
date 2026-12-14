// Restock web app: makes the site installable and shows a friendly page when offline.
// Pages, styles and scripts always come from the network when there is one, so a new
// version shows straight away; the saved copies are only used offline.
const VERSION = 'restock-v1';
const SHELL = ['/offline.html', '/css/store.css', '/js/store-common.js', '/favicon.svg', '/img/app/icon-192.png', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request, fallback) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(request);
    if (res.ok && res.type === 'basic') cache.put(request, res.clone());
    return res;
  } catch {
    return (await cache.match(request)) || (fallback ? cache.match(fallback) : Response.error());
  }
}

// product photos and banners rarely change: show the saved one, refresh it in the background
async function savedFirst(request) {
  const cache = await caches.open(VERSION);
  const saved = await cache.match(request);
  const fresh = fetch(request).then((res) => {
    if (res.ok && res.type === 'basic') cache.put(request, res.clone());
    return res;
  }).catch(() => saved || Response.error());
  return saved || fresh;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // only this site's GET requests; the API (stock, orders, payments) is never stored
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    // staff pages are not stored either
    if (/^\/(dashboard|orders|report|profile|login)/.test(url.pathname)) return;
    event.respondWith(networkFirst(request, '/offline.html'));
  } else if (url.pathname.startsWith('/img/') || url.pathname.startsWith('/uploads/')) {
    event.respondWith(savedFirst(request));
  } else if (url.pathname.startsWith('/css/') || url.pathname.startsWith('/js/')) {
    event.respondWith(networkFirst(request));
  }
});
