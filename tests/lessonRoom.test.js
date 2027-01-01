import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  MAX_CHAT_LENGTH,
  cameraLabel,
  canShareScreen,
  createPeerId,
  describeMediaError,
  describePeerState,
  describeRoomPhase,
  formatDuration,
  iceServers,
  initials,
  nextCameraId,
  parseIceUrls,
  turnConfigured,
  isRoomMessage,
  readRoomId,
  roomChannelName,
  presenterOf,
  roomPhase,
  roomShareUrl,
  sanitizeName,
  shouldInitiate,
  showsVideo,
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

test('a relay list pasted from the provider becomes stun and turn entries', () => {
  // The list arrives with commas, spaces and newlines depending on where it was
  // copied from, so all three separators have to survive the trip.
  const raw = [
    'stun:stun.relay.example.ca:80',
    'turn:global.relay.example.ca:80',
    'turn:global.relay.example.ca:80?transport=tcp',
    'turn:global.relay.example.ca:443',
    'turns:global.relay.example.ca:443?transport=tcp',
    'not-a-url',
    'turn:global.relay.example.ca:80',
  ].join('\n  ');

  assert.deepEqual(parseIceUrls(raw), [
    'stun:stun.relay.example.ca:80',
    'turn:global.relay.example.ca:80',
    'turn:global.relay.example.ca:80?transport=tcp',
    'turn:global.relay.example.ca:443',
    'turns:global.relay.example.ca:443?transport=tcp',
  ], 'junk is dropped and repeats are collapsed once');

  const servers = iceServers({ VITE_TURN_URL: raw, VITE_TURN_USERNAME: 'tutor', VITE_TURN_CREDENTIAL: 'secret' });
  assert.equal(servers.length, 2);
  assert.deepEqual(servers[0].urls, ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.relay.example.ca:80']);
  assert.equal(servers[0].username, undefined, 'stun never carries turn credentials');
  assert.equal(servers[1].urls.length, 4, 'four relays, udp and tcp on both ports');
  assert.deepEqual(servers[1].urls, [
    'turn:global.relay.example.ca:80',
    'turn:global.relay.example.ca:80?transport=tcp',
    'turn:global.relay.example.ca:443',
    'turns:global.relay.example.ca:443?transport=tcp',
  ]);
  assert.equal(servers[1].username, 'tutor');
  assert.equal(servers[1].credential, 'secret');
  assert.equal(turnConfigured({ VITE_TURN_URL: raw }), true);
  assert.equal(turnConfigured({}), false);
  assert.equal(turnConfigured({ VITE_TURN_URL: 'stun:stun.example.org:19302' }), false);
});

test('a second camera is one press away, and a single camera says so', () => {
  const front = { deviceId: 'front', label: 'Front camera' };
  const back = { deviceId: 'back', label: 'Back camera' };
  assert.equal(nextCameraId([front, back], 'front'), 'back');
  assert.equal(nextCameraId([front, back], 'back'), 'front', 'the list wraps around');
  assert.equal(nextCameraId([front, back], ''), 'front', 'no choice yet starts at the first lens');
  assert.equal(nextCameraId([front, back], 'gone'), 'front', 'an unknown id falls back to the first lens');
  assert.equal(nextCameraId([front], 'front'), 'front');
  assert.equal(nextCameraId([], 'front'), '');
  assert.equal(nextCameraId(['a', 'b'], 'a'), 'b', 'plain ids work too');

  assert.match(cameraLabel(back, 1), /^Back camera/);
  assert.match(cameraLabel(front, 0), /^Front camera/);
  assert.match(cameraLabel({ deviceId: 'x', label: 'USB Video' }, 2), /^Camera 3 — USB Video$/);
  assert.equal(cameraLabel({ deviceId: 'y', label: '' }, 0), 'Camera 1');
  assert.equal(cameraLabel({ deviceId: 'z', label: 'FaceTime HD Camera' }, 0), 'Front camera — FaceTime HD Camera');
});

test('signals are validated before they touch a peer connection', () => {
  assert.equal(isRoomMessage({ type: 'hello' }), true);
  assert.equal(isRoomMessage({ type: 'bye' }), true);
  assert.equal(isRoomMessage({ type: 'share-ask' }), true);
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
  // The room labels the local tile "(you)"; that label is not a name.
  assert.equal(initials('Guest (you)'), 'GY');
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(65), '01:05');
  assert.equal(formatDuration(3725), '1:02:05');
  assert.equal(describePeerState('connected'), 'Connected');
  assert.equal(describePeerState('failed'), 'Connection lost');
  assert.equal(createPeerId().startsWith('p'), true);
});

test('blocked cameras explain themselves instead of failing silently', () => {
  assert.match(describeMediaError({ name: 'NotAllowedError' }), /blocked the camera and microphone/);
  assert.match(describeMediaError({ name: 'NotFoundError' }), /No camera or microphone/);
  assert.match(describeMediaError({ name: 'NotReadableError' }), /Another app is using/);
  assert.match(describeMediaError(new Error('boom')), /could not start/);
});

test('the room knows where the lesson sits in time', () => {
  const start = '2026-12-20T17:00:00.000Z';
  const base = { startAt: start, durationMinutes: 60, endedAt: null };
  assert.equal(roomPhase(base, Date.parse('2026-12-20T16:00:00Z')), 'scheduled');
  assert.equal(roomPhase(base, Date.parse('2026-12-20T16:56:00Z')), 'open');
  assert.equal(roomPhase(base, Date.parse('2026-12-20T17:30:00Z')), 'open');
  assert.equal(roomPhase(base, Date.parse('2026-12-20T18:00:00Z')), 'ended');
  assert.equal(roomPhase({ ...base, endedAt: '2026-12-20T17:10:00Z' }, Date.parse('2026-12-20T17:12:00Z')), 'ended');
  assert.equal(describeRoomPhase('open'), 'Room open');
});

test('the room is a real call: camera, microphone, screen share and peer connections', () => {
  assert.match(room, /getUserMedia\(/);
  assert.match(room, /getDisplayMedia\(/);
  assert.match(room, /new RTCPeerConnection\(/);
  assert.match(room, /replaceTrack\(/);
  assert.match(room, /addIceCandidate\(/);
  assert.match(room, /createOffer\(iceRestart \? \{ iceRestart: true \} : undefined\)/, 'a dropped call offers fresh candidates');
  assert.match(room, /supabase\.channel\(roomChannelName\(state\.roomId\)/);
  assert.match(room, /channel\.track\(/);
  assert.match(room, /data-room-action="join"/);
  assert.match(room, /data-room-action="leave"/);
  assert.match(room, /data-room-action="screen"/);
  assert.match(room, /data-room-action="chat"/);
});

test('the tutor and the child can both share a screen', () => {
  assert.equal(canShareScreen({ supported: true }), true);
  assert.equal(canShareScreen({ supported: true, isHost: true }), true);
  assert.equal(canShareScreen({ supported: true, isLearner: true }), true);
  assert.equal(canShareScreen({ supported: false }), false);
  assert.equal(canShareScreen(), true, 'every participant in the room may present');

  // The control is built by one function, and that function asks the rule.
  assert.match(room, /const supported = canShareScreen\(\{ supported: shareMode\(\) !== 'none' \}\)/);
  assert.match(room, /if \(supported\) \{/);
  assert.match(room, /Share screen with child/);
  assert.match(room, /Share screen with tutor/);
  assert.match(room, /if \(state\.isLearner\) return 'Share screen with tutor';/);
});

test('the host cannot miss the screen control once the lesson is live', () => {
  // A banner with the action inside it, not only a small toolbar icon.
  assert.match(room, /function hostScreenBanner\(\)/);
  assert.match(room, /if \(state\.phase !== 'live'\) return '';/);
  assert.match(room, /<strong>You are the tutor for this lesson\.<\/strong> Share your screen with the child so they can follow along\./);
  assert.match(room, /data-room-action="screen">Share screen with child<\/button>/);
  assert.match(room, /<strong>You are sharing your screen\.<\/strong>/);
  assert.match(room, /\$\{hostScreenBanner\(\)\}/);

  // The lobby offers to join and share in one press.
  assert.match(room, /data-room-action="join-share">Join and share screen with child<\/button>/);
  // The lobby asks for the screen inside the click, then joins and shares.
  assert.match(room, /async function joinThenShare\(\) \{\n  \/\/ Open the picker first, while the click still counts as a user gesture, then\n  \/\/ join and share the chosen screen\.\n  const picked = await pickScreenSource\(\);\n  await join\(\);/);
  assert.match(room, /case 'join-share': void joinThenShare\(\); break;/);

  // Every participant sees the control by name; a tap explains what is missing.
  assert.match(room, /case 'screen-explain': \{/);
  assert.match(room, /if \(!state\.isTutor\) return '';/);
  assert.match(room, /data-room-action="screen-explain"/);

  // A browser that cannot capture its own screen still gets the button and the
  // banner explains the one thing that is missing.
  assert.match(room, /if \(shareMode\(\) === 'none'\) \{\n    \/\/ The button still carries its name for the tutor/);
  assert.match(room, /Screen sharing needs a laptop or desktop\. Open this room on a computer to share your screen with the child\./);
});

test('no media button can be swallowed by a request that never ends', () => {
  assert.match(room, /const MEDIA_WAIT_MS = 15000;/);
  assert.match(room, /function mediaBusy\(what = 'camera'\)/);
  assert.match(room, /if \(Date\.now\(\) - state\.pendingSince <= MEDIA_WAIT_MS\) return true;/);
  assert.match(room, /state\.me\.error = `Your \$\{what\} did not start\. Try again\.`;/);
  // Every media control answers the press, even while a device is starting.
  for (const label of ['microphone', 'camera']) {
    assert.match(room, new RegExp(`if \\(mediaBusy\\('${label}'\\)\\) \\{\\n    toast\\('Your ${label} is still starting`));
  }
  assert.equal((room.match(/if \(state\.me\.pending\) return;/g) || []).length, 0);
  // Two captures in flight make the second wait behind the first prompt.
  assert.match(room, /if \(state\.mediaRequest\) return state\.mediaRequest;/);
  assert.match(room, /state\.pendingSince = Date\.now\(\);/);
});

test('the room asks again for the host when the session arrives late', () => {
  assert.match(room, /async function refreshHost\(\)/);
  assert.match(room, /state\.me\.userId = session\.user\.id;\n      void refreshHost\(\);/);
  assert.match(room, /await supabase\.auth\.refreshSession\(\);/);
  assert.match(room, /You are the tutor for this lesson\. Share your screen with the child when you are ready\./);
});

test('the room lists the cameras, so a dead default one is not the end', () => {
  assert.match(room, /async function listDevices\(\)/);
  assert.match(room, /async function switchDevice\(kind, deviceId\)/);
  assert.match(room, /deviceIds: state\.deviceIds,/);
  assert.match(room, /deviceIds: storedDeviceIds\(\),/);
  assert.match(room, /const DEVICE_STORE = 'idilewa-room-devices';/);
  assert.match(room, /data-room-device="\$\{kind\}"/);
  assert.match(room, /void switchDevice\(select\.dataset\.roomDevice, select\.value\)/);
  assert.match(room, /'devicechange'/);
  assert.match(room, /data-device-slot="room"/);
  assert.match(room, /data-device-slot="prejoin"/);
});

test('tiles follow the call-app grid, with my own view floating once someone joins', () => {
  assert.match(room, /\.stage\[data-count="2"\]\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
  assert.match(room, /\.stage\[data-count="3"\],\.stage\[data-count="4"\]\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
  assert.match(room, /\.stage\.has-peers \.tile\.is-self\{position:absolute/);
  assert.match(room, /\.stage\.has-peers \.tile\.is-self\{[^}]*aspect-ratio:3\/4/, 'the floating self view is tall enough to show the whole face');
  assert.match(room, /\.stage\.has-peers \.tile\.is-self video\{object-fit:cover;object-position:center 30%\}/, 'the self view crop aims at the face');
  assert.match(room, /@media \(max-width:820px\)\{\.stage\[data-count\]\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(room, /\.ctrl\{width:48px;min-height:48px;padding:0;border-radius:9999px/);
  assert.match(room, /tile\.classList\.toggle\('is-self', Boolean\(local\)\);/);
  assert.match(room, /stage\.classList\.toggle\('has-peers', hasPeers\);/);
  assert.match(room, /stage\.dataset\.count = String\(hasPeers \? Math\.max\(1, tiles - 1\) : tiles \|\| 1\);/);
  // On a phone the far side fills the screen and my own card stays a picture.
  assert.match(room, /\.stage\.has-peers \.tile:not\(\.is-self\)\{aspect-ratio:auto;min-height:clamp\(240px,52dvh,520px\);max-width:100%\}/);
  assert.match(room, /\.stage\.has-peers \.tile\.is-self \.tile-bar\{display:none\}/);
});

test('the booking owner counts as the host when the meeting row disagrees', () => {
  assert.match(server, /async function hostIdsFor\(admin, meeting\)/);
  assert.match(server, /\.from\('lesson_bookings'\)/);
  assert.match(server, /\.eq\('meeting_id', meeting\.id\)/);
  assert.match(server, /\.limit\(5\)/);
  assert.match(server, /return hosts\.has\(userId\);/);
  assert.match(server, /const isHost = await callerIsHost\(admin, userId, meeting\);/);
  assert.match(server, /const isTutor = await callerIsTutor\(admin, userId\);/);
  assert.match(server, /const isLearner = await callerIsLearner\(admin, userId\);/);
});

test('the room learns who the host is from the server, not from the browser', () => {
  assert.match(room, /Authorization: `Bearer \$\{token\}`/);
  assert.match(room, /state\.isHost = room\?\.isHost === true;/);
  assert.match(room, /state\.isTutor = room\?\.isTutor === true;/);
  assert.match(room, /state\.isLearner = room\?\.isLearner === true;/);
  assert.match(server, /const isHost = await callerIsHost\(admin, userId, meeting\);/);
  assert.match(server, /\.select\('id,topic,details,learner_name,start_at,duration_minutes,join_url,meeting_password,started_at,ended_at,educator_id'\)/);
  // The host id decides the answer; it is never handed to the browser.
  assert.doesNotMatch(server, /educator_id:\s*meeting\.educator_id/);
  assert.match(server, /isHost,\n      isTutor,\n      isLearner,\n      zoom: \{/);
  assert.match(server, /\n      id: meeting\.id,\n      topic: meeting\.topic,/);
  // The room says whether the embedded meeting can open at all.
  assert.match(server, /enabled: Boolean\(meeting\.zoom_meeting_id\) && isZoomSdkConfigured\(\)/);
});

test('a shared screen is the big picture, even with the camera off', () => {
  assert.equal(showsVideo({ cam: false, screen: true, hasVideoTrack: true }), true);
  assert.equal(showsVideo({ cam: false, screen: false, hasVideoTrack: true }), false);
  assert.equal(showsVideo({ cam: true, screen: false, hasVideoTrack: true }), true);
  assert.equal(showsVideo({ cam: true, screen: true, hasVideoTrack: false }), false);

  assert.equal(presenterOf({ id: 'me', screen: true }, [{ id: 'a', screen: true }]), 'me');
  assert.equal(presenterOf({ id: 'me', screen: false }, [{ id: 'a', screen: false }, { id: 'b', screen: true }]), 'b');
  assert.equal(presenterOf({ id: 'me', screen: false }, []), '');

  assert.match(room, /const showVideo = showsVideo\(\{ cam, screen, hasVideoTrack \}\)/);
  assert.match(room, /tile\.classList\.toggle\('is-screen', isPresenter\)/);
  assert.match(room, /stage\.classList\.toggle\('is-presenting', Boolean\(presenting\)\)/);
  assert.match(room, /id="roomPresenter"/);
  assert.match(room, /You are sharing your screen\. Everyone in the room can see it\./);
  assert.match(room, /is sharing a screen\. It is on the big screen below\./);
});

test('a live camera is never hidden behind the initials avatar', () => {
  // The avatar sits on top of the video unless the tile hides it, which made a
  // working camera look switched off in the room while the preview worked.
  assert.match(room, /\.tile:not\(\.is-hidden\) \.tile-avatar\{display:none\}/);
  assert.match(room, /\.tile video\{position:relative;z-index:1;/);
  assert.match(room, /\.tile-avatar\{position:absolute;inset:0;z-index:0;/);
  assert.match(room, /showVideo = showsVideo\(\{ cam, screen, hasVideoTrack \}\)/);
});

test('stopping a screen twice does not toast twice', () => {
  // The button, the browser bar and the track ending all call this.
  assert.match(room, /if \(!state\.screenStream && !state\.me\.screen\) return;/);
  const stopBody = room.slice(room.indexOf('function stopScreen('));
  const toastCount = (stopBody.slice(0, stopBody.indexOf('\n}')).match(/toast\(/g) || []).length;
  assert.equal(toastCount, 1);
});

test('my own tile plays the screen I am sending, so I can see it arrive', () => {
  assert.match(room, /const mine = state\.screenStream \|\| \(camLive \? state\.me\.stream : null\)/);
  assert.match(room, /state\.screenStream = display;/);
  assert.match(room, /track\.addEventListener\('ended', \(\) => \{ void stopScreen\(\); \}\)/);
  assert.match(room, /display\?\.getTracks\?\.\(\)\.forEach\(\(item\) => \{ try \{ item\.stop\(\); \} catch \(_\) \{ \/\* already gone \*\/ \} \}\)/);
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
  assert.match(bridge, /Open lesson room/);
  assert.match(bridge, /function interceptRoomEntry\(\)/);
  assert.match(bridge, /closest\('\[data-action="start"\]'\)/);
  assert.match(bridge, /event\.stopPropagation\(\);[\s\S]{0,80}window\.location\.assign\(path\)/);
  assert.match(bridge, /interceptRoomEntry\(\);[\s\S]{0,200}?interceptLiveActions\(\);/);
});

test('a camera or microphone switched back on is asked for again, not just un-muted', () => {
  // Turning a device on only worked while its track existed. A refused or busy
  // camera had no track at all, so the button did nothing for the rest of the
  // lesson. Both toggles now capture on demand.
  assert.match(room, /import \{ ensureTracks, mostUsefulError, releaseTracks, trackOf, videoInputs \} from '\.\/lessonMedia\.js'/);
  assert.match(room, /await requestMedia\(\['video'\]\)/);
  assert.match(room, /await requestMedia\(\['audio'\]\)/);
  assert.match(room, /requestMedia\(\['audio', 'video'\]\)/, 'joining asks for both devices');
  assert.match(room, /await sender\.replaceTrack\(track\)/, 'a late track reaches every open call');
  assert.match(room, /data-room-action="retry-media"/);
  assert.match(room, /addEventListener\?\.\('ended'/, 'a camera taken away mid-lesson is noticed');
  assert.match(room, /\.room-media-notice/);
  assert.match(room, /Starting camera…/);
  assert.match(room, /disabled/, 'the button cannot be pressed twice while the camera starts');
});

test('both people in the room can stop the camera, flip it, and the tutor hands the camera back after a share', () => {
  assert.match(room, /data-room-action="cam-flip"/, 'the switch camera control exists');
  assert.match(room, /async function switchCamera\(\)/, 'and it cycles to the next lens');
  assert.match(room, /await switchDevice\('video', next\)/, 'through the same track swap the device list uses');
  assert.match(room, /case 'cam-flip': void switchCamera\(\); break;/);
  // The same control bar is painted for the host and for the learner, so a child
  // can start or stop their own camera and reach the other lens on a phone.
  assert.doesNotMatch(room.split('function controlsMarkup')[1].split('function renderRoom')[0], /isHost/, 'camera controls are not gated on being the tutor');
  assert.match(room, /async function stopScreen\(\{ announce = true \} = \{\}\)/);
  assert.match(room, /await peer\.videoSender\.replaceTrack\(camera \|\| null\)/, 'and the learner gets the camera back, not a frozen screen, without forcing a camera on');
  assert.match(room, /track\.addEventListener\('ended', \(\) => \{ void stopScreen\(\); \}\)/, "the browser's own stop-sharing bar goes through the same path");
  assert.match(room, /screenStopping/, 'two stop events for one share only act once');
});

test('the child can present too, and a phone presents with its camera', () => {
  assert.match(room, /isLearner: false/);
  assert.match(room, /function cameraShareSupported\(\)/);
  assert.match(room, /function shareMode\(\)/);
  assert.match(room, /async function toggleScreen\(\)/);
  assert.match(room, /data-room-action="ask-share">Ask child to share<\/button>/);
  assert.match(room, /data-room-action="share-dismiss">Not now<\/button>/);
  assert.match(room, /sendSignal\(\{ type: 'share-ask' \}\)/);
  assert.match(room, /if \(message\.type === 'share-ask'\)/);
  assert.match(room, /<div id="roomShareAsk">/);
  assert.match(room, /facingMode: \{ ideal: 'environment' \}/);
  assert.match(room, /This device cannot capture the screen, so your camera is showing your page\./);
  assert.match(room, /state\.shareSource = source;/);
  assert.match(server, /async function callerIsLearner\(admin, userId\)/);
  assert.match(server, /isLearner,/);
  // A shared screen keeps the big tile on a phone too, even for my own tile.
  assert.match(room, /\.stage\.is-presenting \.tile\.is-screen\{position:relative;inset:auto/);
  // The share control has a name for screen readers on a phone, where the label is hidden.
  assert.match(room, /aria-label="\$\{label\}"/);
});

test('the email that says the lesson has started opens the Idilewa room', async () => {
  const webhook = await readFile(new URL('../src/server/zoomWebhook.js', import.meta.url), 'utf8');
  assert.match(webhook, /lessonRoomUrl\(meeting\.id\)/);
  assert.doesNotMatch(webhook, /meeting\.join_url/);
  assert.doesNotMatch(webhook, /meeting\.meeting_password/);
  assert.doesNotMatch(webhook, /Zoom lesson/);
});

test('the family invitation carries the room link and nothing else to open', async () => {
  const educator = await readFile(new URL('../src/server/dashboardEducator.js', import.meta.url), 'utf8');
  assert.match(educator, /const subject = `Your Idilewa lesson: \$\{meeting\.topic\}`/);
  assert.match(educator, /The room is the only door/);
  assert.doesNotMatch(educator, /Direct Zoom link/);
  assert.doesNotMatch(educator, /meeting\.password \? `<p><strong>Passcode/);
  assert.match(educator, /The lesson room could not be saved, so no link was sent/);
});
