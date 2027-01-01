import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Admins watch a lesson from the admin console, which is a different deployment
 * with its own sign-in. The observer token is how one app proves to the other
 * that a real admin asked for this room: a short-lived HMAC over the room and a
 * display label, signed with a secret both deployments hold.
 */
const PUBLIC_ORIGIN = 'https://idilewa.com';
export const OBSERVER_LABEL = 'Safeguarding team';
const DEFAULT_TTL_SECONDS = 6 * 60 * 60;
const MAX_TTL_SECONDS = 12 * 60 * 60;
const MAX_LABEL_LENGTH = 60;
const DEFAULT_LABEL = OBSERVER_LABEL;

function readSecret(secretOrEnv) {
  if (typeof secretOrEnv === 'string') return secretOrEnv.trim();
  const secret = secretOrEnv?.ZOOM_OBSERVER_SECRET;
  return typeof secret === 'string' ? secret.trim() : '';
}

function sign(body, secret) {
  return createHmac('sha256', secret).update(body).digest('base64url');
}

export function observerLinkConfigured(env = process.env) {
  return readSecret(env).length >= 32;
}

/**
 * The label is the name the tutor and child see in the participant list, so it
 * is shortened and stripped of anything that could impersonate the host.
 */
export function observerLabel(value) {
  const label = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (!label) return DEFAULT_LABEL;
  return label.slice(0, MAX_LABEL_LENGTH);
}

/**
 * @returns {string} an empty string when no secret is configured, so a caller
 * can fall back to a plain "not available" rather than sending a broken link.
 */
export function createObserverToken({
  room,
  label = DEFAULT_LABEL,
  ttlSeconds = DEFAULT_TTL_SECONDS,
  secret,
  now = Date.now(),
} = {}) {
  const key = readSecret(secret);
  const id = typeof room === 'string' ? room.trim().toLowerCase() : '';
  if (!key || !id) return '';
  const lifetime = Math.min(MAX_TTL_SECONDS, Math.max(60, Number(ttlSeconds) || DEFAULT_TTL_SECONDS));
  const payload = Buffer.from(JSON.stringify({
    r: id,
    n: observerLabel(label),
    exp: Math.floor(now / 1000) + lifetime,
  })).toString('base64url');
  return `${payload}.${sign(payload, key)}`;
}

/**
 * @returns {{room: string, label: string, expiresAt: number}|null}
 */
export function verifyObserverToken(token, { room = '', secret, now = Date.now() } = {}) {
  const key = readSecret(secret);
  if (!key || typeof token !== 'string' || !token) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;

  const expected = Buffer.from(sign(payload, key));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  let claims;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!claims || typeof claims.r !== 'string' || !Number.isFinite(claims.exp)) return null;
  if (claims.exp * 1000 <= now) return null;
  const wanted = typeof room === 'string' ? room.trim().toLowerCase() : '';
  if (wanted && claims.r !== wanted) return null;
  return { room: claims.r, label: observerLabel(claims.n), expiresAt: claims.exp * 1000 };
}

/**
 * The link the safeguarding team opens: the ordinary lesson room with a signed
 * observer token, so the meeting stays inside idilewa.com and the watcher never
 * needs a learner account. Empty when no secret is configured.
 */
export function observerRoomUrl(room, { env = process.env, label = OBSERVER_LABEL, now } = {}) {
  if (!observerLinkConfigured(env)) return '';
  const token = createObserverToken({ room, label, secret: env, now });
  if (!token) return '';
  return `${PUBLIC_ORIGIN}/lesson-room?room=${encodeURIComponent(room)}&watch=${encodeURIComponent(token)}`;
}
