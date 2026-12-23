import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { base32Encode, hotp, otpauthUri, totp, verifyTotp } from '../src/totp.js';

const root = path.join(import.meta.dirname, '..');
const secret = base32Encode(new TextEncoder().encode('12345678901234567890'));

// a small localStorage so the credential vault can be exercised outside a browser
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { createChildCredentials, verifyChildCode, startLearnerSession, readLearnerSession } =
  await import('../src/childCredentials.js');

test('codes match the published HOTP vectors', async () => {
  const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  for (const [counter, code] of expected.entries()) {
    assert.equal(await hotp(secret, counter), code, `counter ${counter}`);
  }
});

test('a code is accepted in its own window and one step either side', async () => {
  const timestamp = 1_700_000_000_000;
  const code = await totp(secret, { timestamp });
  assert.equal(await verifyTotp(secret, code, { timestamp }), true);
  assert.equal(await verifyTotp(secret, code, { timestamp: timestamp + 30_000 }), true);
  assert.equal(await verifyTotp(secret, code, { timestamp: timestamp + 90_000 }), false);
  assert.equal(await verifyTotp(secret, '000000', { timestamp }), false);
});

test('the otpauth link carries the secret and issuer', () => {
  const uri = otpauthUri({ secret, account: 'ada-4821' });
  assert.match(uri, /^otpauth:\/\/totp\//);
  assert.ok(uri.includes(`secret=${secret}`));
  assert.ok(uri.includes('issuer=Idilewa'));
  assert.ok(uri.includes('digits=6'));
});

test('a child profile gets a sign-in name and a secret a parent can hand over', () => {
  store.clear();
  const first = createChildCredentials({ childName: 'Adéyẹmí Ọlá' });
  const second = createChildCredentials({ childName: 'Adéyẹmí Ọlá' });
  assert.match(first.signInName, /^adeyemi-ola-\d{4}$/);
  assert.notEqual(first.signInName, second.signInName);
  assert.ok(first.secret.length >= 32);
  assert.ok(first.otpauthUri.includes(first.secret));
});

test('the child signs in with the digits the app shows', async () => {
  store.clear();
  const entry = createChildCredentials({ childName: 'Zuri' });
  const code = await totp(entry.secret);
  const result = await verifyChildCode(entry.signInName.toUpperCase(), code);
  assert.equal(result.ok, true);
  assert.equal(result.entry.signInName, entry.signInName);
});

test('five wrong codes lock the sign-in for a minute', async () => {
  store.clear();
  const entry = createChildCredentials({ childName: 'Kemi' });
  const now = Date.now();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await verifyChildCode(entry.signInName, '000000', now);
    assert.equal(result.ok, false);
  }
  const locked = await verifyChildCode(entry.signInName, await totp(entry.secret, { timestamp: now }), now);
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, 'locked');
  const later = await verifyChildCode(entry.signInName, await totp(entry.secret, { timestamp: now + 61_000 }), now + 61_000);
  assert.equal(later.ok, true);
});

test('an unknown sign-in name never matches', async () => {
  store.clear();
  const result = await verifyChildCode('nobody-0000', '123456');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'unknown');
});

test('the session remembers which child signed in', () => {
  store.clear();
  const entry = createChildCredentials({ childName: 'Ayo' });
  startLearnerSession(entry);
  assert.equal(readLearnerSession().signInName, entry.signInName);
});

test('the learner page asks for a code, not an email and password', () => {
  const page = readFileSync(path.join(root, 'learner-login.html'), 'utf8');
  assert.match(page, /id="signInName"/);
  assert.match(page, /id="code"[\s\S]{0,200}inputmode="numeric"/);
  assert.match(page, /autocomplete="one-time-code"/);
  assert.match(page, /Six-Digit Code/);
  assert.match(page, /src\/childCredentials\.js/);
  assert.doesNotMatch(page, /<style[\s>]/);
  assert.doesNotMatch(page, /style="/);
});
