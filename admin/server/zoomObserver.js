import { createHmac } from 'node:crypto';

/**
 * The admin console and idilewa.com are separate deployments, so the only thing
 * they share is ZOOM_OBSERVER_SECRET. This mint must stay byte-identical to
 * src/server/zoomObserver.js; tests/zoomObserverToken.test.js proves it.
 */
const DEFAULT_TTL_SECONDS = 6 * 60 * 60;
const MAX_TTL_SECONDS = 12 * 60 * 60;
const MAX_LABEL_LENGTH = 60;
const PUBLIC_ORIGIN = 'https://idilewa.com';

export function observerSecret(env = process.env) {
  const secret = typeof env?.ZOOM_OBSERVER_SECRET === 'string' ? env.ZOOM_OBSERVER_SECRET.trim() : '';
  return secret.length >= 32 ? secret : '';
}

export function observerLabel(value) {
  const label = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return (label || 'Safeguarding team').slice(0, MAX_LABEL_LENGTH);
}

export function createObserverToken({
  room,
  label = 'Safeguarding team',
  ttlSeconds = DEFAULT_TTL_SECONDS,
  secret = process.env.ZOOM_OBSERVER_SECRET,
  now = Date.now(),
} = {}) {
  const key = typeof secret === 'string' ? secret.trim() : '';
  const id = typeof room === 'string' ? room.trim().toLowerCase() : '';
  if (!key || !id) return '';
  const lifetime = Math.min(MAX_TTL_SECONDS, Math.max(60, Number(ttlSeconds) || DEFAULT_TTL_SECONDS));
  const payload = Buffer.from(JSON.stringify({
    r: id,
    n: observerLabel(label),
    exp: Math.floor(now / 1000) + lifetime,
  })).toString('base64url');
  const signature = createHmac('sha256', key).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

/** The link an admin opens: the lesson room on idilewa.com, signed for an observer. */
export function observerRoomUrl(room, { label, secret = process.env.ZOOM_OBSERVER_SECRET, now } = {}) {
  const token = createObserverToken({ room, label, secret, now });
  if (!token) return '';
  return `${PUBLIC_ORIGIN}/lesson-room?room=${encodeURIComponent(room)}&watch=${encodeURIComponent(token)}`;
}
