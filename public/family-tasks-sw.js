const CACHE_NAME = 'idilewa-family-tasks-v1';
const TASKS_PATHS = new Set(['/family-tasks', '/family-tasks.html']);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.add('/family-tasks.html'))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('idilewa-family-tasks-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url);
  if (event.request.method !== 'GET' || requestUrl.origin !== self.location.origin) return;
  if (requestUrl.pathname.startsWith('/api/')) return;

  if (event.request.mode === 'navigate' && TASKS_PATHS.has(requestUrl.pathname)) {
    event.respondWith(fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put('/family-tasks', copy)));
        }
        return response;
      })
      .catch(async () => (await caches.match(event.request)) || caches.match('/family-tasks.html')));
    return;
  }

  if (['script', 'style', 'font', 'image'].includes(event.request.destination)) {
    event.respondWith(fetch(event.request)
      .then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)));
        }
        return response;
      })
      .catch(async () => caches.match(event.request)));
  }
});

self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    payload = null;
  }
  if (!payload || typeof payload.id !== 'string' || typeof payload.title !== 'string') return;

  const targetUrl = typeof payload.url === 'string' && payload.url.startsWith('/')
    ? payload.url
    : '/family-tasks';
  const isBroadcast = payload.category === 'broadcast';
  const notificationData = {
    notificationId: isBroadcast ? null : payload.id,
    category: payload.category,
    sound: payload.sound,
    snoozeCount: Number(payload.snoozeCount) || 0,
    url: targetUrl,
  };
  const actions = payload.category === 'alarm' && notificationData.snoozeCount < 3
    ? [
      { action: 'snooze', title: 'Snooze 10 min' },
      { action: 'dismiss', title: 'Dismiss' },
    ]
    : [{ action: 'dismiss', title: 'Dismiss' }];
  const showNotification = self.registration.showNotification(payload.title, {
    body: typeof payload.body === 'string' ? payload.body : '',
    tag: isBroadcast ? `broadcast-${payload.id || Date.now()}` : payload.id,
    icon: '/assets/favicon.svg',
    badge: '/assets/favicon.svg',
    silent: payload.sound === 'none',
    requireInteraction: payload.category === 'alarm',
    vibrate: payload.category === 'alarm' ? [180, 90, 180] : [100],
    actions,
    data: notificationData,
  });
  const notifyOpenPages = self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((clients) => clients.forEach((client) => {
      if (new URL(client.url).origin === self.location.origin) {
        client.postMessage({ type: 'family-task-push', payload });
      }
    }));
  event.waitUntil(Promise.all([showNotification, notifyOpenPages]));
});

self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data || {};
  const action = event.action === 'snooze' ? 'snooze' : event.action === 'dismiss' ? 'dismiss' : 'read';
  const target = new URL(data.url || '/family-tasks', self.location.origin);
  if (typeof data.notificationId === 'string') {
    target.searchParams.set('notification', data.notificationId);
    target.searchParams.set('notificationAction', action);
  }
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
    const taskClient = clients.find((client) => new URL(client.url).origin === self.location.origin
      && (TASKS_PATHS.has(new URL(client.url).pathname)
        || (!data.category || data.category !== 'broadcast')));
    const matchingClient = taskClient || clients.find((client) => {
      try { return new URL(client.url).origin === self.location.origin; } catch { return false; }
    });
    if (matchingClient) {
      if (typeof matchingClient.navigate === 'function') await matchingClient.navigate(target.href);
      return matchingClient.focus();
    }
    return self.clients.openWindow(target.href);
  }));
});
