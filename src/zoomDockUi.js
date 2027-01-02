/**
 * The lesson room toolbar, drawn as string markup.
 *
 * Nothing here touches the DOM, so the whole surface can be rendered in a Node
 * test and asserted on. src/zoomMeetingRoom.js owns the element, the listeners
 * and the Zoom calls; this file owns what a person sees.
 */
import {
  DEFAULT_PERMISSIONS,
  QUICK_REACTIONS,
  REACTIONS,
  clockLabel,
  controlAllowed,
  dockControlLabel,
  dockControls,
  handCount,
  hostTools,
  initialsFor,
  moreItems,
  permissionsAllOff,
  roleLabel,
  topActions,
  unreadLabel,
} from './zoomControlDock.js';
import { childIsSharing, shareRequestCopy, shareRequestOpen } from './zoomShareRequest.js';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Stroked SVG at 1.75px: one icon set for the whole dock, no emoji as icons. */
const ICON_PATHS = {
  mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6"/>',
  micOff: '<path d="m4 4 16 16"/><path d="M9 5.5A3 3 0 0 1 15 6v5M9 10.6V12a3 3 0 0 0 4.3 2.7"/><path d="M5 11v1a7 7 0 0 0 10.6 6M19 11v1a7 7 0 0 1-.5 2.6"/><path d="M12 19v3M9 22h6"/>',
  video: '<rect x="3" y="6" width="12" height="12" rx="3"/><path d="m15 12 6-3.5v7z"/>',
  videoOff: '<path d="m3 3 18 18"/><path d="M15 6h0a3 3 0 0 1 3 3v1l3-1.5v7l-3-1.5"/><path d="M15 18H6a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3"/>',
  breakout: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
  users: '<circle cx="9" cy="8" r="3.4"/><path d="M2.8 20a6.2 6.2 0 0 1 12.4 0"/><path d="M16 5.3a3.4 3.4 0 0 1 0 6.4M17.6 14.4A5.6 5.6 0 0 1 21.2 20"/>',
  chat: '<path d="M21 11.6a8 8 0 0 1-8 8H8.5L4 22.5V17A8 8 0 0 1 13 4a8 8 0 0 1 8 7.6Z"/>',
  react: '<path d="m12 3.5 1.5 5.2L19 10.2l-5.5 1.5L12 17l-1.5-5.3L5 10.2l5.5-1.5z"/><path d="m18.4 16.4.6 2 2 .6-2 .6-.6 2-.6-2-2-.6 2-.6z"/>',
  share: '<path d="M12 16V4"/><path d="m7.6 8.4 4.4-4.4 4.4 4.4"/><path d="M5 13.5v4.5a2.5 2.5 0 0 0 2.5 2.5h9a2.5 2.5 0 0 0 2.5-2.5v-4.5"/>',
  shield: '<path d="M12 3.2 19 5.7v5.8c0 4-3 7.2-7 9.3-4-2.1-7-5.3-7-9.3V5.7z"/><path d="m9.2 12.2 2 2 3.6-3.8"/>',
  record: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none"/>',
  more: '<circle cx="5.2" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18.8" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  leave: '<circle cx="12" cy="12" r="8.6"/><path d="m9.4 9.4 5.2 5.2M14.6 9.4l-5.2 5.2"/>',
  hand: '<path d="M8.2 11.4V5.9a1.5 1.5 0 0 1 3 0v5.1m0 0V4.9a1.5 1.5 0 0 1 3 0v6.1m0 0V7a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-7 7h-.4a6 6 0 0 1-5-2.7L4.5 15a1.6 1.6 0 0 1 2.6-1.8l1.9 2"/>',
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.2M12 8.1h.01"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.2v2M12 18.8v2M20.8 12h-2M5.2 12h-2M18.2 5.8l-1.4 1.4M7.2 16.8l-1.4 1.4M18.2 18.2l-1.4-1.4M7.2 7.2 5.8 5.8"/>',
  speaker: '<path d="M4 10v4h3.4L13 18V6L7.4 10z"/><path d="M16.4 9.6a4 4 0 0 1 0 4.8M19 7.2a7.4 7.4 0 0 1 0 9.6"/>',
  flip: '<path d="M4 8.5V7a3 3 0 0 1 3-3h1.5"/><path d="M16 4h1a3 3 0 0 1 3 3v1.5"/><path d="M20 15.5V17a3 3 0 0 1-3 3h-1.5"/><path d="M8 20H7a3 3 0 0 1-3-3v-1.5"/><circle cx="12" cy="12" r="2.8"/>',
  expand: '<path d="M9 3.5H6a2.5 2.5 0 0 0-2.5 2.5v3"/><path d="M15 3.5h3A2.5 2.5 0 0 1 20.5 6v3"/><path d="M20.5 15v3a2.5 2.5 0 0 1-2.5 2.5h-3"/><path d="M3.5 15v3A2.5 2.5 0 0 0 6 20.5h3"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  send: '<path d="m20.5 3.5-8 17-2.4-6.6-6.6-2.4z"/><path d="M20.5 3.5 10.1 13.9"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  chevronRight: '<path d="m10 7 5 5-5 5"/>',
  captions: '<rect x="2.8" y="5" width="18.4" height="14" rx="3.2"/><path d="M10 10.6a2.4 2.4 0 1 0 0 2.8M17.2 10.6a2.4 2.4 0 1 0 0 2.8"/>',
  lock: '<rect x="4.2" y="10" width="15.6" height="10.8" rx="3"/><path d="M8.2 10V7.2a3.8 3.8 0 0 1 7.6 0V10"/>',
  doc: '<path d="M6 3.5h7l5 5v12H6z"/><path d="M13 3.5v5h5M9 13h6M9 16.5h4"/>',
  board: '<rect x="3" y="4" width="18" height="12" rx="2.5"/><path d="M12 16v4M8.5 20h7"/>',
  poll: '<path d="M5 19V9M12 19V5M19 19v-7"/>',
  grid: '<rect x="3.4" y="3.4" width="7" height="7" rx="2"/><rect x="13.6" y="3.4" width="7" height="7" rx="2"/><rect x="3.4" y="13.6" width="7" height="7" rx="2"/><circle cx="17.1" cy="17.1" r="3.5"/>',
  live: '<circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/><path d="M7.4 7.4a6.5 6.5 0 0 0 0 9.2M16.6 16.6a6.5 6.5 0 0 0 0-9.2M4.6 4.6a10.5 10.5 0 0 0 0 14.8M19.4 19.4a10.5 10.5 0 0 0 0-14.8"/>',
  headphoneOff: '<path d="M3.5 14v-2a8.5 8.5 0 0 1 13-7.3M20.5 14a8.5 8.5 0 0 0-.6-3"/><rect x="3.2" y="13" width="3.8" height="6.6" rx="1.9"/><rect x="17" y="13" width="3.8" height="6.6" rx="1.9"/><path d="m9 17 6-4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
};

export function icon(name, size = 20) {
  const body = ICON_PATHS[name] || ICON_PATHS.info;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

const CONTROL_ICONS = {
  audio: ['mic', 'micOff'],
  video: ['video', 'videoOff'],
  breakout: ['breakout'],
  participants: ['users'],
  chat: ['chat'],
  react: ['react'],
  share: ['share'],
  hostTools: ['shield'],
  record: ['record'],
  more: ['more'],
  end: ['leave'],
};

const MORE_ICONS = {
  raiseHand: 'hand',
  participants: 'users',
  share: 'share',
  record: 'record',
  captions: 'captions',
  notes: 'doc',
  whiteboard: 'board',
  polls: 'poll',
  docs: 'doc',
  apps: 'grid',
  livestream: 'live',
  audioOut: 'headphoneOff',
  browserRoom: 'monitor',
  info: 'info',
  settings: 'settings',
};

const PANEL_TITLES = {
  participants: 'Participants',
  chat: 'Chat',
  share: 'Share',
  hostTools: 'Host tools',
  info: 'Meeting info',
  settings: 'Settings',
};

function flags(state = {}) {
  return { isHost: state.role === 'host', observer: state.role === 'observer' };
}

function controlIcon(control, state) {
  const pair = CONTROL_ICONS[control.id] || ['info'];
  if (control.id === 'audio') return state.muted ? pair[1] : pair[0];
  if (control.id === 'video') return state.videoOn === false ? pair[1] : pair[0];
  return pair[0];
}

function controlActive(control, state) {
  if (control.id === 'audio') return state.muted !== true;
  if (control.id === 'video') return state.videoOn !== false;
  if (control.id === 'share') return state.sharing === true;
  if (control.id === 'record') return state.recording === true;
  return state.panel === control.id;
}

/** Only a microphone and a camera read as "off": the rest are idle, not broken. */
function controlStateClass(control, state) {
  if (control.kind === 'audio' || control.kind === 'video') {
    return controlActive(control, state) ? 'is-on' : 'is-off';
  }
  if (control.kind === 'share' && state.sharing) return 'is-live';
  if (control.kind === 'record' && state.recording) return 'is-live';
  return '';
}

function badgeMarkup(control, state) {
  if (control.id === 'participants') {
    const count = Number(state.participantCount) || 1;
    return `<span class="zrd__badge" aria-hidden="true">${count}</span>`;
  }
  if (control.id === 'chat') {
    const unread = unreadLabel(state.unread);
    return unread ? `<span class="zrd__badge zrd__badge--alert" aria-hidden="true">${unread}</span>` : '';
  }
  if (control.id === 'react' && handCount(state.hands) > 0) {
    return `<span class="zrd__badge zrd__badge--hand" aria-hidden="true">${handCount(state.hands)}</span>`;
  }
  return '';
}

/**
 * One toolbar serves both shapes: a phone hides every slot that is not in the
 * five-slot set, a desktop shows the whole row. `data-mobile` is the switch.
 */
export function dockBarMarkup(state = {}) {
  const { isHost, observer } = flags(state);
  const role = state.role === 'observer' ? 'observer' : isHost ? 'host' : 'learner';
  const controls = dockControls({ isHost, observer, shareRequested: shareRequestOpen(state.shareRequest) });
  const slots = controls.map((control) => {
    const { text, action } = dockControlLabel(control, state);
    // A phone names the state ("Mute", "Leave"); a desktop names the subject
    // ("Audio", "End"). Both live in the markup so one bar serves both.
    const compact = dockControlLabel(control, state, { compact: true }).text;
    const allowed = controlAllowed({ id: control.id, role, permissions: state.permissions || DEFAULT_PERMISSIONS });
    const pressed = control.kind === 'audio' || control.kind === 'video' || control.kind === 'share' || control.kind === 'record'
      ? ` aria-pressed="${controlActive(control, state) ? 'true' : 'false'}"`
      : ` aria-expanded="${state.panel === control.id ? 'true' : 'false'}"`;
    const classes = [
      'zrd__slot',
      control.danger ? 'is-danger' : '',
      controlStateClass(control, state),
      state.panel === control.id ? 'is-open' : '',
      allowed ? '' : 'is-blocked',
    ].filter(Boolean).join(' ');
    const mobile = control.mobile ? ' data-mobile="true"' : '';
    const chevron = control.kind === 'audio' || control.kind === 'video'
      ? `<button type="button" class="zrd__chev" data-dock-action="press" data-dock-id="settings" aria-label="${control.kind === 'audio' ? 'Microphone and speaker settings' : 'Camera settings'}">${icon('chevron', 14)}</button>`
      : '';
    return `
      <div class="${classes}"${mobile}>
        <button type="button" class="zrd__btn" data-dock-action="press" data-dock-id="${control.id}" aria-label="${escapeHtml(action)}" title="${escapeHtml(action)}"${pressed}>
          <span class="zrd__glyph">${icon(controlIcon(control, state))}</span>
          <span class="zrd__label">${escapeHtml(text)}</span>
          <span class="zrd__label zrd__label--mobile">${escapeHtml(compact)}</span>
          ${badgeMarkup(control, state)}
        </button>
        ${chevron}
      </div>`;
  }).join('');
  return `<div class="zrd__bar" role="toolbar" aria-label="Lesson controls" data-role="${escapeHtml(role)}">${slots}</div>`;
}

/**
 * The top corner: the display controls everyone has, and the tutor's own row
 * (AI Notes, Meeting info, and the upgrade offer only when the account cannot
 * record). A child never sees a tutor action here.
 */
export function dockTopMarkup(state = {}) {
  const { isHost, observer } = flags(state);
  const actions = topActions({ isHost, observer, zoomPro: state.zoomPro === true })
    .map((action) => {
      const actionAttr = action.kind === 'info'
        ? `data-dock-action="press" data-dock-id="info"`
        : `data-dock-action="explain" data-explain="${escapeHtml(action.id)}"`;
      return `<button type="button" class="zrd__pill" ${actionAttr} aria-label="${escapeHtml(action.label)}" title="${escapeHtml(action.label)}">${escapeHtml(action.label)}</button>`;
    })
    .join('');
  return `
    ${actions ? `<div class="zrd__top-actions" role="group" aria-label="Tutor actions">${actions}</div>` : ''}
    <div class="zrd__top" role="group" aria-label="Room display">
      <button type="button" class="zrd__round" data-dock-action="fullscreen" aria-label="Fill the screen" title="Fill the screen">${icon('expand', 18)}</button>
      <button type="button" class="zrd__round" data-dock-action="press" data-dock-id="settings" aria-label="Speaker settings" title="Speaker settings">${icon('speaker', 18)}</button>
      <button type="button" class="zrd__round" data-dock-action="press" data-dock-id="settings" aria-label="Camera settings" title="Camera settings">${icon('flip', 18)}</button>
    </div>`;
}

export function reactionRailMarkup(state = {}) {
  if (state.panel !== 'react') return '';
  const buttons = REACTIONS.map((reaction) => `
    <button type="button" class="zrd-react__btn" data-dock-action="reaction" data-reaction="${reaction.id}" aria-label="React with ${escapeHtml(reaction.label)}" title="${escapeHtml(reaction.label)}">${reaction.emoji}</button>`).join('');
  return `
    <div class="zrd-react" role="group" aria-label="Send a reaction">
      <p class="zrd-react__title">Send a reaction</p>
      <div class="zrd-react__row">${buttons}</div>
    </div>`;
}

export function handButtonMarkup(state = {}) {
  const { isHost, observer } = flags(state);
  const role = state.role === 'observer' ? 'observer' : isHost ? 'host' : 'learner';
  const show = moreItems({ isHost, observer }).some((item) => item.kind === 'hand');
  if (!show) return '';
  const allowed = controlAllowed({ id: 'raiseHand', role, permissions: state.permissions || DEFAULT_PERMISSIONS });
  const raised = state.handRaised === true;
  return `
    <button type="button" class="zrd-sheet__hand${raised ? ' is-raised' : ''}" data-dock-action="hand" aria-pressed="${raised}" ${allowed ? '' : 'data-blocked="true"'}>
      <span class="zrd-sheet__hand-glyph">${icon('hand', 22)}</span>
      <span>${raised ? 'Lower hand' : 'Raise hand'}</span>
    </button>`;
}

/** The More sheet: the actions a full Zoom client puts behind one button. */
export function moreSheetMarkup(state = {}) {
  if (state.panel !== 'more') return '';
  const { isHost, observer } = flags(state);
  const role = state.role === 'observer' ? 'observer' : isHost ? 'host' : 'learner';
  const quick = QUICK_REACTIONS.map((reaction) => `
    <button type="button" class="zrd-sheet__emoji" data-dock-action="reaction" data-reaction="${reaction.id}" aria-label="React with ${escapeHtml(reaction.label)}" title="${escapeHtml(reaction.label)}">${reaction.emoji}</button>`).join('');
  const items = moreItems({ isHost, observer }).map((item) => {
    const allowed = controlAllowed({ id: item.id, role, permissions: state.permissions || DEFAULT_PERMISSIONS });
    return `
      <button type="button" class="zrd-sheet__item${allowed ? '' : ' is-blocked'}${item.kind === 'record' && state.recording ? ' is-live' : ''}" data-dock-action="more" data-more-id="${item.id}" aria-label="${escapeHtml(item.label)}">
        <span class="zrd-sheet__glyph">${icon(MORE_ICONS[item.id] || 'info', 22)}</span>
        <span class="zrd-sheet__text">${escapeHtml(item.label)}</span>
      </button>`;
  }).join('');
  return `
    <section class="zrd-sheet" aria-label="More lesson actions" data-sheet="more">
      <header class="zrd-sheet__head">
        <span class="zrd-sheet__grab" aria-hidden="true"></span>
        <h2>More</h2>
        <button type="button" class="zrd__round zrd__round--small" data-dock-action="close" aria-label="Close more actions">${icon('close', 16)}</button>
      </header>
      <div class="zrd-sheet__reactions">
        ${handButtonMarkup(state)}
        <div class="zrd-sheet__quick" role="group" aria-label="Quick reactions">${quick}</div>
        <button type="button" class="zrd-sheet__emoji zrd-sheet__emoji--more" data-dock-action="press" data-dock-id="react" aria-label="More reactions" title="More reactions">${icon('more', 20)}</button>
      </div>
      <div class="zrd-sheet__grid">${items}</div>
    </section>`;
}

function participantRowMarkup(row, { hostActions = false } = {}) {
  const hand = row.hand ? `<span class="zrd-person__hand" title="Hand raised">${icon('hand', 16)}</span>` : '';
  const controls = hostActions && row.role === 'learner'
    ? `<div class="zrd-person__controls">
        <button type="button" class="zrd-ghost zrd-ghost--tiny" data-dock-action="child" data-child-action="mute" data-child-name="${escapeHtml(row.name)}">Mute</button>
        <button type="button" class="zrd-ghost zrd-ghost--tiny" data-dock-action="child" data-child-action="video" data-child-name="${escapeHtml(row.name)}">Stop video</button>
        <button type="button" class="zrd-ghost zrd-ghost--tiny" data-dock-action="child" data-child-action="remove" data-child-name="${escapeHtml(row.name)}">Remove</button>
      </div>`
    : '';
  return `
    <li class="zrd-person${row.self ? ' is-self' : ''}${row.hand ? ' is-hand' : ''}">
      <span class="zrd-person__face" aria-hidden="true">${escapeHtml(initialsFor(row.name))}</span>
      <span class="zrd-person__text">
        <strong>${escapeHtml(row.name)}${row.self ? ' (you)' : ''}</strong>
        <small>${escapeHtml(roleLabel(row.role))}</small>
      </span>
      ${hand}
      ${controls}
    </li>`;
}

function participantsPanel(state) {
  const rows = Array.isArray(state.rosterRows) ? state.rosterRows : [];
  const isHost = state.role === 'host';
  const list = rows.length
    ? `<ul class="zrd-people">${rows.map((row) => participantRowMarkup(row, { hostActions: isHost })).join('')}</ul>`
    : `<p class="zrd-empty">Waiting for the other person to join.</p>`;
  const hostRow = isHost
    ? `<div class="zrd-row">
        <button type="button" class="zrd-ghost" data-dock-action="mute-all">Mute all</button>
        <button type="button" class="zrd-ghost" data-dock-action="lower-hands">Lower all hands</button>
      </div>`
    : '';
  return `${list}${hostRow}`;
}

function chatPanel(state) {
  const messages = Array.isArray(state.messages) ? state.messages : [];
  const status = state.channelStatus === 'online'
    ? ''
    : `<p class="zrd-note" role="status">The chat is offline. Your words stay on this device until it reconnects.</p>`;
  const body = messages.length
    ? `<ul class="zrd-chat" id="zrdChat">${messages.map((message) => `
        <li class="zrd-chat__line${message.mine ? ' is-mine' : ''}">
          <span class="zrd-chat__who">${escapeHtml(message.from || 'Guest')}</span>
          <span class="zrd-chat__time">${escapeHtml(clockLabel(message.at))}</span>
          <p>${escapeHtml(message.text)}</p>
        </li>`).join('')}</ul>`
    : `<p class="zrd-empty">No messages yet. Say hello.</p>`;
  const role = state.role === 'learner' ? 'learner' : state.role;
  const allowed = controlAllowed({ id: 'chat', role, permissions: state.permissions || DEFAULT_PERMISSIONS });
  const composer = allowed
    ? `<form class="zrd-compose" data-dock-form="chat" novalidate>
        <input id="zrdChatInput" name="message" type="text" maxlength="500" autocomplete="off" placeholder="Write a message" aria-label="Write a message" />
        <button type="submit" class="zrd-compose__send" aria-label="Send the message" title="Send the message">${icon('send', 18)}</button>
      </form>`
    : `<p class="zrd-note">Your tutor turned the chat off for this lesson.</p>`;
  return `${status}${body}${composer}`;
}

function hostToolsPanel(state) {
  const sections = hostTools({ permissions: state.permissions || DEFAULT_PERMISSIONS });
  const allOff = permissionsAllOff(state.permissions || DEFAULT_PERMISSIONS);
  const body = sections.map((section) => {
    const rows = section.rows.map((row) => {
      if (row.kind === 'toggle') {
        return `
          <div class="zrd-toggle-row">
            <span class="zrd-toggle-row__label">${escapeHtml(row.label)}</span>
            <button type="button" class="zrd-switch${row.value ? ' is-on' : ''}" role="switch" aria-checked="${row.value}" aria-label="${escapeHtml(row.label)}" data-dock-action="permission" data-permission="${row.id}">
              <span class="zrd-switch__dot" aria-hidden="true"></span>
            </button>
          </div>`;
      }
      return `
        <button type="button" class="zrd-explain-row" data-dock-action="explain" data-explain="${row.id}">
          <span>${escapeHtml(row.label)}</span>
          ${icon('chevronRight', 16)}
        </button>`;
    }).join('');
    const action = section.id === 'permissions'
      ? `<button type="button" class="zrd-ghost zrd-ghost--small" data-dock-action="permissions-off" ${allOff ? 'disabled' : ''}>Turn all off</button>`
      : '';
    return `
      <section class="zrd-section">
        <header class="zrd-section__head">
          <h3>${escapeHtml(section.title)}</h3>
          ${action}
        </header>
        <div class="zrd-section__rows">${rows}</div>
      </section>`;
  }).join('');
  return `${body}<p class="zrd-note">These switches reach every learner in this room straight away.</p>`;
}

function infoPanel(state) {
  const session = state.session || {};
  const rows = [
    ['Lesson', state.topic || 'Your lesson'],
    ['Meeting number', session.meetingNumber ? String(session.meetingNumber) : 'Not set'],
    ['Your role', roleLabel(state.role)],
    ['Recording', state.recording ? 'Recording for safeguarding' : 'Not recording'],
    ['In the room', String(Number(state.participantCount) || 1)],
  ];
  return `
    <dl class="zrd-info">${rows.map(([label, value]) => `
      <div class="zrd-info__row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}
    </dl>
    <button type="button" class="zrd-ghost" data-dock-action="copy-link">Copy the lesson link</button>`;
}

function deviceList(label, devices = []) {
  const rows = Array.isArray(devices) && devices.length
    ? devices.map((device, index) => `<li>${escapeHtml(device.label || `${label} ${index + 1}`)}</li>`).join('')
    : `<li>None found yet. Allow the browser to see them and try again.</li>`;
  return `<div class="zrd-devices"><h3>${escapeHtml(label)}</h3><ul>${rows}</ul></div>`;
}

function settingsPanel(state) {
  const role = state.role === 'learner' ? 'learner' : state.role;
  const canRename = controlAllowed({ id: 'rename', role, permissions: state.permissions || DEFAULT_PERMISSIONS });
  const devices = state.devices || {};
  const rename = canRename
    ? `<form class="zrd-rename" data-dock-form="rename">
        <label for="zrdNameInput">Your name in this room</label>
        <div class="zrd-rename__row">
          <input id="zrdNameInput" name="name" type="text" maxlength="40" autocomplete="nickname" value="${escapeHtml(state.selfName || '')}" />
          <button type="submit" class="zrd-ghost">Save</button>
        </div>
      </form>`
    : `<p class="zrd-note">Your tutor keeps names as they are for this lesson.</p>`;
  return `
    ${rename}
    ${deviceList('Microphones', devices.microphones)}
    ${deviceList('Cameras', devices.cameras)}
    ${deviceList('Speakers', devices.speakers)}
    <div class="zrd-row">
      <button type="button" class="zrd-ghost" data-dock-action="test-speaker">Test the speaker</button>
      <button type="button" class="zrd-ghost" data-dock-action="refresh-devices">Look again</button>
    </div>
    <p class="zrd-note">The meeting itself uses the microphone and camera Zoom opened with. Change them here if your device offers more than one.</p>`;
}

/**
 * Share holds both halves of the conversation: the tutor's own screen, the
 * request to the child, and the way to stop the child's share. A learner only
 * ever sees the state of the request they answered.
 */
function sharePanel(state) {
  const copy = shareRequestCopy(state.shareRequest, { childName: state.childName, tutorName: state.tutorName });
  const sharing = childIsSharing(state.shareRequest);
  if (state.role !== 'host') {
    return sharing
      ? `<p class="zrd-note">${escapeHtml(copy.sharingBody)}</p>
         <button type="button" class="zrd-ghost" data-dock-action="stop-share">${escapeHtml(copy.stopped)}</button>`
      : `<p class="zrd-note">Screen sharing opens when your tutor asks for it.</p>`;
  }
  const status = sharing
    ? `<p class="zrd-note" role="status">${escapeHtml(copy.sharingNotice)}</p>`
    : (state.shareRequest?.status === 'asked'
      ? `<p class="zrd-note" role="status">${escapeHtml(copy.waiting)}</p>`
      : `<p class="zrd-note" role="status">Only ${escapeHtml(state.childName || 'the child')} can start their share, and only after you ask.</p>`);
  return `
    <div class="zrd-share">
      <button type="button" class="zrd-share__option" data-dock-action="press" data-dock-id="share">
        <span class="zrd-share__glyph">${icon('share', 22)}</span>
        <span class="zrd-share__text"><strong>${escapeHtml(copy.shareSelf)}</strong><small>Show your slides or the lesson page.</small></span>
      </button>
      <button type="button" class="zrd-share__option" data-dock-action="request-share">
        <span class="zrd-share__glyph">${icon('users', 22)}</span>
        <span class="zrd-share__text"><strong>${escapeHtml(copy.request)}</strong><small>They see a card and choose Allow or Decline.</small></span>
      </button>
      ${sharing ? `<button type="button" class="zrd-share__option zrd-share__option--stop" data-dock-action="stop-child-share">
        <span class="zrd-share__glyph">${icon('close', 22)}</span>
        <span class="zrd-share__text"><strong>${escapeHtml(copy.stopChild)}</strong><small>Ends their share straight away.</small></span>
      </button>` : ''}
    </div>
    ${status}`;
}

const PANEL_BODIES = {
  participants: participantsPanel,
  chat: chatPanel,
  share: sharePanel,
  hostTools: hostToolsPanel,
  info: infoPanel,
  settings: settingsPanel,
};

export function panelMarkup(state = {}) {
  const id = state.panel;
  const body = PANEL_BODIES[id];
  if (!body) return '';
  return `
    <section class="zrd-panel" aria-label="${escapeHtml(PANEL_TITLES[id] || 'Lesson panel')}" data-panel="${escapeHtml(id)}">
      <header class="zrd-panel__head">
        <h2>${escapeHtml(PANEL_TITLES[id] || 'Lesson')}</h2>
        <button type="button" class="zrd__round zrd__round--small" data-dock-action="close" aria-label="Close ${escapeHtml((PANEL_TITLES[id] || 'panel').toLowerCase())}">${icon('close', 16)}</button>
      </header>
      <div class="zrd-panel__body">${body(state)}</div>
    </section>`;
}

/**
 * The card the child answers. It is a dialog because the room waits on it, and
 * it never appears for the tutor or the safeguarding observer.
 */
export function shareRequestMarkup(state = {}) {
  if (state.role !== 'learner') return '';
  if (state.shareRequest?.status !== 'asked') return '';
  const copy = shareRequestCopy(state.shareRequest, { tutorName: state.tutorName });
  return `
    <div class="zrsr" data-share-request="true">
      <section class="zrsr__card" role="dialog" aria-modal="true" aria-labelledby="zrsrTitle">
        <p class="zrsr__eyebrow">Screen share request</p>
        <h2 class="zrsr__title" id="zrsrTitle">${escapeHtml(copy.askTitle)}</h2>
        <p class="zrsr__body">${escapeHtml(copy.askBody)}</p>
        <div class="zrsr__actions">
          <button type="button" class="zrsr__btn zrsr__btn--primary" data-dock-action="allow-share">${escapeHtml(copy.allow)}</button>
          <button type="button" class="zrsr__btn" data-dock-action="decline-share">${escapeHtml(copy.decline)}</button>
        </div>
      </section>
    </div>`;
}

/**
 * The recording light. Both people see it, because a lesson that is being
 * recorded must say so on the screen the child is looking at.
 */
export function recordingMarkup(state = {}) {
  if (state.recording !== true) return '';
  return `
    <p class="zrd-rec" role="status">
      <span class="zrd-rec__dot" aria-hidden="true"></span>
      Recording
    </p>`;
}

/** A strip the tutor keeps while the child's screen is on the stage. */
export function childShareMarkup(state = {}) {
  if (state.role !== 'host') return '';
  if (!childIsSharing(state.shareRequest)) return '';
  const copy = shareRequestCopy(state.shareRequest, { childName: state.childName });
  return `
    <div class="zrd-share-strip" role="status">
      <span class="zrd-share-strip__dot" aria-hidden="true"></span>
      <span>${escapeHtml(copy.sharingNotice)}</span>
      <button type="button" class="zrd-ghost zrd-ghost--tiny" data-dock-action="stop-child-share">${escapeHtml(copy.stopChild)}</button>
    </div>`;
}

export function toastMarkup(state = {}) {
  if (!state.toast) return '';
  return `<div class="zrd-toast" role="status" data-toast="true">${escapeHtml(state.toast)}</div>`;
}

export function floatersMarkup(state = {}) {
  const floaters = Array.isArray(state.floaters) ? state.floaters : [];
  if (!floaters.length) return '';
  return `<div class="zrd-floaters" aria-hidden="true">${floaters.map((floater) => `<span class="zrd-floater" data-floater="${escapeHtml(floater.id)}">${floater.emoji}</span>`).join('')}</div>`;
}

/** Everything above the meeting, in one string. */
export function dockMarkup(state = {}) {
  const sheetOpen = state.panel === 'more';
  return `
    <div class="zrd-of" data-role="${escapeHtml(state.role || 'learner')}">
      ${floatersMarkup(state)}
      ${toastMarkup(state)}
      ${dockTopMarkup(state)}
      ${recordingMarkup(state)}
      ${childShareMarkup(state)}
      ${shareRequestMarkup(state)}
      ${reactionRailMarkup(state)}
      ${panelMarkup(state)}
      ${sheetOpen ? '<div class="zrd-scrim" data-dock-action="close" aria-hidden="true"></div>' : ''}
      ${moreSheetMarkup(state)}
      ${dockBarMarkup(state)}
    </div>`;
}
