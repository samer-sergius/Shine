// SHINE Service Worker for Web Notifications & Static Shell Only
const SHELL_CACHE = 'shine-shell-v34';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { title: 'SHINE', body: event.data ? event.data.text() : 'رسالة جديدة' } };
  }
  const notif = payload.notification || payload.data || {};
  const title = notif.title || 'SHINE';
  const body = notif.body || 'لديك إشعار جديد في SHINE!';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icon-512.png',
      badge: './icon-512.png',
      dir: 'rtl',
      lang: 'ar',
      data: payload.data || {}
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./');
    })
  );
});

const SHELL_ALLOWLIST = new Set([
  '/',
  '/index.html',
  '/style.css',
  '/app.js',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/download.html'
]);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Strictly NEVER cache API responses, private proof images, Firebase calls, or cross-origin requests
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/proofs/')) return;
  if (!SHELL_ALLOWLIST.has(url.pathname) && !(url.pathname.startsWith('/icons/') && url.pathname.endsWith('.svg'))) return;

  event.respondWith(
    caches.open(SHELL_CACHE).then((cache) =>
      cache.match(req).then((cached) => {
        const networkFetch = fetch(req).then((res) => {
          if (res && res.status === 200) {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        }).catch(() => cached || cache.match('./index.html'));

        if (cached) {
          event.waitUntil(networkFetch.catch(() => {}));
          return cached;
        }
        return networkFetch;
      })
    )
  );
});
