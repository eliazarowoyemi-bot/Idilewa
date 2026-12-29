import { supabase, getSessionAccessToken } from './supabaseClient.js';

const LOGIN = '/learner-login.html';

const NAV = [
  { id: 'overview', label: 'Overview', icon: '⌂' },
  { id: 'tutors', label: 'My Tutors', icon: '♧' },
  { id: 'directory', label: 'Find a Tutor', icon: '⚲' },
  { id: 'requests', label: 'Connection Requests', icon: '◎' },
  { id: 'book', label: 'Book a Lesson', icon: '▣' },
  { id: 'lessons', label: 'My Lessons', icon: '▦' },
  { id: 'classroom', label: 'Live Classroom', icon: '◉' },
  { id: 'progress', label: 'Learning Progress', icon: '▥' },
  { id: 'homework', label: 'Homework', icon: '✎' },
  { id: 'assessments', label: 'Assessments', icon: '✓' },
  { id: 'messages', label: 'Messages', icon: '✉' },
];

const state = {
  user: null,
  data: null,
  loading: true,
  error: '',
  page: 'overview',
  lessonId: null,
  requestTutorId: null,
  sending: false,
  saving: false,
  avatarSaving: false,
  chatSending: false,
  chatDraft: '',
  deleting: false,
  preferenceSaving: false,
  profileErrors: {},
  initialized: false,
};

const DEFAULT_PREFERENCES = {
  lessonReminders: true,
  tutorMessages: true,
  parentMessages: true,
  weeklySummary: false,
};

function getPreferences() {
  const stored = state.data?.preferences;
  return { ...DEFAULT_PREFERENCES, ...(stored && typeof stored === 'object' ? stored : {}) };
}

const PROFILE_ICONS = {
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.2 9.4l6.1-.8Z"/>',
  flame: '<path d="M12 3c1.5 3 4.5 4.3 4.5 8.5a4.5 4.5 0 0 1-9 0c0-1.7.7-2.8 1.5-3.7.2 1.2 1 1.7 1.5 2.2C10.5 7.5 11 5.2 12 3Z"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5Z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c.8-3.2 3-5 6-5s5.2 1.8 6 5"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17.5 15.3c1.9.6 3.1 2.1 3.7 4.7"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  shield: '<path d="M12 3.5 19 6v5.5c0 4.2-2.8 7.3-7 9-4.2-1.7-7-4.8-7-9V6Z"/><path d="m9 12 2 2 4-4"/>',
};

function profileIcon(name, size = 18) {
  return `<svg class="profile-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PROFILE_ICONS[name] || ''}</svg>`;
}

function profileInitials(name) {
  const parts = String(name || 'Learner').trim().split(/\s+/).slice(0, 2);
  return (parts.map((part) => part.charAt(0)).join('') || 'L').toUpperCase();
}

function learnerAvatarUrl() {
  const url = state.data?.learner?.avatarUrl;
  return typeof url === 'string' && url ? url : '';
}

const LANGUAGES = [
  ['yoruba', 'Yorùbá'], ['igbo', 'Igbo'], ['hausa', 'Hausa'],
  ['pidgin', 'Nigerian Pidgin'], ['kiswahili', 'Kiswahili'], ['other', 'Another language'],
];
const LEVELS = [
  ['beginner', 'Just starting'], ['intermediate', 'I know some basics'], ['advanced', 'I want to go deeper'],
];
const TIME_SLOTS = [
  ['weekday_morning', 'Weekday mornings'], ['weekday_afternoon', 'Weekday afternoons'],
  ['weekday_evening', 'Weekday evenings'], ['weekend_morning', 'Weekend mornings'],
  ['weekend_afternoon', 'Weekend afternoons'],
];
const OBJECTIVES = ['Speak with confidence', 'Read and write', 'Connect with heritage', 'Prepare for exams'];
const CATEGORY_LABEL = { child: 'Child (under 18)', adult: 'Adult (18+)' };

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

const el = (id) => document.getElementById(id);

// The last dashboard response is kept for this browser tab, so opening the child
// dashboard shows real content at once instead of a loading screen while the
// fresh copy arrives in the background.
const DASHBOARD_CACHE_PREFIX = 'idilewa_child_dashboard';

function readDashboardCache(userId) {
  if (!userId) return null;
  try {
    const raw = sessionStorage.getItem(`${DASHBOARD_CACHE_PREFIX}:${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeDashboardCache(userId, data) {
  if (!userId || !data || typeof data !== 'object') return;
  try {
    sessionStorage.setItem(`${DASHBOARD_CACHE_PREFIX}:${userId}`, JSON.stringify(data));
  } catch {
    /* storage can be full or blocked; the live response still renders */
  }
}

function clearDashboardCache(userId) {
  if (!userId) return;
  try {
    sessionStorage.removeItem(`${DASHBOARD_CACHE_PREFIX}:${userId}`);
  } catch {
    /* ignore */
  }
}

const btn = (label, action, page, kind = '', extra = '') => `<button type="button" class="${kind}" data-action="${action}"${page ? ` data-page="${page}"` : ''}${extra}>${esc(label)}</button>`;

function fmt(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function dayLabel(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function meetingStatus(meeting) {
  if (meeting.endedAt) return 'completed';
  if (meeting.startedAt) return 'live';
  const start = meeting.startAt ? Date.parse(meeting.startAt) : NaN;
  if (!Number.isFinite(start)) return 'scheduled';
  return start > Date.now() ? 'scheduled' : 'waiting';
}

function canJoin(meeting) {
  if (meeting.authorised === false) return false;
  return meetingStatus(meeting) === 'live' && Boolean(meeting.joinUrl || meeting.roomUrl);
}

function upcoming() {
  const now = Date.now();
  return (state.data?.zoomMeetings || [])
    .filter((meeting) => {
      if (meeting.endedAt) return false;
      if (meeting.startedAt) return true;
      const start = meeting.startAt ? Date.parse(meeting.startAt) : NaN;
      // A lesson clears off the learner view 45 minutes after it starts, even
      // when nobody joined and it was never marked completed.
      return Number.isFinite(start) ? start + 45 * 60_000 > now : false;
    })
    .sort((a, b) => String(a.startAt || '').localeCompare(String(b.startAt || '')));
}

const STATUS_COPY = {
  pending_guardian: 'Waiting for your guardian',
  pending: 'Waiting for your tutor',
  approved: 'Approved',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  expired: 'Expired',
};

const STATUS_CLASS = {
  pending_guardian: 'pill pending',
  pending: 'pill pending',
  approved: 'pill',
  declined: 'pill neutral',
  withdrawn: 'pill neutral',
  expired: 'pill neutral',
};

function card(title, body, actions = '') {
  return `<section class="card"><h2>${esc(title)}</h2>${body}${actions ? `<div class="actions">${actions}</div>` : ''}</section>`;
}

function emptyState(title, copy, action = '') {
  return `<div class="card empty"><h2>${esc(title)}</h2><p class="muted">${esc(copy)}</p>${action ? `<div class="actions">${action}</div>` : ''}</div>`;
}

function hero(kicker, title, copy) {
  return `<section class="hero"><p class="eyebrow">${esc(kicker)}</p><h1>${esc(title)}</h1><p>${esc(copy)}</p></section>`;
}

function tile(value, label, page) {
  return `<button type="button" class="summary-tile" data-page="${page}"><strong>${esc(value)}</strong><small>${esc(label)}</small></button>`;
}

function overviewPage() {
  const data = state.data;
  const next = upcoming()[0];
  const tutors = data?.tutors || [];
  const metrics = data?.progress || {};
  const nextBody = next
    ? `<p><strong>${esc(next.topic || 'Lesson')}</strong></p>
       <p class="muted">${esc(fmt(next.startAt))} · ${esc(next.durationMinutes || 60)} minutes</p>
       ${next.details ? `<p class="muted">${esc(next.details)}</p>` : ''}`
    : '<p class="muted">No lessons scheduled yet. Your tutor sends an invitation when a lesson is planned.</p>';
  const nextAction = next
    ? (canJoin(next)
      ? btn('Join live classroom', 'join', '', 'primary', ` data-id="${esc(next.id)}"`)
      : btn('View lesson', 'open-lesson', '', '', ` data-id="${esc(next.id)}"`))
    : btn('See my lessons', 'go', 'lessons');
  const tutorList = tutors.length
    ? tutors.slice(0, 3).map((tutor) => `<div class="row"><span><strong>${esc(tutor.name)}</strong><br><small>${esc(tutor.teachingFocus || 'Tutor')}</small></span><span class="pill">Approved</span></div>`).join('')
    : '<p class="muted">No approved tutors yet.</p>';

  const setupPrompt = data?.learnerProfile?.complete === false
    ? card('Finish your learning profile', '<p class="muted">Tell us what you want to learn so your tutors, lessons and progress fit you. You can open any tab now and come back to this at any time.</p>', btn('Set up my learning', 'go', 'setup', 'primary'))
    : '';
  return `
    ${hero('Learner workspace', `Hello, ${data?.learner?.name || 'learner'}`, data?.learner?.guardianManaged
      ? 'Your parent or guardian helps manage this account. Lessons, tutors and progress all live here.'
      : 'Your lessons, tutors and progress all live here.')}
    ${setupPrompt}
    <div class="summary-grid">
      ${tile(tutors.length, 'My tutors', 'tutors')}
      ${tile(metrics.completedLessons || 0, 'Lessons completed', 'progress')}
      ${tile(metrics.averageVoiceScore === null || metrics.averageVoiceScore === undefined ? '—' : `${metrics.averageVoiceScore}%`, 'Voice score', 'progress')}
      ${tile(data?.learner?.points || 0, 'Practice points', 'progress')}
    </div>
    ${card('Next lesson', nextBody, nextAction)}
    ${card('My tutors', tutorList, btn('View all tutors', 'go', 'tutors'))}
  `;
}

function tutorInitials(name) {
  return String(name || 'Tutor').trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase() || 'T';
}

function verifiedBadge(tutor) {
  if (tutor?.badged === true) return '<span class="pill verified" title="Every required document is on file and the badge fee is paid">Badged</span>';
  return tutor?.verified === true
    ? '<span class="pill verified" title="Identity, documents and safeguarding reviewed">Verified</span>'
    : '';
}

function tutorAvatar(tutor) {
  const url = typeof tutor?.avatarUrl === 'string' ? tutor.avatarUrl : '';
  return url
    ? `<span class="tutor-photo"><img src="${esc(url)}" alt="" aria-hidden="true" loading="lazy" referrerpolicy="no-referrer" /></span>`
    : `<span class="tutor-photo">${esc(tutorInitials(tutor?.name))}</span>`;
}

function tutorsPage() {
  const tutors = state.data?.tutors || [];
  if (!tutors.length) {
    return `${hero('My tutors', 'My Tutors', 'Tutors appear here once they accept your family connection.')}
      ${emptyState('No approved tutors yet', 'When a tutor accepts your connection, their profile and lessons appear here. If you are waiting, ask your parent or guardian to arrange a tutor.', btn('Back to overview', 'go', 'overview'))}`;
  }
  const cards = tutors.map((tutor) => `<section class="card">
      <div class="tutor-card-head">${tutorAvatar(tutor)}<h2>${esc(tutor.name)}</h2>${verifiedBadge(tutor)}</div>
      <p class="muted">${esc(tutor.teachingFocus || 'Tutor')}${tutor.teachingLanguage ? ` · ${esc(tutor.teachingLanguage)}` : ''}</p>
      ${tutor.bio ? `<p>${esc(tutor.bio)}</p>` : ''}
      <div class="row"><span>Connected</span><strong>${esc(dayLabel(tutor.connectedAt))}</strong></div>
      <div class="actions">${btn('Message', 'go', 'messages')}${btn('Book a lesson', 'go', 'book')}</div>
    </section>`).join('');
  return `${hero('My tutors', 'My Tutors', 'Each tutor here approved your family connection.')}
    <div class="grid">${cards}</div>`;
}

function requestFormPage(tutor) {
  const child = state.data?.permissions?.requiresGuardianApproval !== false;
  return `${hero('Tutor request', 'Ask to connect', child
    ? 'Your tutor is emailed and notified in their tutor dashboard right away. Your parent or guardian also approves the connection first.'
    : 'Your tutor is emailed and notified in their tutor dashboard right away. They accept or decline it, then appear under My Tutors.')}
    ${card(`Request ${tutor.name}`, `<label class="field"><span>What would you like help with? (optional)</span>
        <textarea id="tutor-message" maxlength="500" rows="4" placeholder="For example: I want to practise Yoruba tones."></textarea></label>
      <p class="muted"><small>${child ? 'Your guardian reads this note before deciding.' : 'Your tutor reads this note.'} 500 characters at most.</small></p>
      <div class="actions">${btn(state.sending ? 'Sending…' : (child ? 'Send to my guardian' : 'Send request'), 'send-request', '', 'primary', ` data-id="${esc(tutor.id)}"${state.sending ? ' disabled' : ''}`)}${btn('Cancel', 'cancel-request')}</div>`)}`;
}

function directoryPage() {
  const directory = [...(state.data?.directory || [])].sort((a, b) =>
    Number(Boolean(b.badged)) - Number(Boolean(a.badged))
    || Number(Boolean(b.verified)) - Number(Boolean(a.verified))
    || String(a.name || '').localeCompare(String(b.name || '')));
  if (state.requestTutorId) {
    const tutor = directory.find((row) => row.id === state.requestTutorId);
    if (tutor) return requestFormPage(tutor);
  }
  if (!directory.length) {
    return `${hero('Find a tutor', 'Find a Tutor', 'Tutors appear here as they join Idilewa.')}
      ${emptyState('No tutors to show right now', 'New tutors are added regularly. Ask your guardian to check again soon.', btn('Back to overview', 'go', 'overview'))}`;
  }
  const cards = directory.map((tutor) => `<section class="card">
      <div class="tutor-card-head">${tutorAvatar(tutor)}<h2>${esc(tutor.name)}</h2>${verifiedBadge(tutor)}</div>
      <p class="muted">${esc(tutor.teachingFocus || 'Tutor')}${tutor.teachingLanguage ? ` · ${esc(tutor.teachingLanguage)}` : ''}</p>
      ${tutor.bio ? `<p>${esc(tutor.bio)}</p>` : ''}
      <div class="actions">${btn('Ask to connect', 'request-tutor', '', 'primary', ` data-id="${esc(tutor.id)}"`)}</div>
    </section>`).join('');
  const child = state.data?.permissions?.requiresGuardianApproval !== false;
  return `${hero('Find a tutor', 'Find a Tutor', child
    ? 'Badged tutors come first, followed by every registered tutor. Your tutor is notified at once, and your parent or guardian approves the connection.'
    : 'Badged tutors come first, followed by every registered tutor. Request any tutor directly; they are emailed and notified at once.')}
    <div class="grid">${cards}</div>
    <div class="actions"><a class="market-link" href="/tutors">Browse the tutor marketplace</a></div>`;
}

function requestsPage() {
  const requests = state.data?.requests || [];
  if (!requests.length) {
    return `${hero('Connection requests', 'Connection Requests', 'Track the tutors your family has asked to connect with.')}
      ${emptyState('No connection requests', 'Requests appear here after a tutor is invited to connect with your account.', btn('Back to overview', 'go', 'overview'))}`;
  }
  const rows = requests.map((request) => `<div class="row">
      <span><strong>${esc(request.tutor)}</strong><br><small>${esc(fmt(request.requestedAt))}</small></span>
      <span class="${STATUS_CLASS[request.status] || 'pill neutral'}">${esc(STATUS_COPY[request.status] || request.status)}</span>
    </div>`).join('');
  return `${hero('Connection requests', 'Connection Requests', 'A parent or guardian approves connections before a tutor can see your learning.')}
    ${card('Your requests', rows)}`;
}

function lessonsPage() {
  const meetings = (state.data?.zoomMeetings || []).filter((meeting) => {
    const start = meeting.startAt ? Date.parse(meeting.startAt) : NaN;
    return !Number.isFinite(start) || start + 45 * 60_000 > Date.now();
  });
  if (!meetings.length) {
    return `${hero('My lessons', 'My Lessons', 'Zoom lessons sent by your approved tutors appear here.')}
      ${emptyState('No lessons yet', 'When your tutor creates a lesson, the date, time and joining details appear here.', btn('Back to overview', 'go', 'overview'))}`;
  }
  const rows = meetings.map((meeting) => {
    const status = meetingStatus(meeting);
    const label = { scheduled: 'Scheduled', waiting: 'Waiting for your tutor', live: 'Live now', completed: 'Completed' }[status];
    const action = canJoin(meeting)
      ? btn('Join live classroom', 'join', '', 'primary', ` data-id="${esc(meeting.id)}"`)
      : btn('Lesson details', 'open-lesson', '', '', ` data-id="${esc(meeting.id)}"`);
    return `<section class="card">
        <h2>${esc(meeting.topic || 'Lesson')}</h2>
        <div class="row"><span>When</span><strong>${esc(fmt(meeting.startAt))}</strong></div>
        <div class="row"><span>Length</span><strong>${esc(meeting.durationMinutes || 60)} minutes</strong></div>
        <div class="row"><span>Status</span><strong>${esc(label)}</strong></div>
        ${meeting.details ? `<p class="muted">${esc(meeting.details)}</p>` : ''}
        <div class="actions">${action}</div>
      </section>`;
  }).join('');
  return `${hero('My lessons', 'My Lessons', 'Every lesson your tutors have scheduled for you.')}<div class="grid">${rows}</div>`;
}

function lessonDetailPage(id) {
  const meeting = (state.data?.zoomMeetings || []).find((row) => row.id === id);
  if (!meeting) return emptyState('Lesson not found', 'That lesson is no longer available.', btn('Back to lessons', 'go', 'lessons'));
  const status = meetingStatus(meeting);
  const action = canJoin(meeting)
    ? btn('Join live classroom', 'join', '', 'primary', ` data-id="${esc(meeting.id)}"`)
    : '';
  const guardianNote = meeting.authorisationStatus === 'declined'
    ? 'Your guardian declined this classroom invitation, so it cannot be opened.'
    : meeting.authorised === false
      ? 'Your guardian has been asked to authorise this classroom invitation. The join button appears once they approve.'
      : '';
  const note = guardianNote || (status === 'live'
    ? 'Your tutor has started this lesson. You can join now.'
    : status === 'completed'
      ? 'This lesson has finished. Your tutor’s feedback appears in your progress.'
      : 'The join button appears when your tutor starts the lesson.');
  return `${hero('Lesson', meeting.topic || 'Lesson', fmt(meeting.startAt))}
    ${card('Lesson details', `
      <div class="row"><span>When</span><strong>${esc(fmt(meeting.startAt))}</strong></div>
      <div class="row"><span>Length</span><strong>${esc(meeting.durationMinutes || 60)} minutes</strong></div>
      ${meeting.details ? `<p class="muted">${esc(meeting.details)}</p>` : ''}
      <p class="muted">${esc(note)}</p>`, action)}
    <div class="actions">${btn('Back to lessons', 'go', 'lessons')}</div>`;
}

function classroomPage() {
  const live = upcoming().find((meeting) => meetingStatus(meeting) === 'live');
  const next = upcoming()[0];
  if (live) {
    return `${hero('Live classroom', 'Your lesson is live', 'Join from this page. Your tutor is waiting in the classroom.')}
      ${card('Join now', `
        <div class="row"><span>Lesson</span><strong>${esc(live.topic || 'Lesson')}</strong></div>
        <div class="row"><span>Started</span><strong>${esc(fmt(live.startedAt))}</strong></div>
        ${live.password ? `<div class="row"><span>Passcode</span><strong>${esc(live.password)}</strong></div>` : ''}
        <p class="muted">Stay on this page. Your tutor controls when the classroom opens.</p>`,
        btn('Join live classroom', 'join', '', 'primary', ` data-id="${esc(live.id)}"`))}`;
  }
  if (next) {
    return `${hero('Live classroom', 'Live Classroom', 'The classroom opens when your tutor starts the lesson.')}
      ${card('Next lesson', `
        <div class="row"><span>Lesson</span><strong>${esc(next.topic || 'Lesson')}</strong></div>
        <div class="row"><span>Starts</span><strong>${esc(fmt(next.startAt))}</strong></div>
        <p class="muted">Keep this page open near the lesson time. The join button appears automatically.</p>`,
        btn('View lesson details', 'open-lesson', '', '', ` data-id="${esc(next.id)}"`))}`;
  }
  return `${hero('Live classroom', 'Live Classroom', 'The classroom opens when your tutor starts the lesson.')}
    ${emptyState('Nothing live right now', 'When a lesson starts, the join button appears here automatically.', btn('See my lessons', 'go', 'lessons'))}`;
}

function progressPage() {
  const metrics = state.data?.progress || {};
  const weekly = metrics.weeklyActivity || [];
  const max = Math.max(1, ...weekly.map((day) => day.completedLessons || 0));
  const bars = weekly.map((day) => `<div class="bar-row">
      <span class="muted">${esc(dayLabel(day.date))}</span>
      <span class="bar"><span style="width:${Math.round(((day.completedLessons || 0) / max) * 100)}%"></span></span>
      <strong>${esc(day.completedLessons || 0)}</strong>
    </div>`).join('');
  const recent = (metrics.recentActivity || []).map((item) => `<div class="row">
      <span>${esc(item.lessonType || 'Lesson')}</span><strong>${esc(dayLabel(item.completedAt))}</strong>
    </div>`).join('');
  return `${hero('Learning progress', 'Learning Progress', 'Your lessons, practice and scores in one place.')}
    <div class="summary-grid">
      ${tile(metrics.completedLessons || 0, 'Lessons completed', 'progress')}
      ${tile(metrics.voicePractices || 0, 'Voice practices', 'progress')}
      ${tile(metrics.codingSessions || 0, 'Coding sessions', 'progress')}
      ${tile(metrics.averageVoiceScore === null || metrics.averageVoiceScore === undefined ? '—' : `${metrics.averageVoiceScore}%`, 'Voice score', 'progress')}
    </div>
    ${card('This week', bars || '<p class="muted">No lessons completed this week yet.</p>')}
    ${card('Recent lessons', recent || '<p class="muted">Completed lessons will appear here.</p>')}`;
}

function assessmentsPage() {
  const metrics = state.data?.progress || {};
  const score = metrics.averageVoiceScore;
  const scoreLabel = score === null || score === undefined || !Number.isFinite(Number(score)) ? '—' : `${Math.round(Number(score))}%`;
  const recent = (metrics.recentActivity || []).map((item) => `<div class="row">
      <span>${esc(item.lessonType || 'Lesson')}</span><strong>${esc(dayLabel(item.completedAt))}</strong>
    </div>`).join('');
  const scoreNote = scoreLabel === '—'
    ? 'Your first score appears after you finish a speaking practice.'
    : `Your average across ${Number(metrics.voicePractices) || 0} saved speaking practice${Number(metrics.voicePractices) === 1 ? '' : 's'}.`;
  return `${hero('Assessments', 'Assessments', 'Your voice score, completed lessons and recent checks in one place.')}
    <div class="summary-grid">
      ${tile(scoreLabel, 'Average voice score', 'progress')}
      ${tile(metrics.voicePractices || 0, 'Voice practices', 'progress')}
      ${tile(metrics.completedLessons || 0, 'Lessons completed', 'progress')}
      ${tile(metrics.codingSessions || 0, 'Coding sessions', 'progress')}
    </div>
    ${card('Your voice score', `<p class="muted">${esc(scoreNote)}</p><p class="muted"><small>Each speaking check measures words, tones, sounds and flow. Only saved recording results count.</small></p>`, btn('Open learning progress', 'go', 'progress'))}
    ${card('Recent assessment activity', recent || '<p class="muted">Your completed lessons and practice checks will appear here.</p>')}`;
}

function categoryBanner() {
  const category = state.data?.category || 'child';
  const child = category === 'child';
  return `<div class="card" style="background:${child ? '#e8f6f0' : '#fff8e8'}">
      <p class="eyebrow">Stage 2 · Learner category</p>
      <h2>${esc(CATEGORY_LABEL[category] || 'Learner')}</h2>
      <p class="muted">${child
        ? 'Your dashboard is set up for a child account. A parent or guardian approves tutor connections, bookings and classroom invitations before they happen.'
        : 'Your dashboard is set up for an adult account. You contact tutors, book lessons and join classrooms yourself.'}</p>
      <p class="muted"><small>Your category comes from your account and cannot be changed here. A guardian must ask Idilewa support to change it.</small></p>
    </div>`;
}

function options(list, selected) {
  return list.map(([value, label]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');
}

function setupPage() {
  const profile = state.data?.learnerProfile || {};
  const errors = state.profileErrors || {};
  const errorList = Object.values(errors).length
    ? `<div class="status error" role="alert"><strong>A few details are still needed.</strong><ul>${Object.values(errors).map((message) => `<li>${esc(message)}</li>`).join('')}</ul></div>`
    : '';
  return `${hero('Stage 3 · Learning profile', 'Set up your learning', 'Two minutes now means your dashboard, tutor matches and lesson times fit you.')}
    ${categoryBanner()}
    ${errorList}
    <form class="card" id="learning-profile" novalidate>
      <h2>What you want to learn</h2>
      <label class="field"><span>Subject</span>
        <input name="subject" maxlength="60" required value="${esc(profile.subject || '')}" placeholder="Yorùbá conversation"></label>
      <label class="field"><span>Language</span>
        <select name="language" required>${options(LANGUAGES, profile.language || '')}</select></label>
      <label class="field"><span>Level</span>
        <select name="level" required>${options(LEVELS, profile.level || 'beginner')}</select></label>
      <label class="field"><span>Your goal (optional)</span>
        <textarea name="goal" rows="3" maxlength="140" placeholder="I want to speak with my grandmother in Yorùbá.">${esc(profile.goal || '')}</textarea></label>
      <fieldset class="field"><legend>Objectives</legend>
        ${OBJECTIVES.map((objective) => `<label class="check"><input type="checkbox" name="objective" value="${esc(objective)}"${(profile.objectives || []).includes(objective) ? ' checked' : ''}> ${esc(objective)}</label>`).join('')}
      </fieldset>
      <fieldset class="field"><legend>Preferred lesson times</legend>
        ${TIME_SLOTS.map(([value, label]) => `<label class="check"><input type="checkbox" name="times" value="${esc(value)}"${(profile.preferredTimes || []).includes(value) ? ' checked' : ''}> ${esc(label)}</label>`).join('')}
      </fieldset>
      <div class="actions">
        ${btn(state.saving ? 'Saving…' : 'Save my learning profile', 'save-profile', '', 'primary', state.saving ? ' disabled' : '')}
      </div>
    </form>`;
}

async function saveProfile() {
  const form = el('learning-profile');
  if (!form) return;
  const data = new FormData(form);
  state.saving = true;
  state.profileErrors = {};
  render();
  try {
    const token = await getSessionAccessToken();
    if (!token) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    const response = await fetch('/api/dashboard/child', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        action: 'save-profile',
        profile: {
          subject: String(data.get('subject') || ''),
          language: String(data.get('language') || ''),
          level: String(data.get('level') || ''),
          goal: String(data.get('goal') || ''),
          objectives: data.getAll('objective').map(String),
          preferredTimes: data.getAll('times').map(String),
        },
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      state.profileErrors = payload.fields || {};
      throw new Error(payload.error || 'Your learning profile could not be saved.');
    }
    state.data.learnerProfile = payload.learnerProfile;
    state.page = 'overview';
    toast(payload.message || 'Your learning profile is saved.');
  } catch (error) {
    toast(error instanceof Error ? error.message : 'Your learning profile could not be saved.');
  } finally {
    state.saving = false;
    render();
  }
}

const BOOKING_STATUS = {
  pending_guardian: 'Waiting for your guardian',
  pending_tutor: 'Waiting for your tutor',
  confirmed: 'Confirmed',
  declined: 'Declined',
  cancelled: 'Cancelled',
  completed: 'Completed',
};

function bookingsList() {
  const bookings = state.data?.bookings || [];
  if (!bookings.length) {
    return `<p class="muted">No bookings yet. Your first booking appears here as soon as you send it.</p>`;
  }
  return `<div class="grid">${bookings.map((booking) => `<section class="card">
      <h2>${esc(booking.subject || 'Lesson')}</h2>
      <p class="muted">${esc(booking.tutorName)} · ${esc(dayLabel(booking.startsAt))} · ${esc(booking.durationMinutes)} minutes</p>
      <p><span class="badge">${esc(BOOKING_STATUS[booking.status] || booking.status)}</span></p>
      ${booking.objective ? `<p class="muted">${esc(booking.objective)}</p>` : ''}
      ${booking.needsGuardian ? '<p class="muted"><small>Your guardian has been asked to approve this booking. The tutor cannot see it until they do.</small></p>' : ''}
    </section>`).join('')}</div>`;
}

function bookPage() {
  if (state.data?.bookingAvailable === false) {
    return `${hero('Stage 9 · Book a lesson', 'Book a Lesson', 'Lesson booking is being switched on.')}
      ${emptyState('Booking is not open yet', 'Lesson booking needs one database update before it can take real bookings. Nothing is lost: your tutors, requests and progress all still work.', btn('Back to overview', 'go', 'overview'))}`;
  }
  const tutors = state.data?.tutors || [];
  const child = state.data?.permissions?.requiresGuardianApproval !== false;
  if (!tutors.length) {
    return `${hero('Stage 9 · Book a lesson', 'Book a Lesson', 'You can book once a tutor has accepted your request.')}
      ${emptyState('No approved tutors yet', 'Find a tutor, send a request, and book a lesson as soon as they accept.', btn('Find a tutor', 'go', 'directory'))}`;
  }
  return `${hero('Stage 9 · Book a lesson', 'Book a Lesson', child
    ? 'Choose a time that suits you. Your guardian approves the booking before your tutor sees it.'
    : 'Choose a time that suits you. Your tutor confirms the booking.')}
    <form class="card" id="lesson-booking" novalidate>
      <h2>Lesson details</h2>
      <label class="field"><span>Tutor</span>
        <select name="educatorId" required>${tutors.map((tutor) => `<option value="${esc(tutor.id)}">${esc(tutor.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Subject</span>
        <input name="subject" maxlength="60" required value="${esc(state.data?.learnerProfile?.subject || '')}" placeholder="Yorùbá conversation"></label>
      <label class="field"><span>Learning objective (optional)</span>
        <textarea name="objective" rows="2" maxlength="140" placeholder="Practise greetings and tones."></textarea></label>
      <label class="field"><span>Date and time</span>
        <input type="datetime-local" name="startsAt" required></label>
      <label class="field"><span>Duration</span>
        <select name="durationMinutes">${[30, 45, 60, 90].map((minutes) => `<option value="${minutes}"${minutes === 45 ? ' selected' : ''}>${minutes} minutes</option>`).join('')}</select></label>
      <div class="actions">${btn(state.saving ? 'Sending…' : (child ? 'Send to my guardian' : 'Request this lesson'), 'book-lesson', '', 'primary', state.saving ? ' disabled' : '')}</div>
    </form>
    ${card('Your bookings', bookingsList())}`;
}

async function saveBooking() {
  const form = el('lesson-booking');
  if (!form) return;
  const data = new FormData(form);
  const startsAtRaw = String(data.get('startsAt') || '');
  const startsAt = startsAtRaw ? new Date(startsAtRaw) : null;
  state.saving = true;
  render();
  try {
    const token = await getSessionAccessToken();
    if (!token) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    const response = await fetch('/api/dashboard/child', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        action: 'book-lesson',
        educatorId: String(data.get('educatorId') || ''),
        booking: {
          subject: String(data.get('subject') || ''),
          objective: String(data.get('objective') || ''),
          startsAt: startsAt && !Number.isNaN(startsAt.getTime()) ? startsAt.toISOString() : '',
          durationMinutes: Number(data.get('durationMinutes')),
        },
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'That booking could not be sent.');
    toast(payload.message || 'Your booking has been sent.');
    await load();
  } catch (error) {
    toast(error instanceof Error ? error.message : 'That booking could not be sent.');
  } finally {
    state.saving = false;
    render();
  }
}

const MESSAGE_STATUS = {
  pending_guardian: 'Waiting for your guardian',
  sent: 'Sent',
  declined: 'Declined',
};

function messagesPage() {
  if (state.data?.messagesAvailable === false) {
    return `${hero('Stage 8 · Messaging', 'Messages', 'Messaging with your tutors.')}
      ${emptyState('Messaging is not open yet', 'Messaging needs one database update before it can carry real messages. Your tutors, bookings and progress all still work.', btn('Back to overview', 'go', 'overview'))}`;
  }
  const tutors = state.data?.tutors || [];
  const child = state.data?.permissions?.requiresGuardianApproval !== false;
  const messages = state.data?.messages || [];
  const templates = state.data?.messageTemplates || [];
  if (!tutors.length) {
    return `${hero('Stage 8 · Messaging', 'Messages', 'You can message a tutor once they accept your request.')}
      ${emptyState('No approved tutors yet', 'Find a tutor and send a request. Messaging opens when they accept.', btn('Find a tutor', 'go', 'directory'))}`;
  }
  const list = messages.length
    ? `<div class="grid">${messages.map((message) => `<section class="card">
        <h2>${esc(message.topicLabel)}</h2>
        <p class="muted">${esc(message.tutorName)} · ${esc(dayLabel(message.createdAt))}</p>
        <p>${esc(message.body)}</p>
        <p><span class="badge">${esc(MESSAGE_STATUS[message.status] || message.status)}</span></p>
        ${message.awaitingGuardian ? '<p class="muted"><small>Your guardian reads this before your tutor can.</small></p>' : ''}
      </section>`).join('')}</div>`
    : '<p class="muted">No messages yet. Choose a starting point below and make it yours.</p>';
  return `${hero('Stage 8 · Messaging', 'Messages', child
    ? 'Keep it about learning. Your guardian reads every message before your tutor does.'
    : 'Keep it about learning objectives, availability and bookings.')}
    <form class="card" id="tutor-message" novalidate>
      <h2>Write to a tutor</h2>
      <label class="field"><span>Tutor</span>
        <select name="educatorId" required>${tutors.map((tutor) => `<option value="${esc(tutor.id)}">${esc(tutor.name)}</option>`).join('')}</select></label>
      <label class="field"><span>What is this about?</span>
        <select name="topic">
          <option value="objectives">Learning objectives</option>
          <option value="availability">Availability</option>
          <option value="booking">Booking a lesson</option>
          <option value="other">Something else</option>
        </select></label>
      <label class="field"><span>Message</span>
        <textarea name="body" rows="5" maxlength="600" required placeholder="Write a short, clear message."></textarea></label>
      <div class="actions">
        ${templates.map((template, index) => btn(template.label, 'use-template', '', '', ` data-template="${index}"`)).join('')}
      </div>
      <div class="actions">${btn(state.saving ? 'Sending…' : (child ? 'Send to my guardian' : 'Send message'), 'send-message', '', 'primary', state.saving ? ' disabled' : '')}</div>
    </form>
    ${card('Your messages', list)}`;
}

async function saveMessage() {
  const form = el('tutor-message');
  if (!form) return;
  const data = new FormData(form);
  state.saving = true;
  render();
  try {
    const token = await getSessionAccessToken();
    if (!token) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    const response = await fetch('/api/dashboard/child', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        action: 'send-message',
        educatorId: String(data.get('educatorId') || ''),
        message: { topic: String(data.get('topic') || ''), body: String(data.get('body') || '') },
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'That message could not be sent.');
    toast(payload.notice || 'Message sent.');
    await load();
  } catch (error) {
    toast(error instanceof Error ? error.message : 'That message could not be sent.');
  } finally {
    state.saving = false;
    render();
  }
}

function useTemplate(index) {
  const template = (state.data?.messageTemplates || [])[Number(index)];
  const form = el('tutor-message');
  if (!template || !form) return;
  const body = form.querySelector('[name="body"]');
  const topic = form.querySelector('[name="topic"]');
  if (body) body.value = template.body;
  if (topic) topic.value = template.topic;
}

function homeworkPage() {
  if (state.data?.feedbackAvailable === false) {
    return `${hero('Stage 12 · Complete a lesson', 'Homework', 'Tutor feedback and homework.')}
      ${emptyState('Homework is not open yet', 'Tutor feedback needs one database update before it can be saved. Your lessons and progress all still work.', btn('Back to overview', 'go', 'overview'))}`;
  }
  const homework = state.data?.homework || [];
  const feedback = state.data?.feedback || [];
  const homeworkCards = homework.length
    ? `<div class="grid">${homework.map((item) => `<section class="card">
        <h2>${esc(item.homeworkTitle || 'Homework')}</h2>
        <p class="muted">${esc(item.tutorName)}${item.homeworkDue ? ` · due ${esc(item.homeworkDue)}` : ''}</p>
        <p>${esc(item.homeworkBody)}</p>
      </section>`).join('')}</div>`
    : '<p class="muted">No homework set yet. It appears here after your tutor marks a lesson complete.</p>';
  const feedbackCards = feedback.length
    ? `<div class="grid">${feedback.slice(0, 5).map((item) => `<section class="card">
        <h2>${esc(dayLabel(item.createdAt))}</h2>
        <p class="muted">${esc(item.tutorName)} · ${esc(item.attendance)}</p>
        <p>${esc(item.summary)}</p>
        ${item.nextSteps ? `<p class="muted"><small>Next: ${esc(item.nextSteps)}</small></p>` : ''}
      </section>`).join('')}</div>`
    : '<p class="muted">No feedback yet.</p>';
  return `${hero('Stage 12 · Complete a lesson', 'Homework and feedback', 'What your tutor asked you to do next, and what they said about your last lesson.')}
    ${card('Homework', homeworkCards)}
    ${card('Recent feedback', feedbackCards)}`;
}

function familyChatMessages() {
  return Array.isArray(state.data?.familyChat?.messages) ? state.data.familyChat.messages : [];
}

function registeredTutors() {
  const seen = new Set();
  const approved = (state.data?.tutors || []).map((tutor) => ({ ...tutor, connected: true }));
  const listed = (state.data?.directory || []).map((tutor) => ({ ...tutor, connected: false }));
  return [...approved, ...listed].filter((tutor) => {
    if (!tutor?.id || seen.has(tutor.id)) return false;
    seen.add(tutor.id);
    return true;
  });
}

function earnedBadges() {
  const learner = state.data?.learner || {};
  const progress = state.data?.progress || {};
  const tutors = state.data?.tutors || [];
  const voiceScore = Number(progress.averageVoiceScore);
  return [
    { icon: 'star', title: 'First step', copy: 'Earn your first practice points', earned: (Number(learner.points) || 0) > 0 },
    { icon: 'flame', title: 'On a roll', copy: 'Keep a 3-day learning streak', earned: (Number(learner.streak) || 0) >= 3 },
    { icon: 'book', title: 'Lesson starter', copy: 'Complete your first lesson', earned: (Number(progress.completedLessons) || 0) >= 1 },
    { icon: 'mic', title: 'Clear voice', copy: 'Reach a voice score of 70% or more', earned: Number.isFinite(voiceScore) && voiceScore >= 70 },
    { icon: 'shield', title: 'Tutor team', copy: 'Connect with a verified tutor', earned: tutors.some((tutor) => tutor.verified === true) },
    { icon: 'check', title: 'Steady learner', copy: 'Complete 10 lessons', earned: (Number(progress.completedLessons) || 0) >= 10 },
  ];
}

function profilePage() {
  const learner = state.data?.learner || {};
  const progress = state.data?.progress || {};
  const guardian = state.data?.guardian || {};
  const familyChat = state.data?.familyChat || { available: true, messages: [] };
  const messages = familyChatMessages();
  const chatAvailable = familyChat.available !== false;
  const guardianLinked = Boolean(guardian.linked || learner.guardianManaged);
  const isAdult = state.data?.category === 'adult';
  const category = isAdult ? 'Adult account' : 'Child account';
  const deletionRequestedAt = learner.accountDeletionRequestedAt || '';
  const preferences = getPreferences();
  const profileSummary = state.data?.learnerProfile || {};
  const languageLabel = (LANGUAGES.find(([value]) => value === profileSummary.language) || [])[1] || 'Not set yet';
  const levelLabel = (LEVELS.find(([value]) => value === profileSummary.level) || [])[1] || 'Not set yet';
  const tutorsAll = registeredTutors();
  const verifiedCount = tutorsAll.filter((tutor) => tutor.verified === true).length;
  const badges = earnedBadges();
  const earnedCount = badges.filter((badge) => badge.earned).length;
  const guardianName = guardian.name || 'Your parent or guardian';

  const stat = (iconName, value, label) => `<div class="profile-stat"><span class="profile-stat-icon">${profileIcon(iconName, 18)}</span><strong>${esc(value)}</strong><small>${esc(label)}</small></div>`;

  const chatThread = messages.length
    ? messages.map((message) => `<div class="profile-chat-bubble${message.from === 'me' ? ' is-mine' : ''}"><p>${esc(message.body)}</p><small>${message.from === 'me' ? 'You' : esc(guardianName)} · ${esc(dayLabel(message.createdAt))}</small></div>`).join('')
    : `<p class="profile-chat-empty">${guardianLinked ? 'No messages yet. Say hello to your parent or guardian.' : 'Link a parent or guardian to start a family chat.'}</p>`;
  const chatBody = !guardianLinked
    ? '<p class="muted">Family chat opens once a parent or guardian is linked to this account.</p>'
    : !chatAvailable
      ? '<p class="muted">Family chat is not switched on yet. Your guardian can still see your progress in the family dashboard.</p>'
      : `<div class="profile-chat-thread" role="log" aria-label="Messages with your parent or guardian">${chatThread}</div>
        <label class="field profile-chat-field"><span>Write a message</span>
          <textarea id="family-chat-body" rows="3" maxlength="500" placeholder="Tell your parent what you are learning or ask for help.">${esc(state.chatDraft || '')}</textarea></label>
        <div class="actions">
          ${btn(state.chatSending ? 'Sending…' : 'Send to my parent', 'send-family-message', '', 'primary', state.chatSending ? ' disabled' : '')}
          <small class="muted">Messages stay between you and your parent or guardian.</small>
        </div>`;

  const tutorCards = tutorsAll.length
    ? `<div class="profile-tutor-grid">${tutorsAll.map((tutor) => `<article class="profile-tutor-card">
        <div class="tutor-card-head">${tutorAvatar(tutor)}<h3>${esc(tutor.name)}</h3>${verifiedBadge(tutor)}</div>
        <p class="muted">${esc(tutor.teachingFocus || 'Tutor')}${tutor.teachingLanguage ? ` · ${esc(tutor.teachingLanguage)}` : ''}</p>
        ${tutor.bio ? `<p class="profile-tutor-bio">${esc(tutor.bio)}</p>` : ''}
        <div class="profile-tutor-foot">${tutor.connected ? '<span class="pill">Connected</span>' : `<button type="button" class="profile-link-button" data-action="profile-connect-tutor" data-id="${esc(tutor.id)}">Ask to connect</button>`}</div>
      </article>`).join('')}</div>`
    : '<p class="muted">No tutors are listed yet. New tutors appear here as they join.</p>';

  const badgeTiles = badges.map((badge) => `<div class="profile-badge${badge.earned ? ' is-earned' : ''}"><span class="profile-badge-icon">${profileIcon(badge.icon, 18)}</span><strong>${esc(badge.title)}</strong><small>${esc(badge.copy)}</small></div>`).join('');

  const prefToggle = (key, title, description) => `<div class="profile-pref-row"><div><strong>${esc(title)}</strong><p>${esc(description)}</p></div><button type="button" class="family-toggle profile-toggle${preferences[key] ? ' is-on' : ''}" role="switch" aria-checked="${preferences[key] ? 'true' : 'false'}" aria-label="${esc(title)}" data-action="toggle-learner-preference" data-setting="${key}"><span></span></button></div>`;

  const deletionNote = deletionRequestedAt
    ? `<p class="profile-danger-note" role="status">${profileIcon('check', 15)} Your deletion request was sent on ${esc(dayLabel(deletionRequestedAt))}. Your parent or guardian can delete the profile from the family dashboard.</p>`
    : '';
  const deleteBody = isAdult
    ? `<p class="muted">Adult accounts delete from the account deletion page. You will be asked to sign in again.</p><div class="actions"><a class="profile-link-button profile-danger-link" href="/delete-account.html">Go to account deletion</a></div>`
    : `${deletionNote}<p class="muted">A child account is never deleted without a parent or guardian. Send a deletion request and your guardian can delete or pause this profile from the family dashboard.</p><div class="actions"><button type="button" class="primary profile-danger" data-action="request-account-deletion"${state.deleting ? ' disabled' : ''}>${state.deleting ? 'Sending request…' : deletionRequestedAt ? 'Send another request' : 'Request account deletion'}</button></div>`;

  const avatarUrl = learnerAvatarUrl();
  const avatarFace = avatarUrl
    ? `<img src="${esc(avatarUrl)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async" />`
    : esc(profileInitials(learner.name));
  return `<section class="profile-banner">
      <div class="profile-banner-main">
        <button type="button" class="profile-avatar-lg profile-avatar-edit" data-action="change-avatar" aria-label="Add or change your headshot" title="Add or change your headshot"${state.avatarSaving ? ' disabled' : ''}>
          ${avatarFace}
          <span class="profile-avatar-plus" aria-hidden="true">+</span>
        </button>
        <input type="file" id="profile-avatar-input" class="profile-avatar-input" accept="image/jpeg,image/png,image/webp" hidden />
        <div class="profile-banner-copy">
          <p class="eyebrow">My profile</p>
          <h1>${esc(learner.name || 'My Profile')}</h1>
          <p>Your account, your learning and the people who help you.</p>
          <div class="profile-tags">
            <span class="profile-tag">${esc(category)}</span>
            ${guardianLinked ? '<span class="profile-tag">Parent linked</span>' : ''}
            ${earnedCount ? `<span class="profile-tag">${earnedCount} badge${earnedCount === 1 ? '' : 's'}</span>` : ''}
          </div>
          <p class="profile-photo-hint">${state.avatarSaving ? 'Saving your headshot…' : (avatarUrl ? 'Tap your photo to change your headshot.' : 'Tap your photo to add your headshot.')}</p>
        </div>
      </div>
      <div class="profile-stats">
        ${stat('star', learner.points || 0, 'Practice points')}
        ${stat('flame', `${Number(learner.streak) || 0} day${Number(learner.streak) === 1 ? '' : 's'}`, 'Learning streak')}
        ${stat('book', progress.completedLessons || 0, 'Lessons completed')}
        ${stat('shield', verifiedCount, 'Verified tutors')}
      </div>
    </section>
    <div class="profile-columns">
      <section class="card">
        <h2>Account</h2>
        <div class="row"><span>Name</span><strong>${esc(learner.name || '—')}</strong></div>
        <div class="row"><span>Email</span><strong>${esc(learner.email || '—')}</strong></div>
        <div class="row"><span>Joined</span><strong>${esc(dayLabel(learner.joinedAt))}</strong></div>
        <div class="row"><span>Account type</span><strong>${esc(category)}</strong></div>
        <div class="row"><span>Guardian</span><strong>${guardianLinked ? 'Parent or guardian managed' : 'Not linked'}</strong></div>
      </section>
      <section class="card">
        <h2>My parent or guardian</h2>
        ${guardianLinked ? `<div class="profile-guardian">
            <span class="profile-guardian-avatar">${guardian.avatarUrl ? `<img src="${esc(guardian.avatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : esc(profileInitials(guardianName).slice(0, 1))}</span>
            <div><strong>${esc(guardianName)}</strong><small>${esc(guardian.email || 'Linked to your account')}</small></div>
          </div>
          <p class="muted">Your guardian sees your progress, approves tutor connections and can help with lessons and bookings.</p>
          <p class="profile-safety-note">${profileIcon('shield', 15)} Safety: a parent or guardian approves tutor connections and lessons for this account.</p>`
          : '<p class="muted">No parent or guardian is linked yet. Ask your parent to link your account from the family portal.</p>'}
      </section>
      <section class="card">
        <h2>Chat with my parent</h2>
        ${chatBody}
      </section>
      <section class="card" id="profile-settings">
        <h2>Settings</h2>
        <div class="profile-summary">
          <div><span class="eyebrow">Learning profile</span><strong>${esc(profileSummary.subject || 'Not set yet')}</strong><small>${esc(languageLabel)} · ${esc(levelLabel)}${(profileSummary.objectives || []).length ? ` · ${esc((profileSummary.objectives || []).join(', '))}` : ''}</small></div>
          <button type="button" class="profile-link-button" data-page="setup">Edit learning profile</button>
        </div>
        <div class="profile-prefs">
          ${prefToggle('lessonReminders', 'Lesson reminders', 'Remember upcoming lessons on this device.')}
          ${prefToggle('tutorMessages', 'Tutor message alerts', 'Show a note when a tutor replies.')}
          ${prefToggle('parentMessages', 'Parent message alerts', 'Show a note when your parent replies.')}
          ${prefToggle('weeklySummary', 'Weekly progress summary', 'Remind you to check your weekly progress.')}
        </div>
        <div class="actions">
          <a class="profile-link" href="/privacy">Privacy notice</a>
          <a class="profile-link" href="/child-safety">Safety centre</a>
          ${btn('Sign out', 'signout')}
        </div>
        <p class="profile-section-note">Preferences are saved to your Idilewa account.</p>
      </section>
      <section class="card">
        <h2>Badges and achievements</h2>
        <p class="muted">${earnedCount} of ${badges.length} badges earned from your real learning activity.</p>
        <div class="profile-badges">${badgeTiles}</div>
      </section>
      <section class="card profile-danger-card">
        <h2>Delete my account</h2>
        ${deleteBody}
      </section>
    </div>
    <section class="card profile-tutors-card">
      <div class="profile-card-head"><div><h2>Registered and badged tutors</h2><p class="muted">${tutorsAll.length} registered tutor${tutorsAll.length === 1 ? '' : 's'} · ${verifiedCount} verified and badged by Ìdíléwa.</p></div><button type="button" class="profile-link-button" data-page="directory">Find a tutor</button></div>
      ${tutorCards}
    </section>`;
}

async function sendFamilyMessage() {
  if (state.chatSending) return;
  const text = (el('family-chat-body')?.value || '').trim();
  if (!text) {
    toast('Write a short message first.');
    return;
  }
  state.chatDraft = text;
  state.chatSending = true;
  render();
  try {
    const token = await getSessionAccessToken();
    if (!token) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    const response = await fetch('/api/dashboard/child', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'send-family-message', body: text }),
    });
    const payload = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    if (!response.ok) throw new Error(payload.error || 'Your message could not be sent.');
    if (!state.data.familyChat || !Array.isArray(state.data.familyChat.messages)) {
      state.data.familyChat = { available: true, messages: [] };
    }
    if (payload.message) state.data.familyChat.messages.push(payload.message);
    state.chatDraft = '';
    toast(payload.notice || 'Message sent to your parent.');
  } catch (error) {
    toast(error instanceof Error ? error.message : 'Your message could not be sent.');
  } finally {
    state.chatSending = false;
    render();
  }
}

async function savePreference(key) {
  if (!key || !Object.hasOwn(DEFAULT_PREFERENCES, key) || state.preferenceSaving) return;
  const preferences = getPreferences();
  preferences[key] = !preferences[key];
  state.preferenceSaving = true;
  render();
  try {
    const token = await getSessionAccessToken();
    if (!token) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    const response = await fetch('/api/dashboard/child', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'save-preferences', preferences }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'Your preferences could not be saved.');
    state.data.preferences = payload.preferences || preferences;
    toast(payload.message || 'Your preferences were saved.');
  } catch (error) {
    toast(error instanceof Error ? error.message : 'Your preferences could not be saved.');
  } finally {
    state.preferenceSaving = false;
    render();
  }
}

async function requestAccountDeletion() {
  if (state.deleting) return;
  if (!window.confirm('Ask your parent or guardian to delete your Idilewa account? Your parent will decide.')) return;
  state.deleting = true;
  render();
  try {
    const token = await getSessionAccessToken();
    if (!token) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    const response = await fetch('/api/dashboard/child', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'request-account-deletion' }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'Your request could not be sent.');
    state.data.learner.accountDeletionRequestedAt = payload.requestedAt || new Date().toISOString();
    toast(payload.message || 'Your request was sent to your parent or guardian.');
  } catch (error) {
    toast(error instanceof Error ? error.message : 'Your request could not be sent.');
  } finally {
    state.deleting = false;
    render();
  }
}

async function prepareAvatarImage(file) {
  if (!(file instanceof File) || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size < 1 || file.size > 10 * 1024 * 1024) {
    throw new Error('Choose a JPG, PNG or WebP image no larger than 10 MB.');
  }
  const imageUrl = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('This image could not be opened. Choose a different picture.'));
      image.src = imageUrl;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('This image has no usable dimensions.');
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const scale = Math.min(1, 640 / side);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(side * scale));
    canvas.height = canvas.width;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser could not prepare this image.');
    const sourceX = Math.round((image.naturalWidth - side) / 2);
    const sourceY = Math.round((image.naturalHeight - side) * 0.3);
    context.drawImage(image, sourceX, sourceY, side, side, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.68, 0.54]) {
      let output = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
      if (output?.type !== 'image/webp') {
        output = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      }
      if (output && output.size <= 2 * 1024 * 1024) return output;
    }
    throw new Error('This image is still larger than 2 MB after resizing. Choose a simpler image.');
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

async function saveLearnerAvatar(file) {
  if (!file || state.avatarSaving) return;
  state.avatarSaving = true;
  render();
  try {
    const image = await prepareAvatarImage(file);
    const token = await getSessionAccessToken();
    if (!token) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    const uploadResponse = await fetch('/api/dashboard/child', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'avatar-upload-url', contentType: image.type, size: image.size }),
    });
    const uploadPayload = await uploadResponse.json().catch(() => ({}));
    if (!uploadResponse.ok) throw new Error(uploadPayload.error || 'Your photo could not be uploaded.');
    const { error: storageError } = await supabase.storage
      .from(uploadPayload.bucket || 'tutor-profile-media')
      .uploadToSignedUrl(uploadPayload.path, uploadPayload.token, image, { contentType: image.type });
    if (storageError) throw new Error('Your photo could not be uploaded. Try again.');
    const saveResponse = await fetch('/api/dashboard/child', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'save-avatar', path: uploadPayload.path }),
    });
    const savePayload = await saveResponse.json().catch(() => ({}));
    if (!saveResponse.ok) throw new Error(savePayload.error || 'Your photo could not be saved.');
    if (!state.data.learner || typeof state.data.learner !== 'object') state.data.learner = {};
    state.data.learner.avatarUrl = savePayload.avatarUrl || state.data.learner.avatarUrl || '';
    writeDashboardCache(state.user?.id || state.data?.learner?.id || '', state.data);
    toast(savePayload.message || 'Your headshot is saved.');
  } catch (error) {
    toast(error instanceof Error ? error.message : 'Your photo could not be saved.');
  } finally {
    state.avatarSaving = false;
    render();
  }
}

const PAGES = {
  overview: overviewPage,
  setup: setupPage,
  book: bookPage,
  tutors: tutorsPage,
  directory: directoryPage,
  requests: requestsPage,
  lessons: lessonsPage,
  classroom: classroomPage,
  progress: progressPage,
  profile: profilePage,
  homework: homeworkPage,
  assessments: assessmentsPage,
  messages: messagesPage,
};

function renderNav() {
  const counts = state.data?.requests?.filter((row) => row.status === 'pending').length || 0;
  el('side').innerHTML = `<button type="button" class="side-close" aria-label="Close navigation">✕ Close</button><a class="side-home" href="/"><span class="ico" aria-hidden="true">⌂</span><span class="lbl">Home</span></a><p class="eyebrow">Learner navigation</p>${NAV.map((item) => {
    const badge = item.id === 'requests' && counts ? ` · ${counts}` : '';
    return `<button type="button" data-page="${item.id}" class="${state.page === item.id ? 'active' : ''}"><span class="ico" aria-hidden="true">${item.icon}</span><span>${esc(item.label)}${esc(badge)}</span></button>`;
  }).join('')}`;
}

function render() {
  renderNav();
  if (state.loading && !state.data) {
    el('main').innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
    return;
  }
  if (state.error && !state.data) {
    el('main').innerHTML = `<div class="status error" role="alert">${esc(state.error)}</div>
      <div class="actions">${btn('Try again', 'refresh', '', 'primary')}</div>`;
    return;
  }
  const learner = state.data?.learner;
  if (learner) {
    el('identityName').textContent = learner.name || 'Learner';
    const identityAvatar = el('identityAvatar');
    if (identityAvatar) {
      const url = learnerAvatarUrl();
      identityAvatar.innerHTML = url
        ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async" />`
        : esc((learner.name || 'L').slice(0, 2).toUpperCase());
    }
    const category = state.data?.category === 'adult' ? 'Adult profile' : 'Child profile';
    el('identityRole').textContent = learner.guardianManaged ? `${category} · guardian managed` : category;
  }
  el('main').innerHTML = state.page === 'lesson-detail'
    ? lessonDetailPage(state.lessonId)
    : (PAGES[state.page] || overviewPage)();
}

function closeAccountMenu() {
  const menu = el('identityDropdown');
  const toggle = el('identityAvatar');
  if (menu) menu.hidden = true;
  if (toggle) toggle.setAttribute('aria-expanded', 'false');
}

function toggleAccountMenu() {
  const menu = el('identityDropdown');
  const toggle = el('identityAvatar');
  if (!menu || !toggle) return;
  const open = menu.hidden;
  menu.hidden = !open;
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function go(page, focus = '') {
  state.page = page;
  state.lessonId = null;
  if (location.hash !== `#${page}`) history.replaceState(null, '', `#${page}`);
  render();
  if (focus === 'settings') {
    const settings = el('profile-settings');
    if (settings) {
      settings.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openLesson(id) {
  state.page = 'lesson-detail';
  state.lessonId = id;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function sendTutorRequest(id) {
  if (state.sending) return;
  const message = document.getElementById('tutor-message')?.value?.trim() || '';
  state.sending = true;
  render();
  try {
    const token = await getSessionAccessToken();
    if (!token) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    const response = await fetch('/api/dashboard/child', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'request-tutor', educatorId: id, message }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    if (!response.ok) throw new Error(data.error || 'Your request could not be sent.');
    state.requestTutorId = null;
    toast(data.message || 'Request sent to your guardian.');
    await load();
    go('requests');
  } catch (error) {
    toast(error instanceof Error ? error.message : 'Your request could not be sent.');
  } finally {
    state.sending = false;
    render();
  }
}

function join(id) {
  const meeting = (state.data?.zoomMeetings || []).find((row) => row.id === id);
  if (!meeting || !canJoin(meeting)) return;
  const target = meeting.roomUrl || meeting.joinUrl;
  if (target) window.open(target, '_blank', 'noopener');
}

function toast(message) {
  const node = el('toast');
  if (!node) return;
  node.textContent = message;
  node.classList.remove('hidden');
  setTimeout(() => node.classList.add('hidden'), 3600);
}

function initializeFromData() {
  if (!state.initialized) {
    state.initialized = true;
    const hash = location.hash.replace('#', '');
    if (state.data?.learnerProfile?.complete === false && !PAGES[hash]) state.page = 'setup';
  }
}

async function load({ silent = false } = {}) {
  const hadData = Boolean(state.data);
  if (!hadData) {
    state.loading = true;
    state.error = '';
    render();
  }
  const previous = hadData ? JSON.stringify(state.data) : '';
  try {
    const token = await getSessionAccessToken();
    if (!token) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    const response = await fetch('/api/dashboard/child', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (response.status === 401 || response.status === 403) {
      location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    if (!response.ok) throw new Error('Your dashboard could not be loaded. Please try again.');
    const next = await response.json();
    const changed = !hadData || JSON.stringify(next) !== previous;
    state.data = next;
    state.error = '';
    writeDashboardCache(state.user?.id || state.data?.learner?.id || '', state.data);
    initializeFromData();
    if (changed || !silent) render();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Your dashboard could not be loaded.';
    if (!hadData) state.error = message;
    else if (!silent) toast(message);
  } finally {
    state.loading = false;
    if (!hadData) render();
  }
}

document.addEventListener('click', (event) => {
  const target = event.target.closest('[data-page],[data-action]');
  if (!target) return;
  if (target.dataset.page && !target.dataset.action) {
    closeAccountMenu();
    go(target.dataset.page, target.dataset.focus || '');
    if (window.matchMedia('(max-width:768px)').matches) {
      const side = document.getElementById('side');
      const backdrop = document.getElementById('sideBackdrop');
      const toggle = document.getElementById('sideToggle');
      side?.classList.remove('open');
      backdrop?.classList.remove('open');
      backdrop?.setAttribute('hidden', '');
      document.body.classList.remove('side-locked');
      toggle?.setAttribute('aria-expanded', 'false');
    }
    return;
  }
  switch (target.dataset.action) {
    case 'go': go(target.dataset.page || 'overview'); break;
    case 'open-lesson': openLesson(target.dataset.id); break;
    case 'join': join(target.dataset.id); break;
    case 'request-tutor':
      state.requestTutorId = target.dataset.id || null;
      render();
      break;
    case 'cancel-request':
      state.requestTutorId = null;
      render();
      break;
    case 'send-request': void sendTutorRequest(target.dataset.id || ''); break;
    case 'save-profile': void saveProfile(); break;
    case 'book-lesson': void saveBooking(); break;
    case 'send-message': void saveMessage(); break;
    case 'use-template': useTemplate(target.dataset.template); break;
    case 'send-family-message': void sendFamilyMessage(); break;
    case 'request-account-deletion': void requestAccountDeletion(); break;
    case 'toggle-learner-preference': void savePreference(target.dataset.setting || ''); break;
    case 'profile-connect-tutor':
      state.requestTutorId = target.dataset.id || null;
      go('directory');
      break;
    case 'refresh': void load(); break;
    case 'toggle-account-menu': toggleAccountMenu(); break;
    case 'change-avatar':
      if (!state.avatarSaving) el('profile-avatar-input')?.click();
      break;
    case 'signout':
      clearDashboardCache(state.user?.id || '');
      void supabase.auth.signOut().finally(() => location.replace(LOGIN));
      break;
    default: break;
  }
});

document.addEventListener('click', (event) => {
  if (!event.target.closest('.identity-menu')) closeAccountMenu();
});

document.addEventListener('change', (event) => {
  if (event.target?.id !== 'profile-avatar-input') return;
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) void saveLearnerAvatar(file);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeAccountMenu();
});

async function boot() {
  const { data } = await supabase.auth.getSession();
  if (!data?.session) {
    location.replace(`${LOGIN}?next=${encodeURIComponent(location.pathname)}`);
    return;
  }
  state.user = data.session.user;
  closeAccountMenu();
  const hash = location.hash.replace('#', '');
  if (PAGES[hash]) state.page = hash;
  const cached = readDashboardCache(state.user.id);
  if (cached) {
    state.data = cached;
    state.loading = false;
    initializeFromData();
    render();
  }
  await load({ silent: Boolean(cached) });
  setInterval(() => {
    if (['classroom', 'lessons', 'overview'].includes(state.page)) void load({ silent: true });
  }, 60_000);
}

void boot();
