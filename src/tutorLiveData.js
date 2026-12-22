import { decideEducatorTeachingRequest, getSessionAccessToken, signOut as signOutAccount } from './supabaseClient.js';
import { mapTutorDashboard } from './tutorDashboardMapping.js';
import { LAYOUT_FIX_CSS, installLayoutFixes } from './tutorLayoutFixes.js';

export { LAYOUT_FIX_CSS } from './tutorLayoutFixes.js';

/**
 * Bridges the Tutor Workspace V3 page (a classic script with its own `state`)
 * onto real tutor data.
 *
 * The page starts empty. When a tutor is signed in this module fills that state
 * with their own learners, requests, messages, lessons and feedback, then
 * re-renders. Nothing is written back to the page's storage key, so a visitor
 * can never pick up a tutor's data.
 */

const STORAGE_KEY = 'idilewa_tutor_v3';
const NOTES_KEY = 'idilewa_tutor_workspace_notes';

let live = false;
let tutorName = '';
let tutorAvatarUrl = '';

const LIVE_TOAST_REWRITES = [
  [/^Proposal sent in demo$/, 'Saved To This Workspace Only · The Family Has Not Been Emailed.'],
  [/^Record saved$/, 'Saved To This Workspace Only.'],
  [/^Demo concern recorded$/, 'Concern Noted In This Workspace Only.'],
  [/^Demo guardian approved invitation$/, 'Marked Approved In This Workspace Only.'],
  [/^Scheduled entry time simulated$/, 'Entry Unlocked. Your Room Is Ready When You Are.'],
  [/^Demo reset$/, 'Workspace Reset.'],
];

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
  const active = document.querySelector('#side Button.Active');
  if (!active || !/Live Classroom/.test(active.textContent)) return;
  document.querySelectorAll('.Main .Card').forEach((card) => {
    const actions = card.querySelector('.actions');
    if (!actions || card.querySelector('[data-room-join]')) return;
    const trigger = actions.querySelector('[data-action="start"], [data-action="demoTime"]');
    const path = roomPath(trigger?.dataset.id);
    if (!path) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'primary';
    button.dataset.roomJoin = trigger.dataset.id;
    button.textContent = 'Open Lesson Room';
    actions.appendChild(button);
  });
}

function decorateLivePage() {
  if (!live) return;
  addRoomButtons();
  document.querySelectorAll('main details.card > summary').forEach((summary) => {
    if (summary.textContent.trim() === 'Prototype Controls') summary.parentElement.hidden = true;
  });
  const identity = document.querySelector('.identity b');
  if (identity && tutorName) identity.textContent = tutorName;
  const role = document.querySelector('.Identity Small');
  if (role) role.textContent = 'Approved Tutor · Live Data';
  const avatar = document.querySelector('.Identity .Avatar');
  if (avatar && tutorAvatarUrl) {
    avatar.classList.add('avatar-photo');
    avatar.textContent = '';
    const img = document.createElement('img');
    img.src = tutorAvatarUrl;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.referrerPolicy = 'no-referrer';
    avatar.append(img);
  } else if (avatar && tutorName) {
    avatar.textContent = tutorName.slice(0, 2).toUpperCase();
  }
  const menuName = document.querySelector('.Accountmenu .Menuhead B');
  if (menuName && tutorName) menuName.textContent = tutorName;
  const menuRole = document.querySelector('.Accountmenu .Menuhead Small');
  if (menuRole) menuRole.textContent = 'Approved Tutor · Live Data';
}

async function hydrate() {
  const payload = await fetchLiveDashboard();
  if (!payload) return false;
  live = true;
  tutorName = payload.educator?.name || '';
  tutorAvatarUrl = typeof payload.educator?.avatarUrl === 'string' ? payload.educator.avatarUrl : '';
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

const TUTOR_AUTH_PAGE = '/tutor-login.html';

function wireAccountMenu() {
  const toggle = document.getElementById('accountToggle');
  const menu = document.getElementById('accountMenu');
  if (!toggle || !menu) return;
  const items = () => Array.from(menu.querySelectorAll('[role="menuitem"]:not([disabled])'));

  const close = (restoreFocus = false) => {
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus();
  };

  const open = (focusLast = false) => {
    menu.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    const list = items();
    const target = focusLast ? list[list.length - 1] : list[0];
    target?.focus();
  };

  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    if (menu.hidden) open();
    else close(true);
  });

  menu.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('[role="menuitem"]')) close();
  });

  document.addEventListener('click', (event) => {
    if (menu.hidden) return;
    if (event.target instanceof Element && (menu.contains(event.target) || toggle.contains(event.target))) return;
    close();
  });

  document.addEventListener('keydown', (event) => {
    if (menu.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const list = items();
      const at = list.indexOf(document.activeElement);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = list[(at + step + list.length) % list.length];
      next?.focus();
      return;
    }
    if (event.key === 'Tab') close();
  });
}

function wireSignOut() {
  document.addEventListener('click', async (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-action="signout"]') : null;
    if (!button) return;
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = 'Signing Out…';
    try {
      await signOutAccount();
    } catch (_) {
      // The local session is cleared where possible; send the tutor to sign in again.
    }
    window.location.replace(TUTOR_AUTH_PAGE);
  });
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
      toast('Tutor Replies Are Not Delivered Yet · This Message Was Not Sent.');
      return;
    }

    if (action !== 'accept' && action !== 'decline') return;
    const learner = (state.learners || []).find((item) => item.id === target.dataset.id);
    if (!learner || learner.status !== 'Pending' || !learner.connectionId) return;

    event.preventDefault();
    event.stopPropagation();
    if (action === 'decline' && !confirm('Decline This Request?')) return;
    target.disabled = true;
    try {
      await decideEducatorTeachingRequest(learner.connectionId, action === 'accept' ? 'accept' : 'reject');
      await hydrate();
      toast(action === 'accept' ? 'Connection Accepted.' : 'Connection Declined.');
    } catch (error) {
      target.disabled = false;
      toast(error instanceof Error ? error.message : 'That Request Could Not Be Updated.');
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
  wireAccountMenu();
  wireSignOut();
  interceptLiveActions();
  try {
    await hydrate();
  } catch (_) {
    // A visitor without a session, or a temporary API failure, keeps the empty workspace.
  }
}

void boot();

export { LIVE_TOAST_REWRITES };
export { mapTutorDashboard };
