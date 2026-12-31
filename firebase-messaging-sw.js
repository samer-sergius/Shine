importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

const FIREBASE_WEB_CONFIG = {
  apiKey: "AIzaSyCPEMHuhGLlIu-cFY8rbLRdni58dZcSjik",
  authDomain: "e3dadi-e3dadi.firebaseapp.com",
  projectId: "e3dadi-e3dadi",
  storageBucket: "e3dadi-e3dadi.firebasestorage.app",
  messagingSenderId: "503442611444",
  appId: "1:503442611444:web:19853f050ca70c763312a1"
};

if (!firebase.apps.length) {
  firebase.initializeApp(FIREBASE_WEB_CONFIG);
}

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const notif = payload?.notification || payload?.data || {};
  const title = notif.title || 'SHINE';
  const body = notif.body || 'لديك إشعار جديد في SHINE!';
  return self.registration.showNotification(title, {
    body,
    icon: './icon-192.png',
    badge: './icon-192.png',
    dir: 'rtl',
    lang: 'ar',
    data: payload?.data || {}
  });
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
