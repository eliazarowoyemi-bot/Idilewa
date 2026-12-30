import * as webPush from 'web-push';
import { firebaseConfigured, sendFirebasePush } from './firebasePush.js';

export function configureWebPush() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  webPush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:support@idilewa.com',
    publicKey,
    privateKey,
  );
  return true;
}

export function pushTransportConfigured() {
  return firebaseConfigured() || Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

function isFirebaseDevice(device) {
  const subscription = device?.subscription;
  return subscription?.provider === 'fcm' && typeof subscription.token === 'string';
}

export async function sendPush(device, payload, options = {}) {
  if (isFirebaseDevice(device)) {
    return sendFirebasePush(device.subscription.token, payload);
  }
  if (!configureWebPush()) {
    throw Object.assign(new Error('Web Push is not configured.'), { statusCode: 503 });
  }
  return webPush.sendNotification(device.subscription, JSON.stringify(payload), {
    TTL: options.ttl ?? 86_400,
    urgency: options.urgency || 'normal',
  });
}
