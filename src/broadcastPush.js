import { getSessionAccessToken } from './supabaseClient.js';
import { toast } from './uiSystem.js';

const SERVICE_WORKER_URL = '/family-tasks-sw.js';
const CONFIG_URL = '/api/guardian/broadcast?action=config';
const SUBSCRIBE_URL = '/api/guardian/broadcast?action=subscribe';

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
  if (!response.ok || !result?.publicKey) {
    throw new Error(result?.error || 'Phone alerts are not configured yet.');
  }
  return result;
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) throw new Error('This browser cannot receive phone alerts.');
  return navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: '/' });
}

export async function enablePhoneAlerts() {
  if (!phoneAlertsSupported()) {
    throw new Error('Phone alerts need a secure browser that supports notifications.');
  }
  const permission = Notification.permission === 'default'
    ? await Notification.requestPermission()
    : Notification.permission;
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Notifications are blocked. Allow them in this site’s browser settings.'
      : 'Allow notifications to receive phone alerts on this device.');
  }
  const token = await getSessionAccessToken();
  if (!token) throw new Error('Sign in before turning on phone alerts.');
  const config = await readConfig();
  const registration = await navigator.serviceWorker.getRegistration('/')
    || await registerServiceWorker();
  const subscription = await registration.pushManager.getSubscription()
    || await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeApplicationServerKey(config.publicKey),
    });
  const response = await fetch(SUBSCRIBE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || 'Phone alerts could not be turned on.');
  return result;
}

export async function disablePhoneAlerts() {
  const token = await getSessionAccessToken();
  if (!token) throw new Error('Sign in before changing phone alerts.');
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return { message: 'Phone alerts are already off for this device.' };
  const response = await fetch('/api/guardian/broadcast?action=unsubscribe', {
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

export function bindPhoneAlertControls(root = document) {
  root.addEventListener('click', async (event) => {
    const button = event.target.closest?.('[data-phone-alerts]');
    if (!button) return;
    event.preventDefault();
    if (button.disabled) return;
    const previous = button.textContent;
    button.disabled = true;
    button.textContent = 'Turning on…';
    try {
      const result = await enablePhoneAlerts();
      toast(result?.message || 'Phone alerts are on for this device.', { tone: 'success' });
      button.textContent = 'Phone alerts are on';
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Phone alerts could not be turned on.', { tone: 'error' });
      button.disabled = false;
      button.textContent = previous;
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
