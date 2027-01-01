import { createHmac } from 'node:crypto';

/**
 * The embedded meeting runs on the Zoom Meeting SDK, which is a different Zoom
 * Marketplace app from the Server-to-Server OAuth client that creates the
 * meetings. The SDK key is public (it travels to the browser); the secret only
 * ever signs a JWT on the server, so it never leaves this module.
 */
const SDK_KEY_NAMES = ['ZOOM_MEETING_SDK_KEY', 'ZOOM_SDK_KEY'];
const SDK_SECRET_NAMES = ['ZOOM_MEETING_SDK_SECRET', 'ZOOM_SDK_SECRET'];

const SIGNATURE_LIFETIME_SECONDS = 2 * 60 * 60;
const CLOCK_SKEW_SECONDS = 30;
const DEFAULT_SDK_VERSION = '6.10.5';

export const ZOOM_ROLE = Object.freeze({ participant: 0, host: 1 });

function firstValue(env, names) {
  for (const name of names) {
    const value = env?.[name];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

export function readZoomSdkCredentials(env = process.env) {
  const sdkKey = firstValue(env, SDK_KEY_NAMES);
  const sdkSecret = firstValue(env, SDK_SECRET_NAMES);
  return sdkKey && sdkSecret ? { sdkKey, sdkSecret } : null;
}

export function isZoomSdkConfigured(env = process.env) {
  return readZoomSdkCredentials(env) !== null;
}

/** The SDK build the browser loads. Pinned so a Zoom release cannot move under a lesson. */
export function zoomSdkVersion(env = process.env) {
  const version = typeof env?.ZOOM_MEETING_SDK_VERSION === 'string'
    ? env.ZOOM_MEETING_SDK_VERSION.trim()
    : '';
  return /^\d+\.\d+\.\d+$/.test(version) ? version : DEFAULT_SDK_VERSION;
}

/**
 * Cloud recording is the safeguarding record of a lesson. `none` turns it off
 * for an account that has no cloud recording capacity.
 */
export function zoomAutoRecording(env = process.env) {
  const mode = typeof env?.ZOOM_AUTO_RECORDING === 'string'
    ? env.ZOOM_AUTO_RECORDING.trim().toLowerCase()
    : '';
  return mode === 'none' ? 'none' : 'cloud';
}

/** Zoom accepts the meeting number as bare digits; a formatted id keeps its spaces. */
export function zoomMeetingNumber(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 12 ? digits : '';
}

export function zoomSignatureRole({ isHost = false } = {}) {
  return isHost ? ZOOM_ROLE.host : ZOOM_ROLE.participant;
}

function base64Url(value) {
  return Buffer.from(value).toString('base64url');
}

/**
 * The Meeting SDK signature: a JWT signed with the SDK secret. It names the
 * meeting number and the role, so a learner cannot mint a host token from the
 * browser and a stolen participant signature only opens that one meeting.
 */
export function buildZoomMeetingSignature({
  sdkKey,
  sdkSecret,
  meetingNumber,
  role = ZOOM_ROLE.participant,
  now = Date.now(),
} = {}) {
  const number = zoomMeetingNumber(meetingNumber);
  if (!sdkKey || !sdkSecret) throw new TypeError('Zoom Meeting SDK credentials are missing.');
  if (!number) throw new TypeError('A Zoom meeting number is required.');
  if (role !== ZOOM_ROLE.host && role !== ZOOM_ROLE.participant) {
    throw new TypeError('A Zoom meeting role must be host or participant.');
  }

  const issuedAt = Math.floor(now / 1000) - CLOCK_SKEW_SECONDS;
  const expiresAt = issuedAt + SIGNATURE_LIFETIME_SECONDS;
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({
    appKey: sdkKey,
    sdkKey,
    mn: number,
    role,
    iat: issuedAt,
    exp: expiresAt,
    tokenExp: expiresAt,
  }));
  const signature = createHmac('sha256', sdkSecret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

/** Recomputes a signature's HMAC so a test or a diagnostic can prove the JWT is honest. */
export function verifyZoomMeetingSignature(token, sdkSecret) {
  if (typeof token !== 'string' || typeof sdkSecret !== 'string' || !sdkSecret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = createHmac('sha256', sdkSecret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  if (signature !== expected) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}
