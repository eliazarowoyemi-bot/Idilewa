/* Firebase Cloud Messaging service worker. The public Firebase config is read
   from the site at install time, so no secret is committed here. */
importScripts('https://www.gstatic.com/firebasejs/13.5.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.5.1/firebase-messaging-compat.js');

const CONFIG_URL = '/api/guardian/broadcast?action=config';

async function configureFirebase() {
  try {
    const response = await fetch(CONFIG_URL, { cache: 'no-store' });
    const config = await response.json();
    if (!config?.firebase?.apiKey) return;
    const { vapidKey, ...appConfig } = config.firebase;
    firebase.initializeApp(appConfig);
    // A message that carries a notification payload is shown by the Firebase
    // SDK itself. Adding our own showNotification here would duplicate it.
    firebase.messaging();
  } catch {
    // The page falls back to the standard Web Push subscription when FCM
    // cannot be configured.
  }
}

void configureFirebase();

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let rawUrl = event.notification.data?.url || '/';
  try {
    const fcmMessage = JSON.parse(event.notification.data?.FCM_MSG || 'null');
    rawUrl = fcmMessage?.data?.url || rawUrl;
  } catch {
    // The VAPID service worker and Firebase differ in where they keep the URL.
  }
  let target;
  try {
    target = new URL(rawUrl, self.location.origin).href;
  } catch {
    target = self.location.origin;
  }
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((client) => client.url.startsWith(self.location.origin));
    if (existing) {
      await existing.focus();
      existing.navigate(target);
      return;
    }
    await clients.openWindow(target);
  })());
});
