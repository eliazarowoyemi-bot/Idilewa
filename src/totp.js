/*
 * RFC 6238 time-based codes. Web Crypto is used so the same module runs in the
 * browser and in the serverless functions.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input) {
  const clean = String(input).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

export function randomSecret(byteLength = 20) {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}

async function hmacSha1(keyBytes, messageBytes) {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );
  const signature = await globalThis.crypto.subtle.sign('HMAC', key, messageBytes);
  return new Uint8Array(signature);
}

export async function hotp(secret, counter, digits = 6) {
  const message = new Uint8Array(8);
  let remaining = BigInt(counter);
  for (let i = 7; i >= 0; i -= 1) {
    message[i] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }
  const digest = await hmacSha1(base32Decode(secret), message);
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

export const STEP_SECONDS = 30;

export function counterAt(timestampMs = Date.now(), step = STEP_SECONDS) {
  return Math.floor(timestampMs / 1000 / step);
}

export async function totp(secret, { timestamp = Date.now(), digits = 6, step = STEP_SECONDS } = {}) {
  return hotp(secret, counterAt(timestamp, step), digits);
}

export async function verifyTotp(secret, code, { timestamp = Date.now(), digits = 6, step = STEP_SECONDS, window = 1 } = {}) {
  const candidate = String(code ?? '').replace(/\D/g, '');
  if (candidate.length !== digits) return false;
  const base = counterAt(timestamp, step);
  for (let drift = -window; drift <= window; drift += 1) {
    const expected = await hotp(secret, base + drift, digits);
    if (expected === candidate) return true;
  }
  return false;
}

export function secondsRemaining(timestamp = Date.now(), step = STEP_SECONDS) {
  return step - Math.floor((timestamp / 1000) % step);
}

export function otpauthUri({ secret, account, issuer = 'Idilewa' }) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: '6', period: '30' });
  return `otpauth://totp/${label}?${params.toString()}`;
}
