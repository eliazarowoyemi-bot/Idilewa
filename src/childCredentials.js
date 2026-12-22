/*
 * Child sign-in credentials live with the family device: the parent creates a
 * profile, the app hands back a sign-in name and an authenticator secret, and
 * the child signs in with the six digits that app shows.
 */

import { otpauthUri, randomSecret, secondsRemaining, totp, verifyTotp } from './totp.js';

const VAULT_KEY = 'idilewa-child-credentials';
const SESSION_KEY = 'idilewa-learner-session';
const LOCK_KEY = 'idilewa-child-lock';
const MAX_ATTEMPTS = 5;
const LOCK_MS = 60_000;

function readVault() {
  try {
    const parsed = JSON.parse(globalThis.localStorage.getItem(VAULT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeVault(entries) {
  try {
    globalThis.localStorage.setItem(VAULT_KEY, JSON.stringify(entries));
  } catch {
    /* private mode: the credentials stay in memory for this visit */
  }
  return entries;
}

export function slugifyName(name) {
  const base = String(name || 'learner')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 14);
  return base || 'learner';
}

function randomDigits(length) {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte % 10).join('');
}

export function createChildCredentials({ childId, childName, email } = {}) {
  const id = childId || globalThis.crypto.randomUUID();
  const vault = readVault();
  let signInName = `${slugifyName(childName)}-${randomDigits(4)}`;
  while (vault.some((entry) => entry.signInName === signInName)) {
    signInName = `${slugifyName(childName)}-${randomDigits(4)}`;
  }
  const secret = randomSecret(20);
  const entry = {
    id,
    childName: String(childName || '').trim() || 'Learner',
    signInName,
    secret,
    createdAt: new Date().toISOString(),
  };
  if (email) entry.email = String(email).trim().toLowerCase();
  writeVault([...vault, entry]);
  return { ...entry, otpauthUri: otpauthUri({ secret, account: signInName }) };
}

export function listCredentials() {
  return readVault();
}

export function findCredential(signInName) {
  const wanted = String(signInName || '').trim().toLowerCase();
  return readVault().find((entry) => entry.signInName.toLowerCase() === wanted) || null;
}

export async function currentCode(secret, timestamp = Date.now()) {
  return totp(secret, { timestamp });
}

export function codeSecondsLeft(timestamp = Date.now()) {
  return secondsRemaining(timestamp);
}

function readLock(signInName) {
  try {
    const locks = JSON.parse(globalThis.localStorage.getItem(LOCK_KEY) || '{}');
    return locks[signInName] || { attempts: 0, until: 0 };
  } catch {
    return { attempts: 0, until: 0 };
  }
}

function writeLock(signInName, lock) {
  try {
    const locks = JSON.parse(globalThis.localStorage.getItem(LOCK_KEY) || '{}');
    locks[signInName] = lock;
    globalThis.localStorage.setItem(LOCK_KEY, JSON.stringify(locks));
  } catch {
    /* nothing to persist */
  }
}

export async function verifyChildCode(signInName, code, timestamp = Date.now()) {
  const entry = findCredential(signInName);
  if (!entry) {
    return { ok: false, reason: 'unknown', message: 'We Could Not Find That Sign-In Name. Ask Your Guardian For The One On Your Profile Card.' };
  }
  const lock = readLock(entry.signInName);
  if (lock.until > timestamp) {
    const seconds = Math.ceil((lock.until - timestamp) / 1000);
    return { ok: false, reason: 'locked', message: `Too many tries. Wait ${seconds} seconds, then use the fresh code from your app.` };
  }
  const digits = String(code ?? '').replace(/\D/g, '');
  if (digits.length !== 6) {
    return { ok: false, reason: 'format', message: 'Enter The Six Digits Your Authenticator App Is Showing.' };
  }
  const valid = await verifyTotp(entry.secret, digits, { timestamp });
  if (!valid) {
    const attempts = lock.attempts + 1;
    const until = attempts >= MAX_ATTEMPTS ? timestamp + LOCK_MS : 0;
    writeLock(entry.signInName, { attempts: until ? 0 : attempts, until });
    return {
      ok: false,
      reason: 'mismatch',
      message: until
        ? 'That Code Did Not Match. Wait A Minute And Try The Next Code.'
        : 'That Code Did Not Match. Check The App And Try The Current Six Digits.',
    };
  }
  writeLock(entry.signInName, { attempts: 0, until: 0 });
  return { ok: true, entry };
}

export function startLearnerSession(entry) {
  const session = {
    id: entry.id,
    name: entry.childName,
    signInName: entry.signInName,
    startedAt: new Date().toISOString(),
  };
  try {
    globalThis.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* the page still navigates */
  }
  return session;
}

export function readLearnerSession() {
  try {
    return JSON.parse(globalThis.localStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

export function clearLearnerSession() {
  try {
    globalThis.localStorage.removeItem(SESSION_KEY);
  } catch {
    /* nothing to clear */
  }
}
