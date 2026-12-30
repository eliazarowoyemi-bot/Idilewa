import { getSessionAccessToken, updateAccountPhone } from './supabaseClient.js';
import { toast } from './uiSystem.js';

const SERVICE_WORKER_URL = '/family-tasks-sw.js';
const FIREBASE_SERVICE_WORKER_URL = '/firebase-messaging-sw.js';
const FIREBASE_SERVICE_WORKER_SCOPE = '/firebase-cloud-messaging-push-scope';
const CONFIG_URL = '/api/guardian/broadcast?action=config';
const SUBSCRIBE_URL = '/api/guardian/broadcast?action=subscribe';
const UNSUBSCRIBE_URL = '/api/guardian/broadcast?action=unsubscribe';

let firebaseMessageListenerBound = false;
const phoneAlertControlRoots = new WeakSet();

export function phoneAlertsSupported() {
  return typeof window !== 'undefined'
    && window.isSecureContext
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

function decodeApplicationServerKey(value) {
  const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Uint8Array.from(window.atob(padded), (character) => character.charCodeAt(0));
}

async function readConfig() {
  const response = await fetch(CONFIG_URL, { cache: 'no-store', headers: { Accept: 'application/json' } });
  const result = await response.json().catch(() => null);
  const firebaseReady = Boolean(result?.firebase?.apiKey && result?.firebase?.vapidKey);
  if (!response.ok || (!firebaseReady && !result?.publicKey)) {
    throw new Error(result?.error || 'Phone alerts are not configured yet.');
  }
  return result;
}

async function requestPermission() {
  const permission = Notification.permission === 'default'
    ? await Notification.requestPermission()
    : Notification.permission;
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Notifications are blocked. Allow them in this site’s browser settings.'
      : 'Allow notifications to receive phone alerts on this device.');
  }
}

function requireSessionToken(token) {
  if (!token) throw new Error('Sign in before turning on phone alerts.');
  return token;
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) throw new Error('This browser cannot receive phone alerts.');
  return navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: '/' });
}

async function subscribeToServer(token, payload) {
  requireSessionToken(token);
  const response = await fetch(SUBSCRIBE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || 'Phone alerts could not be turned on.');
  return result;
}

async function enableVapidPhoneAlerts(config) {
  const token = requireSessionToken(await getSessionAccessToken());
  const registration = await navigator.serviceWorker.getRegistration('/')
    || await registerServiceWorker();
  const subscription = await registration.pushManager.getSubscription()
    || await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeApplicationServerKey(config.publicKey),
    });
  return subscribeToServer(token, { subscription: subscription.toJSON() });
}

async function waitForServiceWorker(registration) {
  if (registration.active) return;
  const worker = registration.installing || registration.waiting;
  if (!worker) return;
  await new Promise((resolve) => {
    const done = () => {
      if (!['activated', 'redundant'].includes(worker.state)) return;
      worker.removeEventListener('statechange', done);
      resolve();
    };
    worker.addEventListener('statechange', done);
    done();
  });
}

async function enableFirebasePhoneAlerts(firebaseConfig) {
  const token = requireSessionToken(await getSessionAccessToken());
  const [{ initializeApp, getApps }, { getMessaging, getToken, onMessage }] = await Promise.all([
    import('firebase/app'),
    import('firebase/messaging'),
  ]);
  const { vapidKey, ...appConfig } = firebaseConfig;
  const app = getApps().length ? getApps()[0] : initializeApp(appConfig);
  const registration = await navigator.serviceWorker.register(FIREBASE_SERVICE_WORKER_URL, {
    scope: FIREBASE_SERVICE_WORKER_SCOPE,
  });
  await waitForServiceWorker(registration);
  const messaging = getMessaging(app);
  const pushToken = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: registration,
  });
  if (!pushToken) throw new Error('Firebase did not return a phone alert token for this device.');
  if (!firebaseMessageListenerBound) {
    onMessage(messaging, (payload) => {
      const data = payload?.data || {};
      if (data.title || data.body) {
        toast(data.body ? `${data.title}: ${data.body}` : data.title, { tone: 'success' });
      }
    });
    firebaseMessageListenerBound = true;
  }
  const result = await subscribeToServer(token, { provider: 'fcm', token: pushToken });
  await disableVapidPhoneAlerts().catch(() => {});
  return result;
}

async function disableVapidPhoneAlerts() {
  const token = requireSessionToken(await getSessionAccessToken());
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return { message: 'Phone alerts are already off for this device.' };
  const response = await fetch(UNSUBSCRIBE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || 'Phone alerts could not be turned off.');
  await subscription.unsubscribe();
  return result;
}

async function disableFirebasePhoneAlerts(firebaseConfig) {
  const token = requireSessionToken(await getSessionAccessToken());
  const registration = await navigator.serviceWorker.getRegistration(FIREBASE_SERVICE_WORKER_SCOPE);
  if (!registration) return { message: 'Phone alerts are already off for this device.' };
  const [{ initializeApp, getApps }, { getMessaging, getToken, deleteToken }] = await Promise.all([
    import('firebase/app'),
    import('firebase/messaging'),
  ]);
  const { vapidKey, ...appConfig } = firebaseConfig;
  const app = getApps().length ? getApps()[0] : initializeApp(appConfig);
  const messaging = getMessaging(app);
  const pushToken = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: registration,
  }).catch(() => '');
  if (pushToken) {
    await fetch(UNSUBSCRIBE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ endpoint: `fcm:${pushToken}` }),
    }).catch(() => {});
    await deleteToken(messaging).catch(() => {});
  }
  return { message: 'Phone alerts are off for this device.' };
}

export async function enablePhoneAlerts() {
  if (!phoneAlertsSupported()) {
    throw new Error('Phone alerts need a secure browser that supports notifications.');
  }
  await requestPermission();
  const config = await readConfig();
  if (config.firebase?.apiKey && config.firebase?.vapidKey) {
    try {
      const result = await enableFirebasePhoneAlerts(config.firebase);
      return { ...result, message: result?.message || 'Phone alerts are on for this device.' };
    } catch (error) {
      if (!config.publicKey) throw error;
      console.warn('[phone-alerts] Firebase could not register this device; using Web Push.', error);
    }
  }
  if (!config.publicKey) throw new Error('Phone alerts are not configured yet.');
  return enableVapidPhoneAlerts(config);
}

export async function disablePhoneAlerts() {
  const config = await readConfig();
  if (config.firebase?.apiKey && config.firebase?.vapidKey) {
    try {
      const result = await disableFirebasePhoneAlerts(config.firebase);
      await disableVapidPhoneAlerts().catch(() => {});
      return result;
    } catch (error) {
      if (!config.publicKey) throw error;
      console.warn('[phone-alerts] Firebase could not remove this device; removing Web Push instead.', error);
    }
  }
  return disableVapidPhoneAlerts();
}

export function bindPhoneAlertControls(root = document) {
  if (!root || phoneAlertControlRoots.has(root)) return;
  phoneAlertControlRoots.add(root);
  root.addEventListener('click', async (event) => {
    const button = event.target.closest?.('[data-phone-alerts]');
    if (!button) return;
    event.preventDefault();
    if (button.disabled) return;
    const label = button.querySelector('[data-phone-alerts-label]') || button;
    const previous = label.textContent;
    button.disabled = true;
    label.textContent = 'Turning on…';
    try {
      const result = await enablePhoneAlerts();
      toast(result?.message || 'Phone alerts are on for this device.', { tone: 'success' });
      label.textContent = 'Phone alerts are on';
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Phone alerts could not be turned on.', { tone: 'error' });
      button.disabled = false;
      label.textContent = previous;
    }
  });
}

export function createPhoneAlertsButton(className = 'id-account__link') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${className} id-account__alerts`;
  button.dataset.phoneAlerts = 'true';
  button.textContent = 'Phone alerts';
  return button;
}

export function createPhoneCaptureForm() {
  const form = document.createElement('form');
  form.className = 'id-account__phone';
  form.dataset.accountPhone = 'true';
  form.innerHTML = `
    <label>Add your phone number
      <input name="phone" type="tel" autocomplete="tel" inputmode="tel" pattern="[+]?[0-9() .-]{7,24}" maxlength="24" required placeholder="+44 7700 900123" />
    </label>
    <button type="submit">Save phone number</button>
    <small>For account alerts and family updates. We never show it publicly.</small>`;
  return form;
}

export function bindPhoneCaptureControls(root = document) {
  root.addEventListener('submit', async (event) => {
    const form = event.target.closest?.('[data-account-phone]');
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const input = form.querySelector('input[name="phone"]');
    if (!button || !input || button.disabled) return;
    const previous = button.textContent;
    button.disabled = true;
    button.textContent = 'Saving…';
    try {
      await updateAccountPhone(input.value);
      toast('Phone number saved. You can now turn on phone alerts.', { tone: 'success' });
      form.reset();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Your phone number could not be saved.', { tone: 'error' });
      button.disabled = false;
      button.textContent = previous;
    }
  });
}
