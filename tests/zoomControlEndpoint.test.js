import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { HOST_CONTROL_KINDS, isHostControlKind } from '../src/zoomControlDock.js';
import { buildControlEvent, controlChannelName } from '../src/server/zoomControl.js';
import { roomChannelName } from '../src/liveRoomSignaling.js';
import { sendHostControl } from '../src/zoomControlClient.js';

const roomId = '6f1d6a3e-0e4e-4a4c-9d0e-3f3d6a5b7c11';
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the server writes into the same channel the room is listening on', () => {
  assert.equal(controlChannelName(roomId), roomChannelName(roomId));
  assert.equal(controlChannelName(roomId), `lesson-room:${roomId}`);
  assert.equal(controlChannelName('not-a-room'), '', 'only a real room id names a channel');
  assert.equal(controlChannelName(''), '');
});

test('only the host actions the room understands can be forwarded', () => {
  assert.deepEqual(HOST_CONTROL_KINDS, [
    'permissions', 'mute-all', 'lower-hands', 'share-request', 'share-stop',
    'mute-child', 'video-child', 'remove-child', 'end-all',
  ]);
  for (const kind of HOST_CONTROL_KINDS) assert.equal(isHostControlKind(kind), true);
  for (const kind of ['chat', 'hand', 'reaction', 'share-response', 'nonsense']) {
    assert.equal(isHostControlKind(kind), false, `${kind} is not a tutor command`);
    assert.equal(buildControlEvent({ action: kind, from: 'Tutor' }), null);
  }
});

test('a forwarded command carries only the fields the room knows', () => {
  const request = buildControlEvent({
    action: 'share-request',
    from: '  Mrs   Bello ',
    payload: { target: 'Adé', script: '<img src=x onerror=alert(1)>' },
  });
  assert.equal(request.kind, 'share-request');
  assert.equal(request.from, 'Mrs Bello', 'the author is cleaned');
  assert.equal(request.target, 'Adé');
  assert.equal('script' in request, false, 'an invented field never travels');

  const permissions = buildControlEvent({
    action: 'permissions',
    from: 'Mrs Bello',
    payload: { permissions: { chat: false, recording: true, rogue: false } },
  });
  assert.equal(permissions.permissions.chat, false);
  assert.equal('rogue' in permissions.permissions, false, 'an invented permission never travels');
  assert.deepEqual(Object.keys(permissions.permissions).sort(), [
    'apps', 'captions', 'chat', 'myNotes', 'recording', 'renameSelf', 'share', 'startVideo', 'unmuteSelf',
  ]);

  assert.equal(buildControlEvent({ action: 'mute-child', from: 'x'.repeat(120) }).from.length, 40);
});

test('the endpoint is tutor-only, POST-only, and behind the shared guard', async () => {
  const handler = await read('src/server/zoomControl.js');
  assert.match(handler, /requireAuthenticatedProfile\(req, CONTROL_ROLES/, 'the caller is read from the session');
  assert.match(handler, /const CONTROL_ROLES = \['educator', 'tutor'\]/, 'a learner or parent is never a host');
  assert.match(handler, /resolveLessonAccess\(\{/, 'the lesson decides who its tutor is');
  assert.match(handler, /if \(access !== 'host'\) \{[\s\S]{0,160}sendApiJson\(res, 403/, 'anyone else is refused');
  assert.match(handler, /if \(req\.method !== 'POST'\)/, 'a GET cannot drive a room');
  assert.match(handler, /readSupabaseAdminConfig\(\)/, 'the service key is read on the server');
  assert.match(handler, /apikey: config\.key/, 'the broadcast is signed with the service key');
  assert.equal(/VITE_/.test(handler), false, 'nothing client-side names a secret');

  const router = await read('api/dashboard/[...path].js');
  assert.match(router, /'zoom-control': zoomControlHandler/, 'it rides the existing function');
  const { resolveRoute } = await import('../api/dashboard/[...path].js');
  assert.equal(resolveRoute({ url: '/api/dashboard/zoom-control' }), 'zoom-control', 'the rewritten URL lands on the handler');
  const vercel = JSON.parse(await read('vercel.json'));
  const rewrite = vercel.rewrites.find((entry) => entry.source === '/api/zoom/control');
  assert.equal(rewrite?.destination, '/api/dashboard/zoom-control', 'the public URL stays one segment');
});

test('the client sends the tutor action and survives a refusal', async () => {
  const seen = [];
  const okFetch = async (url, options) => {
    seen.push({ url, options });
    return { ok: true, json: async () => ({ delivered: true }) };
  };
  const delivered = await sendHostControl({ roomId, kind: 'share-request', payload: { target: 'Adé' }, token: 'tok', fetchImpl: okFetch });
  assert.deepEqual(delivered, { delivered: true, reason: '' });
  assert.equal(seen[0].url, '/api/zoom/control');
  assert.equal(seen[0].options.method, 'POST');
  assert.equal(seen[0].options.headers.Authorization, 'Bearer tok');
  assert.deepEqual(JSON.parse(seen[0].options.body), { room: roomId, action: 'share-request', payload: { target: 'Adé' } });

  const refused = await sendHostControl({
    roomId,
    kind: 'mute-child',
    token: 'tok',
    fetchImpl: async () => ({ ok: false, status: 403 }),
  });
  assert.equal(refused.delivered, false);
  assert.equal(refused.reason, 'not-host', 'a refusal is named, not swallowed');

  const offline = await sendHostControl({
    roomId,
    kind: 'share-stop',
    token: 'tok',
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  assert.deepEqual(offline, { delivered: false, reason: 'network' });

  assert.deepEqual(await sendHostControl({ roomId: '', kind: 'share-stop' }), { delivered: false, reason: 'missing' });
  assert.deepEqual(await sendHostControl({ roomId, kind: '', fetchImpl: okFetch }), { delivered: false, reason: 'missing' });
});
