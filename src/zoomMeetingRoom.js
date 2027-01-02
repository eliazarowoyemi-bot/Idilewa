import '../styles/zoomRoom.css';
import '../styles/zoomControlDock.css';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import {
  joinErrorMessage,
  joinRoleLabel,
  leavingUrl,
  readRoomQuery,
  roomBadges,
  roomCapabilities,
  nativeControlSelectors,
  pressableControl,
  sessionEndpoint,
  zoomAssetUrls,
  zoomInitOptions,
  zoomJoinOptions,
} from './zoomRoom.js';
import {
  canShareScreen,
  shareCoverCopy,
  stopDisplayStream,
  watchDisplayCapture,
} from './zoomScreenShare.js';
import {
  DEFAULT_PERMISSIONS,
  REACTION_LIFETIME_MS,
  appendMessage,
  chatLine,
  childRoomLabel,
  cleanChat,
  cleanName,
  controlAllowed,
  dockControl,
  foldName,
  isHostControlKind,
  nextPanel,
  noticeFor,
  participantRows,
  reactionById,
  roomRole,
  setPermission,
  turnAllOff,
} from './zoomControlDock.js';
import {
  EMPTY_SHARE_REQUEST,
  SHARE_REQUEST_STATUS,
  childIsSharing,
  shareRequestCopy,
  shareRequestReducer,
} from './zoomShareRequest.js';
import { sendHostControl } from './zoomControlClient.js';
import { dockMarkup, escapeHtml } from './zoomDockUi.js';
import { openRoomChannel } from './zoomRoomChannel.js';

const ROOT_ID = 'lesson-room-root';
const BRAND_ID = 'id-zoom-brand';
const DOCK_ID = 'id-zoom-dock';
const SDK_SCRIPT_ID = 'id-zoom-sdk-script';
const SDK_STYLE_ID = 'id-zoom-sdk-style';
const TOAST_MS = 4600;
const SHARE_COVER_ID = 'id-zoom-share-cover';
const SHARE_SHEET_MS = 20000;

const state = {
  room: null,
  session: null,
  observer: false,
  isHost: false,
  phase: 'loading',
  error: '',
  joining: false,
};

/**
 * Everything the toolbar shows. The room re-renders the dock from this object,
 * so a state change never leaves a stale button behind.
 */
const dock = {
  role: 'learner',
  mounted: false,
  muted: false,
  videoOn: true,
  sharing: false,
  recording: false,
  panel: '',
  handRaised: false,
  permissions: { ...DEFAULT_PERMISSIONS },
  messages: [],
  unread: 0,
  roster: [],
  hands: new Map(),
  selfId: '',
  selfName: '',
  channelStatus: 'connecting',
  devices: { microphones: [], cameras: [], speakers: [] },
  toast: '',
  floaters: [],
  // The tutor asks, the child answers, and both sides read the same record.
  shareRequest: { ...EMPTY_SHARE_REQUEST },
  childName: '',
  tutorName: '',
  zoomPro: false,
};

let channel = null;
let toastTimer = 0;

/**
 * The screen this page is capturing, plus the watch that reports it.
 *
 * `phase` is the whole state of a share: `arming` from the press until the
 * capture is seen, `active` while it runs, `dismissed` when the tutor asked to
 * see the room anyway. The cover is armed by the press, not by an event,
 * because the SDK captures from its own frame and never tells this page.
 */
const share = { stream: null, release: null, sheetTimer: 0, phase: '', guardTimer: 0, watch: 0 };
const SHARE_GUARD_MS = 30000;
const SHARE_WATCH_MS = 500;

function root() {
  return document.getElementById(ROOT_ID);
}

function dockNode() {
  return document.getElementById(DOCK_ID);
}

async function accessToken() {
  if (!isSupabaseConfigured || !supabase) return '';
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || '';
  } catch {
    return '';
  }
}

function topic() {
  return state.session?.room?.topic || state.room?.topic || 'Your lesson';
}

function renderCard({ title, body, actions = '', tone = '' }) {
  const node = root();
  if (!node) return;
  node.innerHTML = `
    <section class="zoom-card ${tone ? `zoom-card--${tone}` : ''}" aria-live="polite">
      <p class="zoom-card__eyebrow">Ìdíléwa live lesson</p>
      <h1>${escapeHtml(title)}</h1>
      <p class="zoom-card__body">${body}</p>
      ${actions}
      <p class="zoom-card__note">Your camera and microphone only work while this page is open. The lesson stays inside idilewa.com.</p>
    </section>
  `;
}

function renderLoading() {
  renderCard({
    title: 'Opening your lesson room…',
    body: `<span class="zoom-card__muted">One moment while we check your place in this lesson.</span>`,
  });
}

function renderError(message, { retry = true, signIn = false } = {}) {
  state.phase = 'error';
  state.error = message;
  const actions = `
    <div class="zoom-card__actions">
      ${signIn ? '<a class="zoom-btn zoom-btn--primary" href="/learner-login.html">Sign in as a learner</a>' : ''}
      ${retry ? `<button type="button" class="zoom-btn ${signIn ? 'zoom-btn--ghost' : 'zoom-btn--primary'}" data-zoom-action="retry">Try again</button>` : ''}
      <a class="zoom-btn zoom-btn--ghost" href="/journey">Back to Idilewa</a>
    </div>
  `;
  renderCard({ title: 'The lesson room did not open', body: escapeHtml(message), actions, tone: 'error' });
}

function renderLeft() {
  state.phase = 'left';
  renderCard({
    title: 'You left the lesson',
    body: 'The room is still open. Open it again if the lesson is not finished, or go back to your dashboard.',
    actions: `
      <div class="zoom-card__actions">
        <button type="button" class="zoom-btn zoom-btn--primary" data-zoom-action="rejoin">Open the room again</button>
        <a class="zoom-btn zoom-btn--ghost" href="/learner-portal.html">Go to my dashboard</a>
      </div>
    `,
  });
}

function renderPrejoin() {
  state.phase = 'prejoin';
  const isHost = state.session?.room?.isHost === true;
  const capabilities = roomCapabilities({ isHost, observer: false });
  const rows = [
    capabilities.camera ? 'Your camera and microphone start when you join' : '',
    capabilities.screenShare ? 'You can share your screen to work through an activity' : '',
    'The lesson bar carries chat, reactions and a raised hand',
    state.session?.autoRecord ? 'This lesson records automatically for safeguarding' : '',
  ].filter(Boolean);
  renderCard({
    title: topic(),
    body: `
      <span class="zoom-card__muted">${escapeHtml(joinRoleLabel({ isHost }))}.</span>
      <ul class="zoom-card__list">${rows.map((row) => `<li>${escapeHtml(row)}</li>`).join('')}</ul>
    `,
    actions: `
      <div class="zoom-card__actions">
        <button type="button" class="zoom-btn zoom-btn--primary" data-zoom-action="join">Join lesson</button>
        <a class="zoom-btn zoom-btn--ghost" href="/journey">Not now</a>
      </div>
    `,
  });
}

function renderBrand() {
  if (document.getElementById(BRAND_ID)) return;
  const node = document.createElement('div');
  node.id = BRAND_ID;
  node.setAttribute('aria-hidden', 'true');
  const badges = roomBadges({ session: state.session, observer: state.observer })
    .map((badge) => `<span class="id-zoom-brand__badge" data-badge="${escapeHtml(badge.id)}">${escapeHtml(badge.label)}</span>`)
    .join('');
  node.innerHTML = `
    <span class="id-zoom-brand__mark">Ì</span>
    <span class="id-zoom-brand__text">
      <strong>Ìdíléwa</strong>
      <small>${escapeHtml(topic())}</small>
    </span>
    ${badges}
  `;
  document.body.append(node);
}

function loadStylesheet(href) {
  if (document.getElementById(SDK_STYLE_ID)) return Promise.resolve();
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.id = SDK_STYLE_ID;
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => resolve();
    document.head.append(link);
  });
}

function loadScript(src) {
  if (document.getElementById(SDK_SCRIPT_ID)) {
    return window.ZoomMtg ? Promise.resolve(window.ZoomMtg) : Promise.reject(new Error('The meeting player did not load.'));
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.id = SDK_SCRIPT_ID;
    script.src = src;
    script.async = true;
    script.onload = () => (window.ZoomMtg ? resolve(window.ZoomMtg) : reject(new Error('The meeting player did not load.')));
    script.onerror = () => reject(new Error('The meeting player could not be downloaded.'));
    document.head.append(script);
  });
}

/** Loads the pinned Zoom Meeting SDK and points it at its codec payload. */
async function ensureSdk(session) {
  const assets = zoomAssetUrls(session?.sdkVersion);
  await loadStylesheet(assets.stylesheet);
  const ZoomMtg = await loadScript(assets.script);
  try {
    ZoomMtg.setZoomJSLib(assets.lib, '/av');
    ZoomMtg.preLoadWasm?.();
    ZoomMtg.prepareWebSDK?.();
  } catch (error) {
    // A failed warm-up is not a failed join: the SDK fetches what it needs.
    console.warn('[lesson-room] The Zoom SDK warm-up reported a problem.', error);
  }
  return ZoomMtg;
}

async function requestSession(roomId, watch) {
  const token = await accessToken();
  const response = await fetch(sessionEndpoint(roomId, watch), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const payload = await response.json().catch(() => null);
  if (response.ok && payload?.session) return payload.session;
  const error = new Error(payload?.error || 'The lesson room could not be opened.');
  error.status = response.status;
  throw error;
}

function showMeetingShell() {
  document.body.dataset.zoomRoom = 'live';
  if (state.observer) document.body.dataset.zoomObserver = 'true';
  state.phase = 'live';
  renderBrand();
}

/* ------------------------------------------------------------------ */
/* The toolbar                                                         */
/* ------------------------------------------------------------------ */

function showToast(message) {
  const text = String(message || '').trim();
  if (!text) return;
  window.clearTimeout(toastTimer);
  dock.toast = text;
  renderDock();
  toastTimer = window.setTimeout(() => {
    dock.toast = '';
    renderDock();
  }, TOAST_MS);
}

function viewState() {
  return {
    role: dock.role,
    muted: dock.muted,
    videoOn: dock.videoOn,
    sharing: dock.sharing,
    recording: dock.recording,
    panel: dock.panel,
    permissions: dock.permissions,
    messages: dock.messages,
    unread: dock.unread,
    hands: dock.hands,
    handRaised: dock.handRaised,
    rosterRows: participantRows({ roster: dock.roster, selfId: dock.selfId, hands: dock.hands }),
    participantCount: Math.max(dock.roster.length, 1),
    channelStatus: dock.channelStatus,
    devices: dock.devices,
    selfName: dock.selfName,
    shareRequest: dock.shareRequest,
    childName: dock.childName,
    tutorName: dock.tutorName,
    zoomPro: dock.zoomPro,
    recording: dock.recording || state.session?.autoRecord === true,
    session: state.session,
    topic: topic(),
    toast: dock.toast,
    floaters: dock.floaters,
  };
}

/** A re-render must not steal the caret from a message being written. */
function renderDock() {
  const node = dockNode();
  if (!node) return;
  const active = document.activeElement;
  const focusId = active && node.contains(active) ? active.id : '';
  const caret = typeof active?.selectionStart === 'number' ? active.selectionStart : null;
  node.innerHTML = dockMarkup(viewState());
  if (focusId) {
    const again = document.getElementById(focusId);
    if (again) {
      again.focus({ preventScroll: true });
      if (caret !== null && typeof again.setSelectionRange === 'function') {
        try { again.setSelectionRange(caret, caret); } catch { /* not a text field */ }
      }
    }
  }
  const chat = document.getElementById('zrdChat');
  if (chat) chat.scrollTop = chat.scrollHeight;
  // A share request is a question the room is waiting on, so the answer is where
  // the keyboard already is.
  const allow = node.querySelector('[data-dock-action="allow-share"]');
  if (allow instanceof HTMLElement && document.activeElement !== allow && !focusId) {
    allow.focus({ preventScroll: true });
  }
}

function mountDock() {
  if (dock.mounted) return;
  dock.mounted = true;
  dock.role = roomRole({ isHost: state.isHost, observer: state.observer });
  const roomUser = cleanName(state.session?.userName);
  // A child is introduced to the room as the platform's learner, not as a bare
  // first name: "Adé · Idilewa Technologies", as the lesson copy promises.
  dock.selfName = dock.role === 'learner' ? childRoomLabel(roomUser) : (roomUser || 'Guest');
  dock.tutorName = dock.role === 'host' ? dock.selfName : 'Your tutor';
  dock.childName = cleanName(state.session?.room?.learnerName) || 'Your learner';
  // Cloud recording is the paid Zoom capability this room can see, so it is the
  // honest signal for whether an upgrade offer is worth showing at all.
  dock.zoomPro = state.session?.autoRecord === true;
  dock.muted = state.observer;
  dock.videoOn = !state.observer;
  dock.recording = Boolean(state.session?.autoRecord);
  const node = document.createElement('div');
  node.id = DOCK_ID;
  node.className = 'zrd';
  document.body.append(node);
  renderDock();
  mountShareCover();
  watchShare();
  // Only now is the room's own toolbar on screen, so Zoom's footer can step back.
  document.body.dataset.zoomDock = 'on';
  bindDockEvents();
  void connectRoomChannel();
  void loadDevices();
}

/** The channel that carries a raised hand, a reaction, a chat line and permissions. */
async function connectRoomChannel() {
  const roomId = state.session?.room?.id || state.room?.id || '';
  const role = dock.role === 'observer' ? 'observer' : dock.role === 'host' ? 'host' : 'learner';
  channel = openRoomChannel({
    roomId,
    name: dock.selfName,
    role,
    onEvent: handleRoomEvent,
    onRoster: (roster) => {
      dock.roster = roster;
      renderDock();
    },
    onStatus: (status) => {
      dock.channelStatus = status;
      renderDock();
    },
  });
  dock.selfId = channel.id;
  const connected = await channel.ready;
  if (!connected) {
    dock.channelStatus = 'offline';
    renderDock();
    return;
  }
  channel.track({ hand: dock.handRaised, role });
}

/**
 * The tutor is the only person whose word changes what a child may do. A peer
 * could type a tutor's name into their own broadcast, which is exactly why the
 * host's commands travel through `POST /api/zoom/control` and arrive from the
 * server instead. This name check is the second belt: an event whose author is
 * not the tutor in the room is dropped before it can move a button.
 */
function fromTutor(event) {
  const name = foldName(event?.from);
  if (!name) return false;
  if (dock.role === 'host') return true;
  const known = foldName(dock.tutorName);
  if (known && known !== foldName('Your tutor') && known === name) return true;
  const host = dock.roster.find((person) => person.role === 'host' && foldName(person.name) === name);
  if (!host) return false;
  dock.tutorName = host.name;
  return true;
}

function handleRoomEvent(event) {
  if (!event) return;
  if (event.kind === 'chat') {
    dock.messages = appendMessage(dock.messages, chatLine(event, { selfName: dock.selfName }));
    if (dock.panel !== 'chat') dock.unread += 1;
    renderDock();
    return;
  }
  if (event.kind === 'reaction') {
    const reaction = reactionById(event.reaction);
    if (reaction) floatReaction(reaction);
    return;
  }
  if (event.kind === 'hand') {
    setHandState(event.from, event.raised);
    if (event.raised) showToast(`${event.from || 'Someone'} raised a hand`);
    return;
  }
  if (event.kind === 'permissions') {
    if (!fromTutor(event)) return;
    dock.permissions = event.permissions;
    renderDock();
    return;
  }
  if (event.kind === 'mute-all') {
    if (!fromTutor(event)) return;
    setMuted(true);
    showToast('Your tutor muted everyone for a moment');
    return;
  }
  if (event.kind === 'lower-hands') {
    if (!fromTutor(event)) return;
    dock.hands.clear();
    dock.handRaised = false;
    renderDock();
    return;
  }
  if (event.kind === 'share-request') {
    if (dock.role !== 'learner' || !fromTutor(event)) return;
    const device = shareDeviceCheck();
    if (!device.allowed) {
      // A phone can watch a shared screen but cannot start one. The tutor is
      // told at once, and the child is never shown a button that cannot work.
      channel?.send('share-response', { allowed: false, reason: device.reason });
      showToast(device.message);
      return;
    }
    dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'request', tutorName: event.from });
    renderDock();
    return;
  }
  if (event.kind === 'share-stop') {
    if (dock.role !== 'learner' || !fromTutor(event)) return;
    if (dock.sharing) stopSharing();
    dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'stop' });
    renderDock();
    showToast('Your tutor stopped the screen share.');
    return;
  }
  if (event.kind === 'share-response') {
    if (dock.role !== 'host') return;
    const copy = shareRequestCopy({ childName: event.from }, { childName: dock.childName });
    if (event.sharing) {
      dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'allow', childName: event.from });
      showToast(copy.sharingNotice);
    } else if (event.allowed) {
      dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'stop' });
      showToast(copy.stoppedNotice);
    } else if (event.reason === 'device' || event.reason === 'mobile' || event.reason === 'unsupported') {
      dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'stop' });
      showToast(copy.deviceNotice);
    } else {
      dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'decline', childName: event.from });
      showToast(copy.declinedNotice);
    }
    renderDock();
    return;
  }
  if (event.kind === 'mute-child') {
    if (dock.role !== 'learner' || !fromTutor(event)) return;
    if (event.muted !== false) {
      setMuted(true);
      showToast('Your tutor muted your microphone.');
    }
    return;
  }
  if (event.kind === 'video-child') {
    if (dock.role !== 'learner' || !fromTutor(event)) return;
    if (event.videoOn === false && dock.videoOn) {
      pressNative('video');
      dock.videoOn = false;
      renderDock();
      showToast('Your tutor turned your camera off.');
    }
    return;
  }
  if (event.kind === 'remove-child') {
    if (dock.role !== 'learner' || !fromTutor(event)) return;
    renderEnded({ reason: 'removed' });
    return;
  }
  if (event.kind === 'end-all') {
    if (dock.role === 'host' || !fromTutor(event)) return;
    renderEnded({ reason: 'host' });
  }
}

/**
 * The peak-end screen. A lesson should finish on something warm rather than on
 * the meeting simply disappearing, so the last thing a family sees is the end
 * card with the class behind them.
 */
function renderEnded({ reason = 'left' } = {}) {
  state.phase = 'ended';
  dock.panel = '';
  dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'stop' });
  renderDock();
  channel?.close();
  channel = null;
  stopSharing();
  try { window.ZoomMtg?.leaveMeeting?.({ success: () => {} }); } catch { /* already gone */ }
  const node = root();
  if (!node) return;
  const title = reason === 'removed' ? 'Your part of this lesson is finished' : 'Class ended — great job!';
  const body = reason === 'removed'
    ? 'Your tutor finished the lesson. Everything you worked on today is saved on your dashboard.'
    : 'You stayed to the end and did the work. Everything from today is saved, and your next stage is waiting.';
  node.innerHTML = `
    <section class="zoom-end" aria-live="polite">
      <p class="zoom-end__spark" aria-hidden="true">✦</p>
      <p class="zoom-end__eyebrow">Ìdíléwa live lesson</p>
      <h1>${escapeHtml(title)}</h1>
      <p class="zoom-end__body">${escapeHtml(body)}</p>
      <p class="zoom-end__topic">${escapeHtml(topic())}</p>
      <div class="zoom-end__actions">
        <a class="zoom-btn zoom-btn--primary" href="${dock.role === 'host' ? '/educator-portal.html#/tutor-dashboard' : '/learner-portal.html'}">Go to my dashboard</a>
        <a class="zoom-btn zoom-btn--ghost" href="/journey">Back to Ìdíléwa</a>
      </div>
    </section>`;
  document.body.dataset.zoomRoom = 'ended';
  delete document.body.dataset.zoomDock;
  // The toolbar belongs to a live lesson; on the end card it would float over a
  // finished class.
  document.getElementById(DOCK_ID)?.remove();
  dock.mounted = false;
  share.phase = '';
  window.clearTimeout(share.guardTimer);
  stopDisplayStream(share.stream);
  share.stream = null;
  delete document.body.dataset.zoomSharing;
  delete document.body.dataset.zoomShare;
  const first = node.querySelector('.zoom-end__actions a');
  if (first instanceof HTMLElement) first.focus({ preventScroll: true });
}

/** A tutor's End closes the lesson for everyone; a child's Leave only leaves. */
function endForAll() {
  if (dock.role !== 'host') return;
  void sendControl('end-all', {});
  renderEnded({ reason: 'host' });
}

function setHandState(name, raised) {
  const key = foldName(name);
  if (!key) return;
  if (raised) dock.hands.set(key, true);
  else dock.hands.delete(key);
  renderDock();
}

function floatReaction(reaction) {
  const floater = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, emoji: reaction.emoji };
  dock.floaters = dock.floaters.concat([floater]).slice(-6);
  renderDock();
  window.setTimeout(() => {
    dock.floaters = dock.floaters.filter((item) => item.id !== floater.id);
    renderDock();
  }, REACTION_LIFETIME_MS);
}

function setMuted(muted) {
  dock.muted = Boolean(muted);
  try { window.ZoomMtg?.mute({ mute: dock.muted }); } catch { /* the toolbar still shows the state */ }
  renderDock();
}

/**
 * Zoom keeps video, share and record behind its own footer buttons. The dock
 * presses the same control, so there is exactly one implementation of each and
 * the selectors live beside the SDK build they target.
 */

/**
 * A new SDK build may rename its footer classes. If no selector answers, Zoom's
 * own bar comes back and the dock steps up out of its way: a person is never
 * left with a hidden control and a button that cannot reach it.
 */
function restoreZoomFooter() {
  if (document.body.dataset.zoomDockFallback === 'on') return;
  document.body.dataset.zoomDockFallback = 'on';
  showToast('Zoom\u2019s own control bar is showing for that button.');
}

function pressNative(kind) {
  const selectors = nativeControlSelectors(kind);
  // A real trigger first. An icon is only a fallback, because a click on it
  // bubbles to the button that owns it, and that is how video and record were
  // reached before the share control changed shape.
  for (const strict of [true, false]) {
    for (const selector of selectors) {
      for (const element of document.querySelectorAll(selector)) {
        if (!(element instanceof HTMLElement)) continue;
        if (strict && !pressableControl(element)) continue;
        try {
          element.click();
          return true;
        } catch {
          /* try the next selector */
        }
      }
    }
  }
  restoreZoomFooter();
  return false;
}

/* ------------------------------------------------------------------ */
/* Screen sharing                                                      */
/* ------------------------------------------------------------------ */

/**
 * Zoom's share control is a dropdown and its menu is painted inside the footer
 * the dock hides, so the footer returns until the tutor has picked a source.
 * Without it the menu opened invisibly and no share ever started.
 */
function openShareSheet() {
  const device = shareDeviceCheck();
  if (!device.allowed) {
    // A phone can watch a share but cannot start one, so the button says why
    // instead of opening a picker the browser will refuse.
    showToast(device.message);
    return;
  }
  // The guard starts before the picker opens, so the capture is caught the
  // moment it begins whichever surface is chosen: the whole screen, a desktop
  // or one window. Zoom's menu stays clickable because the cover waits for the
  // capture instead of covering the press.
  beginShareGuard();
  document.body.dataset.zoomShare = 'open';
  if (!pressNative('share')) {
    delete document.body.dataset.zoomShare;
    releaseShareGuard();
    // A child has no share button at all until the tutor's Zoom settings allow
    // participants to share, so say that rather than leaving a dead tap.
    showToast(noticeFor(dock.role === 'learner' ? 'shareBlocked' : 'native'));
    return;
  }
  showToast('Choose your whole screen, a desktop or a window in the browser window.');
  window.clearTimeout(share.sheetTimer);
  share.sheetTimer = window.setTimeout(closeShareSheet, SHARE_SHEET_MS);
}

function closeShareSheet() {
  window.clearTimeout(share.sheetTimer);
  delete document.body.dataset.zoomShare;
}

/** Can this device share a screen? A phone can watch one but not start one. */
function shareDeviceCheck() {
  return canShareScreen(navigator.mediaDevices, {
    maxTouchPoints: navigator.maxTouchPoints || 0,
    userAgent: navigator.userAgent || '',
  });
}

/**
 * A shared screen that holds the room shows the room inside itself, and that
 * copy shows it again. The stage is therefore covered from the press, before
 * the browser's picker opens, which is the browser's version of Zoom minimising
 * itself — and the only version that also covers a whole-screen capture.
 */
function setSharePhase(phase) {
  share.phase = phase;
  window.clearTimeout(share.guardTimer);
  // Arming raises no cover: Zoom's own share menu lives in this page, and a
  // cover over it would leave the tutor unable to choose a source. The cover is
  // raised the instant the capture starts, which is before the browser picker
  // hands back a stream, so a capture still begins covered.
  if (phase === 'active' || phase === 'dismissed') {
    document.body.dataset.zoomSharing = phase;
  } else {
    delete document.body.dataset.zoomSharing;
  }
  dock.sharing = Boolean(phase);
  renderShareCover(phase);
  renderDock();
  if (!phase) return;
  // The cover is the only thing on screen, so it takes the reading order; the
  // dock below it stays reachable and nothing is trapped.
  const card = document.querySelector(`#${SHARE_COVER_ID} .zrs__card`);
  if (card instanceof HTMLElement) card.focus({ preventScroll: true });
}

/**
 * The press starts the watch. The cover waits for the capture, so the tutor can
 * still use Zoom's own menu, and a picker they close leaves the room uncovered.
 * Nothing is guessed: half a minute later the room is asked whether a share is
 * really running before anything is covered.
 */
function beginShareGuard() {
  setSharePhase('arming');
  startShareWatch();
  window.clearTimeout(share.guardTimer);
  share.guardTimer = window.setTimeout(() => {
    if (share.phase !== 'arming') return;
    // Nothing was captured in half a minute: the tutor closed the picker, or a
    // share started that this page cannot see. A cover is only right when a
    // share is really running, so ask the room before deciding.
    if (sdkIsSharing()) markShareActive();
    else releaseShareGuard();
  }, SHARE_GUARD_MS);
}

/**
 * Zoom paints its own stop control only while it shares, which makes it the one
 * signal that survives a capture this page never saw: the SDK can cache
 * `getDisplayMedia` before the room wraps it. Polling is one selector match
 * twice a second, and it stops with the share.
 */
function startShareWatch() {
  stopShareWatch();
  share.watch = window.setInterval(() => {
    if (share.phase !== 'arming') return;
    if (sdkIsSharing()) markShareActive();
  }, SHARE_WATCH_MS);
}

function stopShareWatch() {
  window.clearInterval(share.watch);
  share.watch = 0;
}

function sdkIsSharing() {
  return nativeControlSelectors('shareStop').some((selector) => {
    try {
      return Boolean(document.querySelector(selector));
    } catch {
      return false;
    }
  });
}

/** The capture is real: the cover says so and stops asking. */
function markShareActive() {
  stopShareWatch();
  if (share.phase === 'dismissed') return;
  setSharePhase('active');
}

function releaseShareGuard() {
  stopShareWatch();
  if (!share.phase) return;
  setSharePhase('');
}

/**
 * The way out. Zoom owns the capture, so the SDK's own stop control is pressed
 * first; the stream is stopped as well when this page started it. An armed but
 * unstarted share is only cancelled: pressing the share trigger then would open
 * a second picker.
 */
function stopSharing() {
  const phase = share.phase;
  closeShareSheet();
  if (phase && phase !== 'arming') {
    // Zoom paints its own stop control while it shares; pressing that ends the
    // capture the SDK owns. The share trigger is the fallback for a build that
    // turns the same button into a toggle.
    if (!pressNative('shareStop')) pressNative('share');
  }
  const stream = share.stream;
  share.stream = null;
  stopDisplayStream(stream);
  releaseShareGuard();
}

/** "Show the room anyway": the share continues, the cover steps aside. */
function dismissShareCover() {
  if (!share.phase) return;
  setSharePhase('dismissed');
}



/**
 * A host action, sent where the role can be proved.
 *
 * `POST /api/zoom/control` re-reads the lesson and refuses anyone who is not its
 * tutor, and it writes the event into the room itself. Only when that endpoint
 * cannot answer does the room fall back to its own channel, so the lesson keeps
 * moving without ever trusting a peer's claim to be the tutor.
 */
async function sendControl(kind, payload = {}) {
  if (dock.role !== 'host') return false;
  const roomId = state.session?.room?.id || state.room?.id || '';
  const token = await accessToken();
  const result = await sendHostControl({ roomId, kind, payload, token });
  if (result.delivered) return true;
  if (result.reason === 'not-host') {
    showToast('Only the tutor of this lesson can change the room.');
    return false;
  }
  const sent = channel?.send(kind, payload) !== false;
  if (!sent) showToast(noticeFor('chatOffline'));
  return sent;
}

/**
 * The tutor's hand on one learner. The child's own room applies the command and
 * reports back through the same channel, so the panel never claims something it
 * did not send.
 */
function childCommand(action, name) {
  if (dock.role !== 'host') return;
  const who = cleanName(name) || dock.childName;
  if (action === 'mute') {
    void sendControl('mute-child', { muted: true });
    showToast(`${who} was asked to mute.`);
    return;
  }
  if (action === 'video') {
    void sendControl('video-child', { videoOn: false });
    showToast(`${who} was asked to stop their camera.`);
    return;
  }
  if (action === 'remove') {
    void sendControl('remove-child', {});
    showToast(`${who} was removed from this lesson.`);
  }
}

/** Step 1 of the share flow: the tutor asks, nothing else happens. */
function requestChildShare() {
  if (dock.role !== 'host') return;
  dock.panel = '';
  dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'request', tutorName: dock.selfName });
  renderDock();
  showToast(shareRequestCopy(dock.shareRequest, { childName: dock.childName }).waiting);
  void sendControl('share-request', { target: dock.childName });
}

/** Step 5: the tutor stops the child's share, wherever it is. */
function stopChildShare() {
  if (dock.role !== 'host') return;
  dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'stop' });
  renderDock();
  showToast('Screen sharing stopped.');
  void sendControl('share-stop', {});
}

/**
 * Step 3, on the child's side, and it must stay synchronous: the browser only
 * opens a capture picker inside the click that asked for it.
 */
function allowShareRequest() {
  if (dock.role !== 'learner') return;
  const device = shareDeviceCheck();
  if (!device.allowed) {
    dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'stop' });
    renderDock();
    channel?.send('share-response', { allowed: false, reason: device.reason });
    showToast(device.message);
    return;
  }
  dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'allow', childName: dock.selfName });
  renderDock();
  channel?.send('share-response', { allowed: true });
  openShareSheet();
}

/** Step 4: the child says no, and the tutor is told so. */
function declineShareRequest() {
  if (dock.role !== 'learner') return;
  dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'decline', childName: dock.selfName });
  renderDock();
  channel?.send('share-response', { allowed: false });
  showToast('You did not share your screen. Your tutor knows.');
}

function watchShare() {
  if (share.release) return;
  share.release = watchDisplayCapture(navigator.mediaDevices, {
    onStart: (stream) => {
      share.stream = stream;
      closeShareSheet();
      markShareActive();
      if (dock.role === 'learner') {
        dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'start' });
        renderDock();
        // The tutor asked for this share, so they are told it started.
        channel?.send('share-response', { allowed: true, sharing: true });
      }
      showToast('You are sharing your whole screen.');
    },
    onEnd: () => {
      share.stream = null;
      releaseShareGuard();
      if (dock.role === 'learner' && dock.shareRequest.status === SHARE_REQUEST_STATUS.sharing) {
        dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'stop' });
        channel?.send('share-response', { allowed: true, sharing: false });
        renderDock();
      }
      showToast('Screen sharing stopped.');
    },
    // The picker was cancelled, so the footer steps back out of the way and the
    // room comes back: nothing was shared.
    onCancel: () => {
      closeShareSheet();
      if (share.phase === 'arming') releaseShareGuard();
    },
  });
}

function mountShareCover() {
  if (document.getElementById(SHARE_COVER_ID)) return;
  const node = document.createElement('section');
  node.id = SHARE_COVER_ID;
  node.className = 'zrs';
  node.setAttribute('role', 'dialog');
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = '<div class="zrs__card" tabindex="-1"></div>'
    + '<button type="button" class="zrs__pill" id="id-zoom-share-pill" data-share-action="stop"></button>';
  node.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-share-action]') : null;
    if (!button) return;
    event.preventDefault();
    if (button.dataset.shareAction === 'stop') {
      stopSharing();
      return;
    }
    if (button.dataset.shareAction === 'show') dismissShareCover();
  });
  document.body.append(node);
}

/** The cover follows the share: the words change, the buttons do not. */
function renderShareCover(phase) {
  mountShareCover();
  const node = document.getElementById(SHARE_COVER_ID);
  if (!node) return;
  const copy = shareCoverCopy();
  node.setAttribute('aria-label', copy.title);
  node.setAttribute('aria-hidden', phase && phase !== 'dismissed' ? 'false' : 'true');
  const card = node.querySelector('.zrs__card');
  if (card instanceof HTMLElement) {
    card.innerHTML = `
      <p class="zrs__eyebrow">${escapeHtml(copy.eyebrow)}</p>
      <h2 class="zrs__title">${escapeHtml(copy.title)}</h2>
      <p class="zrs__body">${escapeHtml(copy.body)}</p>
      <div class="zrs__actions">
        <button type="button" class="zrs__btn zrs__btn--primary" data-share-action="stop">${escapeHtml(copy.stop)}</button>
        <button type="button" class="zrs__btn" data-share-action="show">${escapeHtml(copy.show)}</button>
      </div>
      <p class="zrs__hint">${escapeHtml(copy.hint)}</p>
    `;
  }
  const pill = node.querySelector('#id-zoom-share-pill');
  if (pill instanceof HTMLElement) pill.textContent = copy.stop;
}

function canUse(id) {
  return controlAllowed({ id, role: dock.role, permissions: dock.permissions });
}

function pressControl(id) {
  const control = dockControl(id);
  if (!control) return;
  if (!canUse(id)) {
    showToast(noticeFor('permission'));
    return;
  }
  switch (id) {
    case 'audio':
      setMuted(!dock.muted);
      return;
    case 'video':
      if (!pressNative('video')) {
        showToast(noticeFor('native'));
        return;
      }
      dock.videoOn = !dock.videoOn;
      renderDock();
      return;
    case 'share':
      dock.panel = '';
      if (dock.sharing) {
        stopSharing();
        return;
      }
      openShareSheet();
      return;
    case 'record':
      if (!state.session?.autoRecord) {
        showToast(noticeFor('recordUnavailable'));
        return;
      }
      if (!pressNative('record')) {
        showToast(noticeFor('native'));
        return;
      }
      dock.recording = !dock.recording;
      renderDock();
      return;
    case 'breakout':
      showToast(noticeFor('breakout'));
      return;
    case 'participants':
    case 'chat':
    case 'hostTools':
    case 'info':
    case 'settings':
    case 'react':
    case 'more':
      dock.panel = nextPanel(dock.panel, id);
      if (id === 'chat') dock.unread = 0;
      if (id === 'settings') void loadDevices();
      renderDock();
      return;
    case 'end':
      if (dock.role === 'host') {
        endForAll();
        return;
      }
      leaveRoom();
      return;
    default:
      showToast(noticeFor(id));
  }
}

/** Entries in the More sheet that are one of the toolbar controls keep one path. */
function pressMore(id) {
  if (id === 'raiseHand') {
    toggleHand();
    return;
  }
  if (id === 'settings' || id === 'info' || id === 'participants' || id === 'chat') {
    dock.panel = nextPanel(dock.panel === 'more' ? '' : dock.panel, id);
    if (id === 'settings') void loadDevices();
    if (id === 'chat') dock.unread = 0;
    renderDock();
    return;
  }
  if (id === 'share' || id === 'record') {
    dock.panel = '';
    renderDock();
    pressControl(id);
    return;
  }
  if (id === 'requestShare') {
    requestChildShare();
    return;
  }
  if (id === 'browserRoom') {
    // The built-in room needs the browser's own camera and microphone, so it
    // opens in this tab rather than a second window the browser may block.
    const roomId = state.room?.id || '';
    if (!roomId) {
      showToast('This lesson room is not loaded yet. Try again in a moment.');
      return;
    }
    window.location.assign(`/lesson-room?room=${encodeURIComponent(roomId)}&mode=browser`);
    return;
  }
  if (id === 'captions') {
    showToast(noticeFor('captions'));
    return;
  }
  if (id === 'customise' || id === 'reset') {
    showToast(noticeFor(id));
    return;
  }
  showToast(noticeFor(id));
}

function toggleHand() {
  if (!canUse('raiseHand')) {
    showToast(noticeFor('permission'));
    return;
  }
  dock.handRaised = !dock.handRaised;
  setHandState(dock.selfName, dock.handRaised);
  channel?.send('hand', { raised: dock.handRaised });
  channel?.track({ hand: dock.handRaised });
  showToast(dock.handRaised ? 'Your hand is up' : 'Your hand is down');
}

function sendReaction(id) {
  const reaction = reactionById(id);
  if (!reaction) return;
  channel?.send('reaction', { reaction: reaction.id });
  floatReaction(reaction);
  dock.panel = '';
  renderDock();
}

function sendChat(text) {
  const clean = cleanChat(text);
  if (!clean) return;
  if (!canUse('chat')) {
    showToast(noticeFor('permission'));
    return;
  }
  const line = chatLine({ from: dock.selfName, text: clean }, { selfName: dock.selfName });
  if (line) dock.messages = appendMessage(dock.messages, { ...line, mine: true });
  const sent = channel?.send('chat', { text: clean });
  if (sent === false) showToast(noticeFor('chatOffline'));
  renderDock();
}

function muteAll() {
  try { window.ZoomMtg?.muteAll?.({ muteAll: true, mute: true }); } catch { /* best effort */ }
  channel?.send('mute-all', { muted: true });
  showToast('Everyone was asked to mute');
}

function lowerAllHands() {
  dock.hands.clear();
  dock.handRaised = false;
  channel?.send('lower-hands', {});
  renderDock();
}

function updatePermission(id, value) {
  dock.permissions = setPermission(dock.permissions, id, value);
  channel?.send('permissions', { permissions: dock.permissions });
  renderDock();
}

function turnEveryPermissionOff() {
  dock.permissions = turnAllOff(dock.permissions);
  channel?.send('permissions', { permissions: dock.permissions });
  renderDock();
}

async function copyLessonLink() {
  const url = window.location.href;
  try {
    await navigator.clipboard.writeText(url);
    showToast('The lesson link is copied');
  } catch {
    showToast(url);
  }
}

async function testSpeaker() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      showToast('This browser cannot play a test tone.');
      return;
    }
    const context = new AudioContextClass();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 440;
    gain.gain.value = 0.08;
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    window.setTimeout(() => {
      try { oscillator.stop(); void context.close(); } catch { /* already closed */ }
    }, 700);
    showToast('A short tone is playing');
  } catch {
    showToast('This browser cannot play a test tone.');
  }
}

async function loadDevices() {
  try {
    const list = await navigator.mediaDevices.enumerateDevices();
    const pick = (kind) => list.filter((device) => device.kind === kind).map((device) => ({ id: device.deviceId, label: device.label }));
    dock.devices = { microphones: pick('audioinput'), cameras: pick('videoinput'), speakers: pick('audiooutput') };
  } catch {
    dock.devices = { microphones: [], cameras: [], speakers: [] };
  }
  renderDock();
}

async function goFullscreen() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await document.documentElement.requestFullscreen();
  } catch {
    showToast(noticeFor('fullscreen'));
  }
}

function renameSelf(name) {
  const clean = cleanName(name);
  if (!clean || clean === dock.selfName) return;
  if (dock.role === 'learner') {
    // A child's room name carries the platform; the tutor's rename panel edits
    // nothing else, so there is no second path around this.
    showToast('Your tutor keeps names as they are for this lesson.');
    return;
  }
  const wasRaised = dock.handRaised;
  if (wasRaised) dock.hands.delete(foldName(dock.selfName));
  dock.selfName = clean;
  channel?.track({ name: clean, hand: wasRaised });
  if (wasRaised) dock.hands.set(foldName(clean), true);
  showToast('Your name is updated in this room');
  renderDock();
}

function leaveRoom() {
  const roomId = state.session?.room?.id || state.room?.id || '';
  dock.panel = '';
  renderDock();
  channel?.close();
  channel = null;
  // A capture left running would keep Chrome's share bar alive on the next page.
  stopSharing();
  try {
    window.ZoomMtg?.leaveMeeting?.({ success: () => {} });
  } catch {
    /* leaving anyway */
  }
  window.location.assign(leavingUrl(roomId));
}

function bindDockEvents() {
  const node = dockNode();
  if (!node) return;
  node.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-dock-action]') : null;
    if (!target || !node.contains(target)) return;
    const action = target.dataset.dockAction;
    switch (action) {
      case 'press':
        event.preventDefault();
        pressControl(target.dataset.dockId || '');
        return;
      case 'more':
        event.preventDefault();
        pressMore(target.dataset.moreId || '');
        return;
      case 'reaction':
        event.preventDefault();
        sendReaction(target.dataset.reaction || '');
        return;
      case 'hand':
        event.preventDefault();
        toggleHand();
        return;
      case 'close':
        event.preventDefault();
        dock.panel = '';
        renderDock();
        return;
      case 'explain':
        event.preventDefault();
        showToast(noticeFor(target.dataset.explain || ''));
        return;
      case 'permission': {
        event.preventDefault();
        const id = target.dataset.permission || '';
        updatePermission(id, !dock.permissions[id]);
        return;
      }
      case 'permissions-off':
        event.preventDefault();
        turnEveryPermissionOff();
        return;
      case 'mute-all':
        event.preventDefault();
        muteAll();
        return;
      case 'lower-hands':
        event.preventDefault();
        lowerAllHands();
        return;
      case 'copy-link':
        event.preventDefault();
        void copyLessonLink();
        return;
      case 'test-speaker':
        event.preventDefault();
        void testSpeaker();
        return;
      case 'refresh-devices':
        event.preventDefault();
        void loadDevices();
        return;
      case 'fullscreen':
        event.preventDefault();
        void goFullscreen();
        return;
      case 'request-share':
        event.preventDefault();
        requestChildShare();
        return;
      case 'stop-child-share':
        event.preventDefault();
        stopChildShare();
        return;
      case 'allow-share':
        event.preventDefault();
        allowShareRequest();
        return;
      case 'decline-share':
        event.preventDefault();
        declineShareRequest();
        return;
      case 'stop-share':
        event.preventDefault();
        stopSharing();
        dock.shareRequest = shareRequestReducer(dock.shareRequest, { type: 'stop' });
        renderDock();
        return;
      case 'child':
        event.preventDefault();
        childCommand(target.dataset.childAction || '', target.dataset.childName || '');
        return;
      default:
    }
  });
  node.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    const data = new FormData(form);
    if (form.dataset.dockForm === 'chat') {
      sendChat(String(data.get('message') || ''));
      return;
    }
    if (form.dataset.dockForm === 'rename') renameSelf(String(data.get('name') || ''));
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && dock.panel) {
      dock.panel = '';
      renderDock();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Joining                                                             */
/* ------------------------------------------------------------------ */

/**
 * Joining is one gesture: load the pinned SDK, hand it a short-lived signature,
 * and let Zoom draw the room inside this page.
 */
async function joinMeeting() {
  if (state.joining || !state.session) return;
  state.joining = true;
  document.body.dataset.zoomRoom = 'joining';
  const node = root();
  if (node) node.innerHTML = '<p class="zoom-joining">Joining the lesson…</p>';

  try {
    const ZoomMtg = await ensureSdk(state.session);
    const leaveUrl = new URL(leavingUrl(state.session.room?.id || state.room?.id || ''), window.location.origin).href;
    await new Promise((resolve, reject) => {
      const options = zoomInitOptions({ session: state.session, leaveUrl, observer: state.observer });
      const init = ZoomMtg.init({
        ...options,
        success: () => {
          try {
            ZoomMtg.join({
              ...zoomJoinOptions(state.session),
              success: () => {
                showMeetingShell();
                // An observer listens; the room never hears them.
                if (state.observer) {
                  try { ZoomMtg.mute({ mute: true }); } catch (_) { /* the toolbar still has the control */ }
                }
                mountDock();
                resolve();
              },
              error: (error) => reject(error),
            });
          } catch (error) {
            reject(error);
          }
        },
        error: (error) => reject(error),
      });
      if (init && typeof init.catch === 'function') init.catch(reject);
    });
  } catch (error) {
    console.error('[lesson-room] The embedded meeting could not start.', error);
    state.joining = false;
    document.body.dataset.zoomRoom = 'error';
    // The SDK script is fetched from Zoom's CDN. When that fetch fails — a
    // blocked CDN, a content blocker, an in-app browser — no retry helps, so the
    // lesson moves to the browser room rather than ending on an error card.
    if (isSdkLoadFailure(error) && typeof state.onUnavailable === 'function') {
      state.onUnavailable({ reason: 'sdk', error });
      return;
    }
    renderError(joinErrorMessage(error));
    return;
  }
  state.joining = false;
}

/** A blocked or missing SDK is a transport failure, not a meeting refusal. */
function isSdkLoadFailure(error) {
  const message = String(error?.message || '');
  return /failed to fetch|networkerror|error loading|load failed|importing a module|not defined/i.test(message);
}

async function boot({ room, watch, onUnavailable }) {
  const roomId = room || readRoomQuery(window.location.search).room;
  if (!roomId) {
    renderError('Open the lesson room link your tutor sent you.', { retry: false });
    return;
  }

  if (!watch && readRoomQuery(window.location.search).left) {
    // The address bar still carries the room, so the card can reopen it.
    state.room = { id: roomId };
    renderLeft();
    return;
  }

  renderLoading();
  try {
    state.session = await requestSession(roomId, watch);
  } catch (error) {
    if (!error.status && typeof onUnavailable === 'function') {
      // A network failure, not a refusal: the room cannot be reached from this
      // browser, and the browser room needs no meeting server.
      onUnavailable({ reason: 'session', error });
      return;
    }
    if (error.status === 401) {
      // The room belongs to one account. A child who opened the email on a new
      // device signs in first; the lesson is waiting on their dashboard too.
      renderError('Sign in with the learner account this lesson belongs to, then open the lesson again. The room link is on your dashboard as well.', { signIn: true });
      return;
    }
    if (error.status === 403) {
      renderError('This lesson was not shared with your account. Ask your tutor to invite you again.', { retry: false });
      return;
    }
    renderError(error.message || 'The lesson room could not be opened.');
    return;
  }
  state.observer = state.session.observer === true;
  state.isHost = state.session.room?.isHost === true;
  state.room = { id: state.session.room?.id || roomId, topic: state.session.room?.topic };

  if (state.observer) {
    // Safeguarding opens a signed link and lands straight in the room: an
    // observer has nothing to set up and no controls to choose from.
    await joinMeeting();
    return;
  }
  renderPrejoin();
}

/**
 * `onUnavailable` hands the lesson to the built-in browser room. It is called
 * when the meeting cannot run here for a reason the person cannot fix by
 * tapping Try again: the SDK's script is blocked, the meeting server cannot be
 * reached, or this browser cannot run the SDK at all. A lesson that opens with
 * the browser's own camera and microphone beats a card that only offers a retry.
 */
export async function mountZoomRoom({ room = '', root: container, onUnavailable } = {}) {
  if (container) container.id = ROOT_ID;
  state.onUnavailable = typeof onUnavailable === 'function' ? onUnavailable : null;
  // Installed before the SDK script is fetched: an SDK that grabs
  // `navigator.mediaDevices.getDisplayMedia` while it loads would otherwise keep
  // the unwrapped function, and the room would never learn a share had started.
  watchShare();
  const { watch } = readRoomQuery(window.location.search);
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-zoom-action]') : null;
    if (!target) return;
    event.preventDefault();
    const action = target.dataset.zoomAction;
    if (action === 'join' || action === 'rejoin') {
      if (action === 'rejoin') {
        window.location.assign(`/lesson-room?room=${encodeURIComponent(state.room?.id || '')}`);
        return;
      }
      void joinMeeting();
    }
    if (action === 'retry') {
      state.joining = false;
      void boot({ room: state.room?.id || '', watch, onUnavailable: state.onUnavailable });
    }
  });
  window.addEventListener('pagehide', () => {
    channel?.close();
    share.release?.();
    stopDisplayStream(share.stream);
    try { window.ZoomMtg?.leaveMeeting?.({ success: () => {} }); } catch (_) { /* the page is closing */ }
  });
  await boot({ room, watch, onUnavailable });
}
