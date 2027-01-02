/**
 * The rules behind the lesson room toolbar.
 *
 * The embedded Zoom Meeting SDK draws the meeting but not this toolbar, so the
 * room builds its own. Every button owes the room an action, and each one is
 * described here as data: the toolbar, the More sheet, the host panel, the
 * realtime messages and the permission gates all read from this file. It stays
 * free of the DOM and the network so a Node test can hold it.
 *
 * Where Zoom keeps a feature in the account rather than in the embedded room
 * (breakout rooms, waiting room, captions, apps), the button still appears and a
 * tap explains what is missing. A control is never shown without an answer.
 */

export const MAX_CHAT_LENGTH = 500;
export const MAX_NAME_LENGTH = 40;
export const MAX_MESSAGES = 150;
export const MAX_HANDS = 6;
export const REACTION_LIFETIME_MS = 3400;

/** The six reactions Zoom offers, in the order the room shows them. */
export const REACTIONS = Object.freeze([
  { id: 'clap', emoji: '👏', label: 'Clap' },
  { id: 'thumbs-up', emoji: '👍', label: 'Well done' },
  { id: 'heart', emoji: '❤️', label: 'Love it' },
  { id: 'celebrate', emoji: '🎉', label: 'Celebrate' },
  { id: 'wow', emoji: '😮', label: 'Wow' },
  { id: 'laugh', emoji: '😂', label: 'That is funny' },
]);

/** The three that sit beside Raise hand, as in the reference room. */
export const QUICK_REACTIONS = Object.freeze(REACTIONS.slice(0, 3));

const REACTION_IDS = new Set(REACTIONS.map((reaction) => reaction.id));

export function reactionById(id) {
  return REACTIONS.find((reaction) => reaction.id === id) || null;
}

/** Which of the three seats a person holds in the room. */
export function roomRole({ isHost = false, observer = false } = {}) {
  if (observer) return 'observer';
  return isHost ? 'host' : 'learner';
}

const EVERYONE = ['host', 'learner', 'observer'];

/**
 * The bottom toolbar, read left to right as in the reference room.
 * `kind` names what a press does, so the room never guesses:
 *
 *   audio | video | share | record  — a live meeting control
 *   participants | chat | react | hostTools | info | settings — an Idilewa panel
 *   explain                        — Zoom keeps this setting in the account
 *   more                           — the More sheet
 *   leave                          — the way out
 */
export const DOCK_CONTROLS = Object.freeze([
  { id: 'audio', label: 'Audio', mobile: 'Mute', kind: 'audio', roles: ['host', 'learner'] },
  { id: 'video', label: 'Video', mobile: 'Stop video', kind: 'video', roles: ['host', 'learner'] },
  { id: 'breakout', label: 'Breakout rooms', kind: 'explain', roles: ['host'] },
  { id: 'participants', label: 'Participants', kind: 'participants', roles: ['host', 'observer'] },
  { id: 'chat', label: 'Chat', mobile: 'Chat', kind: 'chat', roles: EVERYONE },
  { id: 'react', label: 'React', kind: 'react', roles: ['host', 'observer'] },
  // A child only ever gets Share after the tutor has asked for it, so the slot is
  // gated rather than removed: the request turns the same button on.
  { id: 'share', label: 'Share', kind: 'share', roles: ['host', 'learner'], gate: 'shareRequest' },
  { id: 'hostTools', label: 'Host tools', kind: 'hostTools', roles: ['host'] },
  { id: 'record', label: 'Record', kind: 'record', roles: ['host'] },
  { id: 'more', label: 'More', mobile: 'More', kind: 'more', roles: EVERYONE },
  { id: 'end', label: 'End', mobile: 'Leave', kind: 'leave', roles: EVERYONE, danger: true },
]);

export function dockControl(id) {
  return DOCK_CONTROLS.find((control) => control.id === id) || null;
}

/**
 * `shareRequested` is the tutor's request. A learner's Share slot exists only
 * while that request is open, so there is no path to a child share the tutor did
 * not ask for.
 */
export function dockControls({ isHost = false, observer = false, shareRequested = false } = {}) {
  const role = roomRole({ isHost, observer });
  return DOCK_CONTROLS.filter((control) => {
    if (!control.roles.includes(role)) return false;
    if (control.gate === 'shareRequest' && role === 'learner') return shareRequested === true;
    return true;
  });
}

/** The phone bar: the five controls a thumb can reach, as in the reference room. */
export function mobileControls({ isHost = false, observer = false, shareRequested = false } = {}) {
  return dockControls({ isHost, observer, shareRequested }).filter((control) => control.mobile);
}

/**
 * The visible label and the spoken one. Zoom names the state on the phone
 * ("Mute", "Stop video") and the subject on a desktop toolbar ("Audio", "Video"),
 * and both are kept so neither surface has to invent a second word list.
 */
export function dockControlLabel(control, state = {}, { compact = false } = {}) {
  if (!control) return { text: '', action: '' };
  const muted = state.muted === true;
  const videoOn = state.videoOn !== false;
  const sharing = state.sharing === true;
  const recording = state.recording === true;
  switch (control.kind) {
    case 'audio':
      return { text: compact ? (muted ? 'Unmute' : 'Mute') : control.label, action: muted ? 'Unmute my microphone' : 'Mute my microphone' };
    case 'video':
      return { text: compact ? (videoOn ? 'Stop video' : 'Start video') : control.label, action: videoOn ? 'Stop my camera' : 'Start my camera' };
    case 'share':
      return { text: sharing ? 'Stop share' : control.label, action: sharing ? 'Stop sharing my screen' : 'Share my screen' };
    case 'record':
      return { text: recording ? 'Stop recording' : control.label, action: recording ? 'Stop the lesson recording' : 'Start the lesson recording' };
    case 'end':
      return { text: compact ? 'Leave' : control.label, action: 'Leave the lesson' };
    default:
      return { text: compact ? control.mobile || control.label : control.label, action: control.label };
  }
}

/**
 * The More sheet. The reference room shows every one of these; each carries the
 * action behind it, so the sheet is a working list rather than decoration.
 */
export const MORE_ITEMS = Object.freeze([
  { id: 'raiseHand', label: 'Raise hand', kind: 'hand', roles: ['host', 'learner'] },
  { id: 'participants', label: 'Participants', kind: 'participants', roles: ['host', 'observer'] },
  { id: 'share', label: 'Start share', kind: 'share', roles: ['host'] },
  { id: 'requestShare', label: 'Request child to share screen', kind: 'requestShare', roles: ['host'] },
  { id: 'record', label: 'Record', kind: 'record', roles: ['host'] },
  { id: 'captions', label: 'Show captions', kind: 'captions', roles: ['host', 'observer'] },
  { id: 'notes', label: 'My notes', kind: 'explain', roles: ['host'] },
  { id: 'whiteboard', label: 'Whiteboards', kind: 'explain', roles: ['host'] },
  { id: 'polls', label: 'Polls and quizzes', kind: 'explain', roles: ['host'] },
  { id: 'docs', label: 'Docs', kind: 'explain', roles: ['host'] },
  { id: 'apps', label: 'Apps', kind: 'explain', roles: ['host'] },
  { id: 'livestream', label: 'Livestream', kind: 'explain', roles: ['host'] },
  { id: 'audioOut', label: 'Disconnect audio', kind: 'explain', roles: ['host'] },
  { id: 'customise', label: 'Pin or remove toolbar buttons', kind: 'customise', roles: ['host'] },
  { id: 'reset', label: 'Reset the toolbar', kind: 'reset', roles: ['host'] },
  // A child on a phone, or a browser the meeting cannot run in, sits in the
  // built-in room instead. The tutor needs one tap to meet them there.
  { id: 'browserRoom', label: 'Open the browser room', kind: 'browserRoom', roles: ['host'] },
  { id: 'info', label: 'Meeting info', kind: 'info', roles: EVERYONE },
  { id: 'settings', label: 'Settings', kind: 'settings', roles: ['host'] },
]);

export function moreItems({ isHost = false, observer = false } = {}) {
  const role = roomRole({ isHost, observer });
  return MORE_ITEMS.filter((item) => item.roles.includes(role));
}

/**
 * The tutor's top bar. `zoomPro` is the deployment's own reading of the Zoom
 * account (cloud recording is a paid capability), so the upgrade offer only
 * appears when the account cannot record and therefore genuinely lacks it.
 */
export const TOP_ACTIONS = Object.freeze([
  { id: 'aiNotes', label: 'AI Notes', kind: 'explain', roles: ['host'] },
  { id: 'info', label: 'Meeting info', kind: 'info', roles: EVERYONE },
  { id: 'upgrade', label: 'Upgrade to Zoom Pro', kind: 'explain', roles: ['host'], when: 'noZoomPro' },
]);

export function topActions({ isHost = false, observer = false, zoomPro = false } = {}) {
  const role = roomRole({ isHost, observer });
  return TOP_ACTIONS.filter((action) => {
    if (!action.roles.includes(role)) return false;
    if (action.when === 'noZoomPro') return zoomPro !== true;
    return true;
  });
}

/** The name a child carries in the room: their own name, then the platform. */
export function childRoomLabel(name) {
  const clean = cleanName(name);
  return clean ? `${clean} · Idilewa Technologies` : 'Learner · Idilewa Technologies';
}

/** The nine participant permissions the host owns, as in the reference panel. */
export const PERMISSION_KEYS = Object.freeze([
  'unmuteSelf', 'startVideo', 'chat', 'renameSelf', 'share', 'recording', 'myNotes', 'captions', 'apps',
]);

export const HOST_TOOL_SECTIONS = Object.freeze([
  {
    id: 'meeting',
    title: 'Meeting controls',
    rows: [
      { id: 'waitingRoom', label: 'Waiting room', kind: 'explain' },
      { id: 'lockMeeting', label: 'Lock meeting', kind: 'explain' },
      { id: 'advanced', label: 'Advanced', kind: 'explain' },
    ],
  },
  {
    id: 'permissions',
    title: 'Participant permissions',
    rows: [
      { id: 'unmuteSelf', label: 'Unmute self', kind: 'toggle' },
      { id: 'startVideo', label: 'Start video', kind: 'toggle' },
      { id: 'chat', label: 'Chat', kind: 'toggle' },
      { id: 'renameSelf', label: 'Rename self', kind: 'toggle' },
      { id: 'share', label: 'Share', kind: 'toggle' },
      { id: 'recording', label: 'Recording', kind: 'toggle' },
      { id: 'myNotes', label: 'My notes', kind: 'toggle' },
      { id: 'captions', label: 'Captions', kind: 'toggle' },
      { id: 'apps', label: 'Apps', kind: 'toggle' },
    ],
  },
]);

/**
 * A child may not record a lesson. Every other permission starts open, because a
 * lesson where the learner cannot speak, be seen or write is not a lesson.
 */
export const DEFAULT_PERMISSIONS = Object.freeze({
  unmuteSelf: true,
  startVideo: true,
  chat: true,
  renameSelf: true,
  share: true,
  recording: false,
  myNotes: true,
  captions: true,
  apps: true,
});

export function normalisePermissions(raw) {
  const next = { ...DEFAULT_PERMISSIONS };
  if (!raw || typeof raw !== 'object') return next;
  for (const key of PERMISSION_KEYS) {
    if (typeof raw[key] === 'boolean') next[key] = raw[key];
  }
  return next;
}

export function setPermission(permissions, id, value) {
  if (!PERMISSION_KEYS.includes(id)) return normalisePermissions(permissions);
  return { ...normalisePermissions(permissions), [id]: Boolean(value) };
}

export function turnAllOff(permissions) {
  const next = normalisePermissions(permissions);
  for (const key of PERMISSION_KEYS) next[key] = false;
  return next;
}

export function permissionsAllOff(permissions) {
  return PERMISSION_KEYS.every((key) => normalisePermissions(permissions)[key] === false);
}

/** Which participant permission stands behind which control. */
const CONTROL_PERMISSION = Object.freeze({
  audio: 'unmuteSelf',
  video: 'startVideo',
  chat: 'chat',
  share: 'share',
  record: 'recording',
  raiseHand: 'unmuteSelf',
  captions: 'captions',
  apps: 'apps',
  notes: 'myNotes',
  rename: 'renameSelf',
});

/**
 * The host is never slowed down by their own rules, and an observer was given a
 * fixed seat at the door. Everyone else obeys the panel.
 */
export function controlAllowed({ id, role = 'learner', permissions = DEFAULT_PERMISSIONS } = {}) {
  if (role !== 'learner') return true;
  // A lesson is recorded by the tutor or not at all, whatever a permission says.
  if (id === 'record') return false;
  const key = CONTROL_PERMISSION[id];
  if (!key) return true;
  return normalisePermissions(permissions)[key] !== false;
}

export function hostTools({ permissions = DEFAULT_PERMISSIONS } = {}) {
  const current = normalisePermissions(permissions);
  return HOST_TOOL_SECTIONS.map((section) => ({
    ...section,
    rows: section.rows.map((row) => (
      row.kind === 'toggle' ? { ...row, value: current[row.id] === true } : { ...row }
    )),
  }));
}

/**
 * Every sentence a tap can show. They are written for a family, not an engineer:
 * what the room cannot do, and the nearest thing that works instead.
 */
const NOTICES = Object.freeze({
  breakout: 'A lesson is one tutor and one learner, so there are no breakout rooms to open. Breakout rooms are set in the Zoom account, not in this room.',
  captions: 'Live captions come from Zoom live transcription, which this room does not run. Your tutor can type the key words in the chat.',
  notes: 'Lesson notes belong to the lesson on your dashboard, so they are waiting for you after the lesson.',
  whiteboard: 'This room has no whiteboard. Press Share to show your work on the screen instead.',
  polls: 'Polls and quizzes belong to the lesson activity, not to the room. Your tutor sets them on the lesson page.',
  docs: 'This room shares a document by screen share. Press Share to show it.',
  apps: 'Zoom apps are not part of the Idilewa lesson room.',
  livestream: 'Livestreaming is not part of the Idilewa lesson room.',
  audioOut: 'Zoom keeps your computer audio connected while you are in this room. Use Mute to stay in the lesson without being heard.',
  waitingRoom: 'This room opens straight into the meeting. Turn the waiting room on in your Zoom account if you want one.',
  lockMeeting: 'The room holds one tutor and one learner, so there is nobody to lock out. Lock the meeting in your Zoom account if you need it.',
  advanced: 'Advanced meeting settings live in your Zoom account. This room only carries the lesson.',
  record: 'Only the tutor can record this lesson.',
  recordUnavailable: 'Cloud recording is switched off on the Zoom account, so this lesson is not being recorded.',
  share: 'This browser cannot share a screen. Open the lesson in Chrome or Edge on a computer.',
  audio: 'This browser did not allow the microphone. Allow it in the address bar, then reload the room.',
  video: 'This browser did not allow the camera. Allow it in the address bar, then reload the room.',
  permission: 'Your tutor turned this off for this lesson.',
  fullscreen: 'This browser does not offer full screen here.',
  chatOffline: 'The chat could not connect. Your words stay on this device.',
  native: 'This room could not reach that Zoom control. Reload the lesson room and try again.',
  aiNotes: 'AI Notes writes the lesson summary on the lesson page, beside the recording. The room itself does not take notes.',
  upgrade: 'This lesson room runs on the Idilewa account, so there is nothing for you to upgrade here.',
  customise: 'The toolbar is laid out for a lesson: the same buttons in the same place every time, so nothing moves under a thumb. Pinning is done from the tutor console.',
  reset: 'The toolbar is already the standard lesson layout, so there is nothing to reset.',
  captions: 'Live captions come from Zoom live transcription, which this room does not run. Your tutor can type the key words in the chat.',
  shareBlocked: 'The tutor\u2019s Zoom settings do not allow sharing from this room yet. Ask them to turn on "Allow participants to share" and try again.',
  requestShare: 'Ask the child to share their screen. They see a card and nothing starts until they allow it.',
  shareStopped: 'Screen sharing stopped.',
  removed: 'Your tutor ended your part of this lesson. Your work is saved on your dashboard.',
});

export function noticeFor(id) {
  return NOTICES[id] || 'This control is not part of the Idilewa lesson room.';
}

/* ------------------------------------------------------------------ */
/* The realtime room channel                                           */
/* ------------------------------------------------------------------ */

export const ROOM_EVENT_KINDS = Object.freeze([
  'chat',
  'reaction',
  'hand',
  'permissions',
  'mute-all',
  'lower-hands',
  // The screen-share conversation between the tutor and the child.
  'share-request',
  'share-response',
  'share-stop',
  // One child, one command: the tutor's hand on that learner's own controls.
  'mute-child',
  'video-child',
  'remove-child',
  'end-all',
]);

/**
 * The events only the tutor may start. A child that sends one is ignored by the
 * room, and `POST /api/zoom/control` refuses the call outright, because the
 * stream the room trusts is the one the server wrote.
 */
export const HOST_CONTROL_KINDS = Object.freeze([
  'permissions',
  'mute-all',
  'lower-hands',
  'share-request',
  'share-stop',
  'mute-child',
  'video-child',
  'remove-child',
  'end-all',
]);

const HOST_KIND_SET = new Set(HOST_CONTROL_KINDS);

export function isHostControlKind(kind) {
  return HOST_KIND_SET.has(String(kind || ''));
}

const KIND_SET = new Set(ROOM_EVENT_KINDS);

export function cleanName(value) {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return text.slice(0, MAX_NAME_LENGTH);
}

export function cleanChat(value) {
  const text = typeof value === 'string' ? value.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : '';
  return text.slice(0, MAX_CHAT_LENGTH);
}

export function foldName(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * One envelope for everything the room broadcasts. `parseRoomEvent` runs the
 * same normaliser on arrival, so a hand-written payload cannot grow a field or
 * smuggle a script into a name.
 */
function normaliseEvent(kind, payload = {}) {
  if (!KIND_SET.has(kind)) return null;
  const from = cleanName(payload.from);
  const at = Number.isFinite(payload.at) ? Number(payload.at) : Date.now();
  if (kind === 'chat') {
    const text = cleanChat(payload.text);
    if (!text) return null;
    return { kind, from, text, at, id: String(payload.id ?? '').slice(0, 40) };
  }
  if (kind === 'reaction') {
    const reaction = REACTION_IDS.has(payload.reaction) ? payload.reaction : '';
    if (!reaction) return null;
    return { kind, from, reaction, at };
  }
  if (kind === 'hand') {
    return { kind, from, raised: payload.raised === true, at };
  }
  if (kind === 'permissions') {
    return { kind, from, permissions: normalisePermissions(payload.permissions), at };
  }
  if (kind === 'lower-hands') return { kind, from, at };
  if (kind === 'share-request') return { kind, from, target: cleanName(payload.target), at };
  if (kind === 'share-response') {
    return { kind, from, allowed: payload.allowed === true, sharing: payload.sharing === true, at };
  }
  if (kind === 'mute-child') return { kind, from, muted: payload.muted !== false, at };
  if (kind === 'video-child') return { kind, from, videoOn: payload.videoOn !== false, at };
  if (kind === 'share-stop' || kind === 'remove-child' || kind === 'end-all') return { kind, from, at };
  return { kind, from, muted: payload.muted !== false, at };
}

export function roomEvent(kind, payload = {}) {
  return normaliseEvent(kind, payload);
}

/** A message the room did not write is not a message the room shows. */
export function parseRoomEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = typeof raw.kind === 'string' ? raw.kind : '';
  if (!KIND_SET.has(kind)) return null;
  return normaliseEvent(kind, raw);
}

export function chatLine(payload, { selfName = '', at = Date.now() } = {}) {
  const event = normaliseEvent('chat', payload);
  if (!event) return null;
  return { ...event, at: event.at || at, mine: foldName(event.from) === foldName(selfName) };
}

export function appendMessage(messages = [], message) {
  if (!message) return messages;
  const next = messages.concat([message]);
  return next.length > MAX_MESSAGES ? next.slice(next.length - MAX_MESSAGES) : next;
}

export function unreadLabel(count) {
  const value = Number(count);
  if (!Number.isFinite(value) || value <= 0) return '';
  return value > 9 ? '9+' : String(Math.floor(value));
}

/* ------------------------------------------------------------------ */
/* The participants panel                                              */
/* ------------------------------------------------------------------ */

function handSet(hands) {
  if (hands instanceof Map) return new Set([...hands.entries()].filter(([, on]) => on).map(([id]) => id));
  if (hands && typeof hands === 'object') return new Set(Object.keys(hands).filter((key) => hands[key]));
  return new Set();
}

/**
 * The room knows who is present from its own channel, so the panel does not
 * depend on Zoom handing back an attendee list. Raised hands float to the top,
 * then the tutor, then everyone else in the order they arrived.
 */
export function participantRows({ roster = [], selfId = '', hands = new Map(), roleById = null } = {}) {
  const raised = handSet(hands);
  const seen = new Set();
  const rows = [];
  (Array.isArray(roster) ? roster : []).forEach((entry, index) => {
    const id = String(entry?.id ?? '');
    const name = cleanName(entry?.name);
    if (!id || !name || seen.has(id)) return;
    seen.add(id);
    const role = roleById && typeof roleById === 'function' ? roleById(id) : entry?.role;
    rows.push({
      id,
      name,
      role: role === 'host' || role === 'observer' ? role : 'learner',
      self: Boolean(selfId) && id === selfId,
      hand: raised.has(foldName(name)) || raised.has(id),
      order: index,
    });
  });
  return rows.sort((a, b) => {
    if (a.hand !== b.hand) return a.hand ? -1 : 1;
    if ((a.role === 'host') !== (b.role === 'host')) return a.role === 'host' ? -1 : 1;
    return a.order - b.order;
  });
}

export function handCount(hands) {
  return Math.min(handSet(hands).size, MAX_HANDS);
}

export function roleLabel(role) {
  if (role === 'host') return 'Tutor';
  if (role === 'observer') return 'Safeguarding';
  return 'Learner';
}

export function initialsFor(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/[^\p{L}\p{N}]+/gu, ''))
    .filter(Boolean)
    .slice(0, 2);
  return parts.length ? parts.map((part) => part[0].toUpperCase()).join('') : '·';
}

export function clockLabel(at) {
  const date = new Date(Number(at) || Date.now());
  try {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

/** One panel at a time; pressing the same button again puts it away. */
export function nextPanel(current, id) {
  const value = String(id || '');
  if (!value) return '';
  return current === value ? '' : value;
}
