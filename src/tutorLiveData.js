import {
  createEducatorZoomMeeting,
  decideEducatorTeachingRequest,
  getSessionAccessToken,
  signOut as signOutAccount,
} from './supabaseClient.js';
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

let live = false;
let tutorName = '';
let tutorAvatarUrl = '';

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
  const identity = document.querySelector('.identity b');
  if (identity && tutorName) identity.textContent = tutorName;
  const role = document.querySelector('.identity small');
  if (role) role.textContent = 'Approved tutor · Live data';
  const avatar = document.querySelector('.identity .avatar');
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
  const menuName = document.querySelector('.accountMenu .menuHead b');
  if (menuName && tutorName) menuName.textContent = tutorName;
  const menuRole = document.querySelector('.accountMenu .menuHead small');
  if (menuRole) menuRole.textContent = 'Approved tutor · Live data';
}

async function hydrate() {
  const payload = await fetchLiveDashboard();
  if (!payload) return false;
  live = true;
  tutorName = payload.educator?.name || '';
  tutorAvatarUrl = typeof payload.educator?.avatarUrl === 'string' ? payload.educator.avatarUrl : '';
  // eslint-disable-next-line no-global-assign
  state = mapTutorDashboard(payload, {});
  render();
  return true;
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
    button.textContent = 'Signing out…';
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

/**
 * The lesson history clears a batch at a time. The page picks the lessons; this
 * removes them for real, so the dashboard never fills up with old cards.
 */
function exposeLessonCleanup() {
  window.idilewaDeleteMeetings = async (meetingIds = []) => {
    const token = await getSessionAccessToken();
    if (!token) throw new Error('Sign in again to delete lessons.');
    const response = await fetch('/api/dashboard/educator', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ action: 'delete-lessons', meetingIds }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw new Error((data && data.error) || 'Those lessons could not be deleted.');
    }
    await hydrate();
    return data;
  };
}

/**
 * The schedule form in the page hands its fields here: one real Zoom meeting,
 * then the link is emailed to every chosen child and their guardian.
 */
function exposeScheduling() {
  window.idilewaCreateMeeting = async (payload = {}) => {
    const result = await createEducatorZoomMeeting(payload);
    await hydrate();
    return result;
  };
}

async function boot() {
  if (typeof document === 'undefined') return;
  if (typeof state === 'undefined' || typeof render !== 'function' || typeof toast !== 'function') return;
  installLayoutFixes();
  exposeScheduling();
  exposeLessonCleanup();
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

export { mapTutorDashboard };
