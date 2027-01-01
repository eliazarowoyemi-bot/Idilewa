import '../styles/zoomRoom.css';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import {
  joinErrorMessage,
  joinRoleLabel,
  leavingUrl,
  readRoomQuery,
  roomBadges,
  roomCapabilities,
  sessionEndpoint,
  zoomAssetUrls,
  zoomInitOptions,
  zoomJoinOptions,
} from './zoomRoom.js';

const ROOT_ID = 'lesson-room-root';
const BRAND_ID = 'id-zoom-brand';
const SDK_SCRIPT_ID = 'id-zoom-sdk-script';
const SDK_STYLE_ID = 'id-zoom-sdk-style';

const state = {
  room: null,
  session: null,
  observer: false,
  phase: 'loading',
  error: '',
  joining: false,
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function root() {
  return document.getElementById(ROOT_ID);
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
    renderError(joinErrorMessage(error));
    return;
  }
  state.joining = false;
}

async function boot({ room, watch }) {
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
  state.room = { id: state.session.room?.id || roomId, topic: state.session.room?.topic };

  if (state.observer) {
    // Safeguarding opens a signed link and lands straight in the room: an
    // observer has nothing to set up and no controls to choose from.
    await joinMeeting();
    return;
  }
  renderPrejoin();
}

export async function mountZoomRoom({ room = '', root: container } = {}) {
  if (container) container.id = ROOT_ID;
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
      void boot({ room: state.room?.id || '', watch });
    }
  });
  window.addEventListener('pagehide', () => {
    try { window.ZoomMtg?.leaveMeeting?.({ success: () => {} }); } catch (_) { /* the page is closing */ }
  });
  await boot({ room, watch });
}
