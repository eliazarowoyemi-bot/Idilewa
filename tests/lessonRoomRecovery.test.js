import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { iceRetryDelay, politeFor, shouldInitiate } from '../src/liveRoomSignaling.js';

const room = await readFile(new URL('../src/lessonRoom.js', import.meta.url), 'utf8');
const viteConfig = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');

function body(name) {
  const start = room.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} is defined`);
  // Skip the parameter list: a destructured default carries braces of its own.
  let parens = 0;
  let index = room.indexOf('(', start);
  for (; index < room.length; index += 1) {
    if (room[index] === '(') parens += 1;
    else if (room[index] === ')') {
      parens -= 1;
      if (!parens) break;
    }
  }
  let depth = 0;
  for (index = room.indexOf('{', index); index < room.length; index += 1) {
    if (room[index] === '{') depth += 1;
    else if (room[index] === '}') {
      depth -= 1;
      if (!depth) return room.slice(start, index + 1);
    }
  }
  throw new Error(`${name} never closes`);
}

test('the peer that did not start the call gives way when two offers cross', () => {
  assert.equal(shouldInitiate('a', 'b'), true);
  assert.equal(politeFor('a', 'b'), false);
  assert.equal(politeFor('b', 'a'), true);
  assert.equal(politeFor('a', 'a'), false);
  assert.equal(politeFor('', 'b'), false);
});

test('a retry waits longer each time and then gives up', () => {
  assert.equal(iceRetryDelay(0), 4000);
  assert.equal(iceRetryDelay(1), 8000);
  assert.equal(iceRetryDelay(4), 20000);
  assert.equal(iceRetryDelay(5), 0);
  assert.equal(iceRetryDelay(9), 0);
});

test('a refused camera keeps its switch on so the next try asks again', () => {
  // The work lives in runMediaRequest; requestMedia only shares one request
  // between the join and the buttons.
  const request = body('runMediaRequest');
  assert.doesNotMatch(request, /state\.me\.(cam|mic) = false/, 'a failure never switches the device off');
  assert.match(request, /broadcastMedia\(\)/, 'a track that arrives late is announced');
});

test('the room joins even while a phone is still answering about its camera', () => {
  const join = body('join');
  assert.match(join, /Promise\.race\(\[requestMedia/);
  assert.ok(join.indexOf('connectChannel()') > join.indexOf('Promise.race'), 'the call connects after the short wait');
});

test('a microphone or camera button starts a missing device instead of muting nothing', () => {
  for (const name of ['toggleMic', 'toggleCam']) {
    const source = body(name);
    assert.match(source, /if \(!track\)/, `${name} checks for a live track first`);
    assert.match(source, /state\.me\.(mic|cam) = true;[\s\S]*requestMedia/, `${name} asks for the device again`);
  }
});

test('two offers crossing are resolved instead of throwing', () => {
  const signal = body('handleSignal');
  assert.match(signal, /politeFor\(state\.me\.id, from\)/, 'the polite peer yields');
  assert.match(signal, /type: 'rollback'/, 'the polite peer rolls its own offer back');
  assert.match(signal, /resetPeer\(from\)/, 'a wedged call is rebuilt');
});

test('a call that drops is offered again with fresh candidates', () => {
  const retry = body('scheduleIceRetry');
  assert.match(retry, /iceRetryDelay\(entry\.retries\)/);
  assert.match(retry, /offerTo\(id, \{ iceRestart: true \}\)/);
  const offer = body('offerTo');
  assert.match(offer, /createOffer\(iceRestart \? \{ iceRestart: true \} : undefined\)/);
  const connection = body('peerConnection');
  assert.match(connection, /'failed' \|\| pc\.connectionState === 'disconnected'/, 'a dropped call is noticed');
  assert.match(connection, /clearPeerTimer\(entry\)/, 'a call that connects stops retrying');
});

test('sound and picture arriving separately share one stream per person', () => {
  const connection = body('peerConnection');
  assert.match(connection, /entry\.stream\.addTrack\(event\.track\)/, 'a later track is added, never swapped in');
  assert.match(connection, /incoming !== entry\.stream/);
});

test('other people see the devices that really work, not the ones that were asked for', () => {
  const presence = body('connectChannel');
  assert.match(presence, /channel\.track\(\{ name: state\.me\.name, \.\.\.liveMediaState\(\) \}\)/);
  const broadcast = body('broadcastMedia');
  assert.match(broadcast, /liveMediaState\(\)/);
  const live = body('liveMediaState');
  assert.match(live, /trackOf\(state\.me\.stream, 'audio'\)/);
  assert.match(live, /trackOf\(state\.me\.stream, 'video'\)/);
});

test('a blocked call is explained in plain words with one way out', () => {
  const notice = body('blockedNotice');
  assert.match(notice, /could not reach/);
  assert.match(notice, /data-room-action="reconnect"/);
  assert.match(room, /case 'reconnect': reconnectPeers\(\); break;/);
  assert.match(body('reconnectPeers'), /resetPeer\(id\)/);
  assert.match(body('renderRoom'), /blockedNotice\(\)/);
});

test('leaving stops every retry timer', () => {
  const leave = body('leave');
  assert.match(leave, /clearPeerTimer\(peer\)/);
});

test('the relay reaches the browser, not just the build machine', () => {
  // Vite only exposes names on the envPrefix allow-list, and only inlines them
  // when each one is read statically. Miss either and the deployed room quietly
  // falls back to STUN alone, which is exactly what strict networks cannot use.
  for (const name of ['VITE_TURN_URL', 'VITE_TURN_USERNAME', 'VITE_TURN_CREDENTIAL']) {
    assert.match(viteConfig, new RegExp(`'${name}'`), `${name} is on the envPrefix allow-list`);
    assert.match(room, new RegExp(`${name}: import\\.meta\\.env\\?\\.${name}`), `${name} is read statically`);
  }
  assert.match(room, /iceServers\(mediaEnv\)/);
  assert.doesNotMatch(room, /iceServers\(import\.meta\.env/, 'the whole env object is never passed through');
});
