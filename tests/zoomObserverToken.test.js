import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createObserverToken,
  observerLabel,
  observerLinkConfigured,
  verifyObserverToken,
} from '../src/server/zoomObserver.js';
import {
  createObserverToken as createAdminObserverToken,
  observerRoomUrl as adminObserverRoomUrl,
} from '../admin/server/zoomObserver.js';
import { observerRoomUrl } from '../src/server/zoomAdminNotices.js';

const secret = 'a'.repeat(48);
const room = '6f1d6a3e-0e4e-4a4c-9d0e-3f3d6a5b7c11';
const now = 1_800_000_000_000;

test('a signed observer link opens one room and expires', () => {
  const token = createObserverToken({ room, secret, now });
  const claims = verifyObserverToken(token, { room, secret, now: now + 1_000 });
  assert.equal(claims.room, room);
  assert.equal(claims.label, 'Safeguarding team');
  assert.equal(claims.expiresAt, Math.floor(now / 1000) * 1000 + 6 * 60 * 60 * 1000);

  assert.equal(verifyObserverToken(token, { room: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', secret, now }), null);
  assert.equal(verifyObserverToken(token, { room, secret, now: now + 7 * 60 * 60 * 1000 }), null, 'a stale link is refused');
  assert.equal(verifyObserverToken(token, { room, secret: 'b'.repeat(48), now }), null, 'another secret is refused');
  assert.equal(verifyObserverToken(`${token}x`, { room, secret, now }), null);
  assert.equal(verifyObserverToken('nonsense', { room, secret, now }), null);
  assert.equal(verifyObserverToken(token, { room, secret: '', now }), null);
});

test('an observer label cannot impersonate the host', () => {
  assert.equal(observerLabel('  Safeguarding   team '), 'Safeguarding team');
  assert.equal(observerLabel(''), 'Safeguarding team');
  assert.equal(observerLabel(null), 'Safeguarding team');
  assert.equal(observerLabel('x'.repeat(200)).length, 60);
});

test('the two deployments mint the same token from the same secret', () => {
  const mine = createObserverToken({ room, label: 'Safeguarding team', secret, now });
  const admin = createAdminObserverToken({ room, label: 'Safeguarding team', secret, now });
  assert.equal(admin, mine, 'idilewa.com and the admin console must agree byte for byte');
  assert.equal(verifyObserverToken(admin, { room, secret, now }).room, room);
});

test('the observer link is the lesson room on idilewa.com, not a Zoom page', () => {
  const url = observerRoomUrl(room, { env: { ZOOM_OBSERVER_SECRET: secret }, now });
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://idilewa.com');
  assert.equal(parsed.pathname, '/lesson-room');
  assert.equal(parsed.searchParams.get('room'), room);
  assert.ok(parsed.searchParams.get('watch').includes('.'), 'the token travels in the watch parameter');
  assert.equal(verifyObserverToken(parsed.searchParams.get('watch'), { room, secret }).room, room);

  const adminUrl = adminObserverRoomUrl(room, { secret, now });
  assert.equal(adminUrl, url);
});

test('without a secret there is no link and no configured observer', () => {
  assert.equal(observerLinkConfigured({}), false);
  assert.equal(observerLinkConfigured({ ZOOM_OBSERVER_SECRET: 'short' }), false);
  assert.equal(observerLinkConfigured({ ZOOM_OBSERVER_SECRET: secret }), true);
  assert.equal(createObserverToken({ room, secret: '' }), '');
  assert.equal(observerRoomUrl(room, { env: {}, now }), '');
});
