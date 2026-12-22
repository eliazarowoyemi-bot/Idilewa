import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  MAX_CHAT_LENGTH,
  createPeerId,
  describeMediaError,
  describePeerState,
  describeRoomPhase,
  formatDuration,
  iceServers,
  initials,
  isRoomMessage,
  readRoomId,
  roomChannelName,
  roomPhase,
  roomShareUrl,
  sanitizeName,
  shouldInitiate,
} from '../src/liveRoomSignaling.js';
import { roomPath } from '../src/tutorLiveData.js';

const room = await readFile(new URL('../src/lessonRoom.js', import.meta.url), 'utf8');
const page = await readFile(new URL('../lesson-room.html', import.meta.url), 'utf8');
const server = await readFile(new URL('../src/server/lessonRoom.js', import.meta.url), 'utf8');
const bridge = await readFile(new URL('../src/tutorLiveData.js', import.meta.url), 'utf8');

const ROOM_ID = '3f1c9b6e-7d2a-4c58-9b41-6a0d5f2e8c17';

test('a room link is only accepted when it carries a real meeting id', () => {
  assert.equal(readRoomId(`?room=${ROOM_ID}`), ROOM_ID);
  assert.equal(readRoomId(`?id=${ROOM_ID.toUpperCase()}`), ROOM_ID);
  assert.equal(readRoomId('?room=../admin'), '');
  assert.equal(readRoomId('?room=123'), '');
  assert.equal(readRoomId(''), '');
  assert.equal(roomChannelName(ROOM_ID), `lesson-room:${ROOM_ID}`);
  assert.equal(roomChannelName('nope'), '');
});

test('the share link always points at Idilewa itself', () => {
  assert.equal(roomShareUrl('https://idilewa.com/', ROOM_ID), `https://idilewa.com/lesson-room?room=${ROOM_ID}`);
  assert.equal(roomShareUrl('https://idilewa.com', 'not-a-room'), '');
  assert.equal(roomPath(ROOM_ID), `/lesson-room?room=${ROOM_ID}`);
  assert.equal(roomPath('zoom.us/j/123'), '');
  assert.equal(roomPath(''), '');
});

test('only one side offers, so two peers never collide', () => {
  assert.equal(shouldInitiate('a', 'b'), true);
  assert.equal(shouldInitiate('b', 'a'), false);
  assert.equal(shouldInitiate('a', 'a'), false);
  assert.equal(shouldInitiate('', 'a'), false);
});

test('ice servers default to stun and take turn from the environment', () => {
  const plain = iceServers({});
  assert.equal(plain.length, 1);
  assert.match(plain[0].urls[0], /^stun:/);

  const withTurn = iceServers({
    VITE_TURN_URL: 'turn:turn.example.org:3478, turns:turn.example.org:5349',
    VITE_TURN_USERNAME: 'tutor',
    VITE_TURN_CREDENTIAL: 'secret',
  });
  assert.equal(withTurn.length, 2);
  assert.deepEqual(withTurn[1].urls, ['turn:turn.example.org:3478', 'turns:turn.example.org:5349']);
  assert.equal(withTurn[1].username, 'tutor');

  assert.equal(iceServers({ VITE_TURN_URL: '  ' }).length, 1);
});

test('signals are validated before they touch a peer connection', () => {
  assert.equal(isRoomMessage({ type: 'hello' }), true);
  assert.equal(isRoomMessage({ type: 'bye' }), true);
  assert.equal(isRoomMessage({ type: 'offer', sdp: { type: 'offer', sdp: 'v=0' } }), true);
  assert.equal(isRoomMessage({ type: 'offer' }), false);
  assert.equal(isRoomMessage({ type: 'answer', sdp: 'v=0' }), false);
  assert.equal(isRoomMessage({ type: 'ice', candidate: { candidate: 'x' } }), true);
  assert.equal(isRoomMessage({ type: 'ice' }), false);
  assert.equal(isRoomMessage({ type: 'media', mic: true, cam: false, screen: false }), true);
  assert.equal(isRoomMessage({ type: 'media', mic: 'yes', cam: false, screen: false }), false);
  assert.equal(isRoomMessage({ type: 'chat', text: 'hello' }), true);
  assert.equal(isRoomMessage({ type: 'chat', text: '   ' }), false);
  assert.equal(isRoomMessage({ type: 'chat', text: 'x'.repeat(MAX_CHAT_LENGTH + 1) }), false);
  assert.equal(isRoomMessage({ type: 'exec', cmd: 'rm -rf' }), false);
  assert.equal(isRoomMessage(null), false);
  assert.equal(isRoomMessage('hello'), false);
});

test('names, initials, timer and peer states read well', () => {
  assert.equal(sanitizeName('  Adé   Ọlá  '), 'Adé Ọlá');
  assert.equal(sanitizeName('', 'Guest'), 'Guest');
  assert.equal(sanitizeName('x'.repeat(80)).length, 40);
  assert.equal(initials('Adé Ọlá'), 'AỌ');
  assert.equal(initials(''), '·');
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(65), '01:05');
  assert.equal(formatDuration(3725), '1:02:05');
  assert.equal(describePeerState('connected'), 'Connected');
  assert.equal(describePeerState('failed'), 'Connection Lost');
  assert.equal(createPeerId().startsWith('p'), true);
});

test('blocked cameras explain themselves instead of failing silently', () => {
  assert.match(describeMediaError({ name: 'NotAllowedError' }), /Blocked The Camera And Microphone/);
  assert.match(describeMediaError({ name: 'NotFoundError' }), /No Camera Or Microphone/);
  assert.match(describeMediaError({ name: 'NotReadableError' }), /Another App Is Using/);
  assert.match(describeMediaError(new Error('boom')), /Could Not Start/);
});

test('the room knows where the lesson sits in time', () => {
  const start = '2026-12-20T17:00:00.000Z';
  const base = { startAt: start, durationMinutes: 60, endedAt: null };
  assert.equal(roomPhase(base, Date.parse('2026-12-20T16:00:00Z')), 'scheduled');
  assert.equal(roomPhase(base, Date.parse('2026-12-20T16:56:00Z')), 'open');
  assert.equal(roomPhase(base, Date.parse('2026-12-20T17:30:00Z')), 'open');
  assert.equal(roomPhase(base, Date.parse('2026-12-20T18:00:00Z')), 'ended');
  assert.equal(roomPhase({ ...base, endedAt: '2026-12-20T17:10:00Z' }, Date.parse('2026-12-20T17:12:00Z')), 'ended');
  assert.equal(describeRoomPhase('open'), 'Room Open');
});

test('the room is a real call: camera, microphone, screen share and peer connections', () => {
  assert.match(room, /getUserMedia\(/);
  assert.match(room, /getDisplayMedia\(/);
  assert.match(room, /new RTCPeerConnection\(/);
  assert.match(room, /replaceTrack\(/);
  assert.match(room, /addIceCandidate\(/);
  assert.match(room, /restartIce\(\)/);
  assert.match(room, /supabase\.channel\(roomChannelName\(state\.roomId\)/);
  assert.match(room, /channel\.track\(/);
  assert.match(room, /data-room-action="join"/);
  assert.match(room, /data-room-action="leave"/);
  assert.match(room, /data-room-action="screen"/);
  assert.match(room, /data-room-action="chat"/);
});

test('the room never sends anyone to another website', () => {
  assert.doesNotMatch(room, /zoom\.us/i);
  assert.doesNotMatch(room, /window\.open\(/);
  assert.doesNotMatch(room, /location\.href\s*=\s*['"]https?:/);
  assert.doesNotMatch(room, /href="https?:\/\//);
  const links = [...room.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(links.length > 0);
  for (const href of links) assert.match(href, /^\/(?!\/)/, `off-site link: ${href}`);
  assert.doesNotMatch(page, /zoom/i);
  assert.match(page, /src="\.\/src\/lessonRoom\.js"/);
});

test('the room keeps the Idilewa palette and mobile rules', () => {
  assert.match(room, /--id-forest:#1b4332/);
  assert.match(room, /--id-canvas:#FAFAF9/);
  assert.match(room, /env\(safe-area-inset-bottom\)/);
  assert.match(room, /prefers-reduced-motion/);
  assert.match(room, /font-variant-numeric:tabular-nums/);
  assert.match(room, /min-height:48px/);
});

test('the lesson endpoint stops handing out an outside meeting link', () => {
  assert.doesNotMatch(server, /joinUrl: meeting\.join_url/);
  assert.doesNotMatch(server, /password: meeting\.meeting_password/);
  assert.match(server, /export function lessonRoomUrl/);
});

test('the tutor dashboard opens the in-app room from its own buttons', () => {
  assert.match(bridge, /window\.location\.assign\(path\)/);
  assert.match(bridge, /Open Lesson Room/);
  assert.match(bridge, /function interceptRoomEntry\(\)/);
  assert.match(bridge, /closest\('\[data-action="start"\]'\)/);
  assert.match(bridge, /event\.stopPropagation\(\);[\s\S]{0,80}window\.location\.assign\(path\)/);
  assert.match(bridge, /interceptRoomEntry\(\);[\s\S]{0,200}?interceptLiveActions\(\);/);
});
