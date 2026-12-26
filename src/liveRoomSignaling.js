/**
 * Pure helpers for the in-app lesson room.
 *
 * The room is a WebRTC mesh that signals over a Supabase Realtime channel, so
 * everything here stays free of DOM and network code and can be tested.
 */

export const ROOM_CAPACITY = 6;
export const MESSAGE_TYPES = new Set(['hello', 'offer', 'answer', 'ice', 'media', 'chat', 'bye', 'share-ask', 'record-ask', 'record-vote', 'record-start', 'record-stop']);
export const MAX_CHAT_LENGTH = 1000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_STUN = ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'];

export function readRoomId(search) {
  const params = new URLSearchParams(String(search || ''));
  const raw = String(params.get('room') || params.get('id') || '').trim();
  return UUID_PATTERN.test(raw) ? raw.toLowerCase() : '';
}

export function roomChannelName(roomId) {
  const id = String(roomId || '').trim().toLowerCase();
  return UUID_PATTERN.test(id) ? `lesson-room:${id}` : '';
}

export function createPeerId(random = Math.random) {
  const noise = Math.floor(Math.abs(random()) * 1e9).toString(36);
  return `p${noise}${Date.now().toString(36).slice(-4)}`;
}

export function sanitizeName(value, fallback = 'Guest') {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return clean || fallback;
}

export function initials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    // "(you)" is a label, not a name: it must not become an initial.
    .map((part) => part.replace(/[^\p{L}\p{N}]+/gu, ''))
    .filter(Boolean)
    .slice(0, 2);
  if (!parts.length) return '·';
  return parts.map((part) => part[0].toUpperCase()).join('');
}

/** The peer with the smaller id offers, so two peers never offer at once. */
export function shouldInitiate(myId, theirId) {
  const mine = String(myId || '');
  const theirs = String(theirId || '');
  if (!mine || !theirs || mine === theirs) return false;
  return mine < theirs;
}

/** The peer that does not start the call gives way when two offers cross. */
export function politeFor(myId, theirId) {
  if (!myId || !theirId || myId === theirId) return false;
  return !shouldInitiate(myId, theirId);
}

/**
 * A call that never connects is usually a network that blocks direct media.
 * Retry a few times with a growing gap, then stop and say so instead of
 * spinning forever behind a "Connecting…" label.
 */
export function iceRetryDelay(attempt) {
  const count = Math.max(0, Math.floor(Number(attempt) || 0));
  if (count >= 5) return 0;
  return Math.min(20000, 4000 * (count + 1));
}

/**
 * A relay list is copied out of a provider dashboard, so it arrives with commas,
 * spaces or newlines. Anything that is not a STUN/TURN URL is dropped rather
 * than handed to the browser, which rejects the whole list for one bad entry.
 */
export function parseIceUrls(value) {
  const urls = new Set();
  for (const raw of String(value ?? '').split(/[\s,]+/)) {
    const url = raw.trim();
    if (!url) continue;
    if (!/^(stuns?|turns?):[^\s,]+$/i.test(url)) continue;
    urls.add(url);
  }
  return [...urls];
}

const isTurnUrl = (url) => /^turns?:/i.test(url);

export function iceServers(env = {}) {
  const urls = parseIceUrls(env.VITE_TURN_URL);
  // STUN stays in its own entry: credentials on a STUN server are ignored by
  // most browsers, and mixing them hides a relay that was never configured.
  const stun = [...new Set([...DEFAULT_STUN, ...urls.filter((url) => !isTurnUrl(url))])];
  const servers = [{ urls: stun }];
  const turn = urls.filter(isTurnUrl);
  if (turn.length) {
    const username = String(env.VITE_TURN_USERNAME || '').trim();
    const credential = String(env.VITE_TURN_CREDENTIAL || '').trim();
    servers.push({ urls: turn, ...(username ? { username, credential } : {}) });
  }
  return servers;
}

/** True when a relay is configured, so the room can tell strict networks apart. */
export function turnConfigured(env = {}) {
  return parseIceUrls(env.VITE_TURN_URL).some(isTurnUrl);
}

/**
 * The next camera in the list, wrapping round. A phone's front and back lenses
 * are two entries, so one control flips between them; with a single camera the
 * same id comes back and the caller knows there is nothing to switch to.
 */
export function nextCameraId(devices = [], currentId = '') {
  const ids = (Array.isArray(devices) ? devices : [])
    .map((device) => (typeof device === 'string' ? device : device?.deviceId))
    .map((id) => String(id || '').trim())
    .filter(Boolean)
    .filter((id, index, list) => list.indexOf(id) === index);
  if (ids.length < 2) return ids[0] || '';
  const current = String(currentId || '').trim();
  const index = ids.indexOf(current);
  return ids[(index + 1) % ids.length] || ids[0];
}

/**
 * Cameras are named, not numbered: "Back camera" is what a phone shows, and a
 * laptop's own label ("FaceTime HD") is better than "Camera 1" to everyone else.
 */
export function cameraLabel(device = {}, index = 0) {
  const label = String(device?.label || '').replace(/\s+/g, ' ').trim();
  const position = /(back|rear|environment)/i.test(label)
    ? 'Back camera'
    : /(front|user|facetime)/i.test(label)
      ? 'Front camera'
      : `Camera ${Number(index) + 1}`;
  if (!label || label.toLowerCase() === position.toLowerCase()) return position;
  return `${position} — ${label.slice(0, 40)}`;
}

export function isRoomMessage(value) {
  if (!value || typeof value !== 'object') return false;
  if (!MESSAGE_TYPES.has(value.type)) return false;
  if (value.type === 'chat') {
    const text = typeof value.text === 'string' ? value.text.trim() : '';
    return text.length > 0 && text.length <= MAX_CHAT_LENGTH;
  }
  if (value.type === 'ice') return Boolean(value.candidate);
  if (value.type === 'offer' || value.type === 'answer') {
    return Boolean(value.sdp) && typeof value.sdp === 'object';
  }
  if (value.type === 'media') {
    return typeof value.mic === 'boolean' && typeof value.cam === 'boolean' && typeof value.screen === 'boolean';
  }
  if (value.type === 'record-ask') return Boolean(String(value.askId || '').trim());
  if (value.type === 'record-vote') {
    return Boolean(String(value.askId || '').trim())
      && typeof value.agree === 'boolean'
      && typeof value.userId === 'string';
  }
  return true;
}

/**
 * Recording needs a yes from everyone in the room, and each yes has to come
 * from a signed-in account so the consent can be stored with the lesson.
 */
export function consentStatus(votes, peerIds) {
  const seen = new Map();
  for (const vote of Array.isArray(votes) ? votes : []) {
    const peerId = String(vote?.peerId || '');
    if (peerId) seen.set(peerId, vote);
  }
  const ids = (Array.isArray(peerIds) ? peerIds : []).map(String).filter(Boolean);
  if (!ids.length) return { ready: false, waiting: [], refused: [], unsigned: [] };
  const waiting = ids.filter((id) => !seen.has(id));
  const refused = ids.filter((id) => seen.has(id) && seen.get(id).agree === false);
  const unsigned = ids.filter((id) => seen.has(id) && seen.get(id).agree === true && !String(seen.get(id).userId || '').trim());
  return { ready: !waiting.length && !refused.length && !unsigned.length, waiting, refused, unsigned };
}

export function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const pad = (value) => String(value).padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`;
}

export function roomShareUrl(origin, roomId) {
  const id = String(roomId || '').trim().toLowerCase();
  if (!UUID_PATTERN.test(id)) return '';
  const base = String(origin || '').replace(/\/+$/, '');
  return `${base}/lesson-room?room=${encodeURIComponent(id)}`;
}

export function describeMediaError(error) {
  const name = String(error?.name || '');
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Your browser blocked the camera and microphone. Click the camera icon in the address bar, choose Allow, and reload. If Chrome never asked, open Windows Settings → Privacy & security → Camera and turn on Let desktop apps access your camera.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') {
    return 'No camera or microphone was found. You can still join and listen. If this computer has a camera, check Windows Settings → Privacy & security → Camera.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Another app is using your camera or microphone. Zoom keeps the camera after a call, so quit Zoom completely, then press Try again. You can also pick another device below.';
  }
  if (name === 'TimeoutError') {
    return 'Your camera or microphone did not answer. Quit Zoom and any other app that may hold it, then press Try again.';
  }
  if (name === 'NoLiveTrackError') {
    return 'The device answered but sent no picture or sound. Quit Zoom or any other app using the camera, or pick another camera below, then try again.';
  }
  return 'Your camera and microphone could not start. You can still join and listen.';
}

export function describePeerState(connectionState) {
  switch (connectionState) {
    case 'connected': return 'Connected';
    case 'connecting': return 'Connecting…';
    case 'disconnected': return 'Reconnecting…';
    case 'failed': return 'Connection lost';
    case 'closed': return 'Left';
    default: return 'Waiting…';
  }
}

/** Where the lesson is in its life, from the tutor's point of view. */
export function roomPhase(room, now = Date.now()) {
  if (!room) return 'unknown';
  if (room.endedAt) return 'ended';
  const start = Date.parse(room.startAt || '');
  if (!Number.isFinite(start)) return 'scheduled';
  if (now - start > 30 * 60 * 1000) return 'ended';
  if (now >= start - 5 * 60 * 1000) return 'open';
  return 'scheduled';
}

/**
 * Everyone in the lesson can present: the tutor shares the worksheet and the
 * child shares their work when the tutor asks. The room link is the invite, and
 * each person has their own video sender, so two shares never collide.
 */
export function canShareScreen({ supported = true } = {}) {
  return Boolean(supported);
}

/**
 * Who is presenting right now: me when I share, otherwise the first peer who
 * does. The presenter owns the big tile, so the lookup has to be stable.
 */
export function presenterOf(me = {}, peers = []) {
  if (me?.screen) return String(me.id || '');
  for (const peer of Array.isArray(peers) ? peers : []) {
    if (peer?.screen) return String(peer?.id || '');
  }
  return '';
}

/**
 * A shared screen has to play even when the sharer's camera is off, which is the
 * normal way to present: the picture is not the camera.
 */
export function showsVideo({ cam = false, screen = false, hasVideoTrack = false } = {}) {
  return Boolean(hasVideoTrack) && (Boolean(cam) || Boolean(screen));
}

export function describeRoomPhase(phase) {
  switch (phase) {
    case 'ended': return 'Lesson ended';
    case 'open': return 'Room open';
    case 'scheduled': return 'Starts soon';
    default: return 'Lesson room';
  }
}
