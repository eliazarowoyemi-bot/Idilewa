import { decideEducatorTeachingRequest, getSessionAccessToken } from './supabaseClient.js';
import { mapTutorDashboard } from './tutorDashboardMapping.js';

/**
 * Bridges the Tutor Workspace V3 page (a classic script with its own `state`)
 * onto real tutor data.
 *
 * The page ships with demo data and renders it for visitors. When a tutor is
 * signed in this module replaces that state with their own learners, requests,
 * messages, lessons and feedback, then re-renders. Nothing is written back to
 * the page's storage key, so a demo visitor can never pick up a tutor's data.
 */

const STORAGE_KEY = 'idilewa_tutor_v3';
const NOTES_KEY = 'idilewa_tutor_workspace_notes';

let live = false;
let tutorName = '';

const LIVE_TOAST_REWRITES = [
  [/^Proposal sent in demo$/, 'Saved to this workspace only · the family has not been emailed.'],
  [/^Record saved$/, 'Saved to this workspace only.'],
  [/^Demo concern recorded$/, 'Concern noted in this workspace only.'],
  [/^Demo guardian approved invitation$/, 'Marked approved in this workspace only.'],
  [/^Scheduled entry time simulated$/, 'Entry unlocked. Your room is ready when you are.'],
  [/^Demo reset$/, 'Workspace reset.'],
];

// The nav is rebuilt on every click, so browsers get a fresh chance to re-inflate
// text (text-size-adjust:auto), re-arm double-tap zoom (touch-action:auto) and
// paint a tap highlight or a user-agent focus ring. Every one of those makes the
// item that was just tapped look bigger than its neighbours. Pinning one row
// height, one line of text and one focus treatment keeps all twelve identical.
export const LAYOUT_FIX_CSS = `
html{-webkit-text-size-adjust:none;text-size-adjust:none}
body{-webkit-text-size-adjust:none;text-size-adjust:none;-webkit-tap-highlight-color:transparent}
.side button,.main button,.main summary,.tabs button,.day,summary{
  -webkit-tap-highlight-color:transparent;
  touch-action:manipulation;
}
.side{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:0!important}
.side button{
  height:42px!important;min-height:42px!important;max-height:42px!important;
  flex:0 0 42px!important;overflow:hidden!important;white-space:nowrap!important;
  font-size:15px!important;line-height:1.3!important;font-weight:650!important;
  letter-spacing:normal!important;padding:9px 14px!important;box-sizing:border-box;
  border-width:0!important;transform:none!important;zoom:1!important;
  -webkit-text-size-adjust:none;text-size-adjust:none;
}
.side button:hover,.side button:active,.side button:focus,.side button.active{
  height:42px!important;min-height:42px!important;max-height:42px!important;
  flex:0 0 42px!important;overflow:hidden!important;
  font-size:15px!important;line-height:1.3!important;font-weight:650!important;
  padding:9px 14px!important;border-width:0!important;
  transform:none!important;zoom:1!important;
}
.side button .lbl{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.side button:focus{outline:none!important}
.side button:focus-visible{outline:none!important;box-shadow:inset 0 0 0 2px #45b873}
@media(max-width:850px){
  .side{flex-direction:row!important;align-items:center!important;gap:5px!important}
  .side button,.side button:hover,.side button:active,.side button:focus,.side button.active{
    flex:0 0 auto!important;width:auto!important;min-width:0!important;max-width:100%!important;
    height:42px!important;min-height:42px!important;max-height:42px!important;
  }
}
`;

function installLayoutFixes() {
  if (document.getElementById('idilewa-tutor-layout-fixes')) return;
  const style = document.createElement('style');
  style.id = 'idilewa-tutor-layout-fixes';
  style.textContent = LAYOUT_FIX_CSS;
  document.head.appendChild(style);
}

function readNotes() {
  try {
    const parsed = JSON.parse(localStorage.getItem(NOTES_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function keepOnlyWorkspaceNotes() {
  const nativeSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function setItem(key, value) {
    if (key === STORAGE_KEY && live) {
      try {
        const parsed = JSON.parse(value);
        nativeSetItem.call(this, NOTES_KEY, JSON.stringify({
          profile: parsed.profile,
          plans: Array.isArray(parsed.plans) ? parsed.plans : [],
          slots: Array.isArray(parsed.slots) ? parsed.slots : [],
        }));
      } catch (_) { /* ignore malformed writes */ }
      return;
    }
    return nativeSetItem.call(this, key, value);
  };
}

async function fetchLiveDashboard() {
  const token = await getSessionAccessToken();
  if (!token) return null;
  const response = await fetch('/api/dashboard/educator', {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
  });
  if (response.status === 401) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) return null;
  return data;
}

const MEETING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function roomPath(meetingId) {
  const id = String(meetingId || '').trim().toLowerCase();
  return MEETING_ID.test(id) ? `/lesson-room?room=${encodeURIComponent(id)}` : '';
}

function addRoomButtons() {
  const active = document.querySelector('#side button.active');
  if (!active || !/Live Classroom/.test(active.textContent)) return;
  document.querySelectorAll('.main .card').forEach((card) => {
    const actions = card.querySelector('.actions');
    if (!actions || card.querySelector('[data-room-join]')) return;
    const trigger = actions.querySelector('[data-action="start"], [data-action="demoTime"]');
    const path = roomPath(trigger?.dataset.id);
    if (!path) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'primary';
    button.dataset.roomJoin = trigger.dataset.id;
    button.textContent = 'Open lesson room';
    actions.appendChild(button);
  });
}

function decorateLivePage() {
  if (!live) return;
  addRoomButtons();
  document.querySelectorAll('main details.card > summary').forEach((summary) => {
    if (summary.textContent.trim() === 'Prototype controls') summary.parentElement.hidden = true;
  });
  const identity = document.querySelector('.identity b');
  if (identity && tutorName) identity.textContent = tutorName;
  const role = document.querySelector('.identity small');
  if (role) role.textContent = 'Approved tutor · Live data';
  const avatar = document.querySelector('.identity .avatar');
  if (avatar && tutorName) avatar.textContent = tutorName.slice(0, 2).toUpperCase();
}

async function hydrate() {
  const payload = await fetchLiveDashboard();
  if (!payload) return false;
  live = true;
  tutorName = payload.educator?.name || '';
  // eslint-disable-next-line no-global-assign
  state = mapTutorDashboard(payload, readNotes());
  render();
  return true;
}

function rewriteToasts() {
  const nativeToast = toast;
  window.toast = function liveToast(message) {
    let text = String(message ?? '');
    if (live) {
      for (const [pattern, replacement] of LIVE_TOAST_REWRITES) {
        if (pattern.test(text)) {
          text = replacement;
          break;
        }
      }
    }
    return nativeToast(text);
  };
}

function watchRender() {
  const nativeRender = window.render;
  window.render = function liveRender() {
    const result = nativeRender.apply(this, arguments);
    decorateLivePage();
    return result;
  };
}

function interceptRoomEntry() {
  document.addEventListener('click', (event) => {
    if (!live || !(event.target instanceof Element)) return;
    const roomTrigger = event.target.closest('[data-room-join]');
    const start = event.target.closest('[data-action="start"]');
    const path = roomTrigger ? roomPath(roomTrigger.dataset.roomJoin) : roomPath(start?.dataset.id);
    if (!path) return;
    event.preventDefault();
    event.stopPropagation();
    window.location.assign(path);
  }, true);
}

function interceptLiveActions() {
  document.addEventListener('click', async (event) => {
    if (!live) return;
    const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'reply') {
      event.preventDefault();
      event.stopPropagation();
      toast('Tutor replies are not delivered yet · this message was not sent.');
      return;
    }

    if (action !== 'accept' && action !== 'decline') return;
    const learner = (state.learners || []).find((item) => item.id === target.dataset.id);
    if (!learner || learner.status !== 'Pending' || !learner.connectionId) return;

    event.preventDefault();
    event.stopPropagation();
    if (action === 'decline' && !confirm('Decline this request?')) return;
    target.disabled = true;
    try {
      await decideEducatorTeachingRequest(learner.connectionId, action === 'accept' ? 'accept' : 'reject');
      await hydrate();
      toast(action === 'accept' ? 'Connection accepted.' : 'Connection declined.');
    } catch (error) {
      target.disabled = false;
      toast(error instanceof Error ? error.message : 'That request could not be updated.');
    }
  }, true);
}

async function boot() {
  if (typeof document === 'undefined') return;
  if (typeof state === 'undefined' || typeof render !== 'function' || typeof toast !== 'function') return;
  installLayoutFixes();
  keepOnlyWorkspaceNotes();
  rewriteToasts();
  watchRender();
  interceptRoomEntry();
  interceptLiveActions();
  try {
    await hydrate();
  } catch (_) {
    // A visitor without a session, or a temporary API failure, keeps the demo data.
  }
}

void boot();

export { LIVE_TOAST_REWRITES };
export { mapTutorDashboard };
