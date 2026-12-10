// SHINE Service Worker for Web Notifications & Push Events
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { title: 'SHINE', body: event.data ? event.data.text() : 'رسالة جديدة' } };
  }
  const notif = payload.notification || payload.data || {};
  const title = notif.title || 'SHINE 🎄';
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

const SHELL_CACHE = 'shine-shell-v1';
self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    event.respondWith(
        fetch(req).then((res) => {
            if (res && res.status === 200 && req.url.startsWith(self.location.origin)) {
                const copy = res.clone();
                caches.open(SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
            }
            return res;
        }).catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
    );
});

