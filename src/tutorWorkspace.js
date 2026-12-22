import {
  supabase,
  getSessionAccessToken,
  decideEducatorTeachingRequest,
  createEducatorZoomMeeting,
  updateEducatorProfile,
} from './supabaseClient.js';
import { installLayoutFixes } from './tutorLayoutFixes.js';
import { findApprovedLearner, renderFamilyCard, renderFamilyDetail } from './tutorFamilyLinks.js';

installLayoutFixes();

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LOGIN = '/tutor-login.html?next=' + encodeURIComponent('/educator-portal.html');
const LANGUAGES = [['yoruba', 'Yorùbá'], ['igbo', 'Igbo'], ['hausa', 'Hausa'], ['swahili', 'Kiswahili']];
const SECTIONS = [
  ['Overview', '⌂'], ['Connection Requests', '◎'], ['My Learners', '♧'], ['Registered Families', '♡'], ['Messages', '✉'],
  ['Lesson Calendar', '▦'], ['Live Classroom', '◉'], ['Lesson Planner', '▤'], ['Assessments', '▥'],
  ['Homework', '✎'], ['Earnings', '£'], ['Profile & Availability', '⚙'], ['Notifications', '♢'],
];
const AVAILABILITY_KEY = 'idilewa_tutor_availability_v1';

const state = {
  user: null,
  educator: {},
  learners: [],
  families: [],
  requests: [],
  teachingRequests: [],
  profile: { name: '', bio: '', teaching_focus: '', teaching_language: 'yoruba' },
  messages: [],
  messagesAvailable: true,
  meetings: [],
  feedback: [],
  feedbackAvailable: true,
  page: 'Overview',
  selected: '',
  bookingFor: '',
  familyId: '',
  loading: true,
  error: '',
  busy: false,
};

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function fmt(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function initials(name) {
  const parts = String(name || 'T').trim().split(/\s+/).slice(0, 2);
  return (parts.map((part) => part[0]).join('') || 'T').toUpperCase();
}

function personAvatar(name, url) {
  return url
    ? '<div class="avatar avatar-photo"><img src="' + esc(url) + '" alt="" aria-hidden="true" loading="lazy" referrerpolicy="no-referrer"></div>'
    : '<div class="avatar">' + esc(initials(name)) + '</div>';
}

function pill(text) {
  const tone = /pending|await|not sent|local/i.test(text) ? 'pending' : /declined|cancel|unavailable/i.test(text) ? 'neutral' : '';
  return '<span class="pill ' + tone + '">' + esc(text) + '</span>';
}

function hero(title, subtitle) {
  return '<div class="hero"><div class="eyebrow">Ìdíléwa · Tutor Workspace</div><h1>' + esc(title) + '</h1><p>' + esc(subtitle) + '</p></div>';
}

function empty(message) {
  return '<p class="empty">' + esc(message) + '</p>';
}

function card(title, body) {
  return '<section class="card"><h3>' + esc(title) + '</h3>' + body + '</section>';
}

function btn(label, action, id, tone) {
  return '<button type="button" class="' + (tone || '') + '" data-action="' + action + '" data-id="' + esc(id || '') + '">' + esc(label) + '</button>';
}

function metric(label, value) {
  return '<div class="metric"><span class="muted">' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>';
}

function meetings() {
  const fromLearners = state.learners.filter((learner) => learner.zoom).map((learner) => ({
    key: learner.teachingRequestId || learner.connectionId,
    learner: learner.name,
    join: learner.zoom.join_url,
    start: learner.zoom.start_url,
    password: learner.zoom.password,
    when: null,
  }));
  const fromTeaching = state.teachingRequests
    .filter((item) => item.zoomMeeting && !fromLearners.some((meeting) => meeting.key === item.id))
    .map((item) => ({
      key: item.id,
      learner: '',
      join: item.zoomMeeting.join_url,
      start: item.zoomMeeting.start_url,
      password: item.zoomMeeting.password,
      when: item.decidedAt,
    }));
  return [...fromLearners, ...fromTeaching];
}

function renderSidebar() {
  $('side').innerHTML = '<button type="button" class="side-close" aria-label="Close Navigation">✕ Close</button><a class="side-home" href="/?visit=home"><span class="ico" aria-hidden="true">⌂</span><span class="lbl">Home</span></a><div class="eyebrow">Tutor Navigation</div>' + SECTIONS.map(([name, icon]) => {
    const count = name === 'Connection Requests' && state.requests.length
      ? '<span class="cnt">' + state.requests.length + '</span>'
      : '';
    const active = state.page === name ? 'active' : '';
    return '<button type="button" data-action="nav" data-id="' + esc(name) + '" class="' + active + '">'
      + '<span class="ico" aria-hidden="true">' + icon + '</span>'
      + '<span class="lbl">' + esc(name) + '</span>' + count + '</button>';
  }).join('');
}

function renderIdentity() {
  const name = state.profile.name || state.educator.name || state.user?.email || 'Tutor';
  $('identityName').textContent = name;
  const avatar = $('identityAvatar');
  if (avatar) {
    const url = typeof state.educator?.avatarUrl === 'string' ? state.educator.avatarUrl : '';
    avatar.textContent = url ? '' : initials(name);
    avatar.innerHTML = url ? '<img src="' + esc(url) + '" alt="" aria-hidden="true" referrerpolicy="no-referrer">' : esc(initials(name));
    avatar.classList.toggle('avatar-photo', Boolean(url));
  }
  $('identityRole').textContent = 'Approved Tutor';
}

function overview() {
  const totalLessons = state.learners.reduce((sum, learner) => sum + learner.completedLessons, 0);
  const scores = state.learners.map((learner) => learner.voiceScore).filter((value) => typeof value === 'number');
  const average = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) + '%' : '—';
  const next = meetings().slice().sort((a, b) => String(a.when || '').localeCompare(String(b.when || '')))[0];
  return hero('Welcome, ' + (state.profile.name || state.educator.name || 'Tutor'), 'Manage Your Learners, Lessons And Teaching Activity.')
    + '<div class="grid">'
    + '<div class="card stat"><strong>' + state.learners.length + '</strong><small>Approved Learners</small></div>'
    + '<div class="card stat"><strong>' + state.requests.length + '</strong><small>Connection Requests</small></div>'
    + '<div class="card stat"><strong>' + totalLessons + '</strong><small>Completed Lessons</small></div>'
    + '<div class="card stat"><strong>' + average + '</strong><small>Average Voice Score</small></div>'
    + '</div>'
    + card('Next Lesson', next
      ? '<p><strong>' + esc(next.learner || 'Learner') + '</strong></p><p class="muted">' + esc(next.when ? fmt(next.when) : 'Scheduled Lesson') + '</p><div class="actions">' + btn('Open Classroom', 'nav', 'Live Classroom', 'primary') + '</div>'
      : '<p class="muted">No Zoom Lessons Have Been Created Yet. Book A Lesson From My Learners.</p><div class="actions">' + btn('Go To My Learners', 'nav', 'My Learners') + '</div>')
    + card('Tutor Actions', '<div class="actions">' + btn('Review Requests', 'nav', 'Connection Requests') + btn('Open Calendar', 'nav', 'Lesson Calendar') + btn('Refresh Data', 'refresh') + '</div>');
}

function requestsPage() {
  if (!state.requests.length) {
    return hero('Connection Requests', 'Review Incoming Requests And Decide Who To Teach.')
      + card('No Pending Requests', '<p class="muted">When A Family Selects You As A Tutor, The Request Appears Here.</p>');
  }
  return hero('Connection Requests', 'Review Incoming Requests And Decide Who To Teach.')
    + '<div class="grid">' + state.requests.map((request) => card(request.learner || 'Learner',
      '<div class="person"><div class="avatar">' + esc(initials(request.learner)) + '</div><div>' + pill('Pending') + '<br><small>Requested ' + esc(fmt(request.requestedAt)) + '</small></div></div>'
      + '<p class="notice">A Parent Or Guardian Must Approve This Connection Before Any Learner Details Are Shared.</p>'
      + '<div class="actions">' + btn('Accept Request', 'accept', request.id, 'primary') + btn('Decline', 'decline', request.id, 'danger') + '</div>',
    )).join('') + '</div>';
}

function learnersPage() {
  if (!state.learners.length) {
    return hero('My Learners', 'Your Approved Teaching Relationships.')
      + card('No Approved Learners Yet', '<p class="muted">Learners Appear Here After A Parent Or Guardian Approves Your Connection.</p>');
  }
  return hero('My Learners', 'Your Approved Teaching Relationships. Each Learner Has An Individual Record.')
    + '<div class="grid">' + state.learners.map((learner) => card(learner.name,
      '<div class="person">' + personAvatar(learner.name, learner.avatarUrl) + '<div>' + pill('Approved') + '<br><small>Parent-Approved Learner</small></div></div>'
      + (learner.bio ? '<p class="muted learner-bio">' + esc(learner.bio) + '</p>' : '')
      + metric('Completed Lessons', learner.completedLessons)
      + metric('Coding Sessions', learner.codingSessions)
      + metric('Voice Practices', learner.voicePractices)
      + metric('Average Voice Score', typeof learner.voiceScore === 'number' ? learner.voiceScore + '%' : '—')
      + (learner.parentName ? '<div class="guardian-row">' + personAvatar(learner.parentName, learner.parentAvatarUrl) + '<div><small>Guardian</small><strong>' + esc(learner.parentName) + '</strong>' + (learner.parentBio ? '<p class="muted">' + esc(learner.parentBio) + '</p>' : '') + '</div></div>' : '')
      + '<div class="actions">' + btn('Book Lesson', 'book', learner.childId, 'primary') + btn('View Progress', 'progress', learner.childId) + '</div>',
    )).join('') + '</div>';
}

function familiesPage() {
  const families = Array.isArray(state.families) ? state.families : [];
  if (!families.length) {
    return hero('Registered Families', 'Families Who Have Joined Ìdíléwa.')
      + card('No Families Yet', '<p class="muted">When A Parent Joins And Adds A Learner, Their Family Appears Here.</p>');
  }
  return hero('Registered Families', 'Families Who Have Joined Ìdíléwa. Open A Family, Then A Learner, To Arrange Lessons With Their Guardian.')
    + '<div class="grid">' + families.map((family) => renderFamilyCard(family, state.learners)).join('') + '</div>';
}

function familyPage() {
  const family = (Array.isArray(state.families) ? state.families : [])
    .find((item) => String(item.id) === String(state.familyId));
  if (!family) {
    return hero('Registered Families', 'Choose A Family To Open.')
      + card('Family Not Found', '<p class="muted">That Family Is No Longer Listed. Refresh The Workspace To Load The Latest Families.</p>')
      + '<div class="actions">' + btn('Back To Families', 'nav', 'Registered Families') + btn('Refresh', 'refresh', '', 'primary') + '</div>';
  }
  return hero(family.name, 'Registered Family. Arrange Lessons With The Guardian To Teach Their Learner.')
    + renderFamilyDetail(family, state.learners)
    + '<div class="actions">' + btn('Back To Families', 'nav', 'Registered Families') + '</div>';
}

function progressPage() {
  const learner = state.learners.find((item) => item.childId === state.selected);
  if (!learner) return hero('Learner Progress', 'Select An Approved Learner.') + empty('No Learner Selected.');
  return hero(learner.name + ' · Progress', 'Live Learning Record From Supabase.')
    + card('Learning Record',
      metric('Completed Lessons', learner.completedLessons)
      + metric('Coding Sessions', learner.codingSessions)
      + metric('Voice Practices', learner.voicePractices)
      + metric('Average Voice Score', typeof learner.voiceScore === 'number' ? learner.voiceScore + '%' : '—')
      + metric('Learning Streak', learner.streak + ' day' + (learner.streak === 1 ? '' : 's'))
      + (learner.bio ? '<p class="muted" style="margin-top:12px">' + esc(learner.bio) + '</p>' : ''),
    )
    + '<div class="actions">' + btn('Back To Learners', 'nav', 'My Learners') + btn('Book A Lesson', 'book', learner.childId, 'primary') + '</div>';
}

function bookingPage() {
  const learner = state.learners.find((item) => item.childId === state.bookingFor);
  if (!learner) return hero('Book A Lesson', 'Choose An Approved Learner.') + empty('No Learner Selected.');
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  return hero('Book A Lesson', 'Create a Zoom lesson for ' + learner.name + '. The Family Receives The Invitation By Email.')
    + '<section class="card"><form id="bookingForm" data-child="' + esc(learner.childId) + '">'
    + '<div class="field"><label for="bookTopic">Lesson Topic</label><input id="bookTopic" name="topic" maxlength="120" required value="Conversation practice"></div>'
    + '<div class="field"><label for="bookDate">Date</label><input id="bookDate" name="date" type="date" required value="' + tomorrow + '"></div>'
    + '<div class="field"><label for="bookTime">Start Time</label><input id="bookTime" name="time" type="time" required value="17:00"></div>'
    + '<div class="field"><label for="bookDuration">Duration</label><select id="bookDuration" name="duration"><option value="30">30 Minutes</option><option value="45">45 Minutes</option><option value="60">60 Minutes</option><option value="15">15 Minutes</option></select></div>'
    + '<div class="field"><label for="bookDetails">What Will You Teach?</label><textarea id="bookDetails" name="details" rows="3" maxlength="800" required>Greetings, Pronunciation And Conversation Practice.</textarea></div>'
    + '<div class="actions"><button type="submit" class="primary">Create Zoom Lesson And Email Family</button>' + btn('Cancel', 'nav', 'My Learners') + '</div>'
    + '<p class="muted" style="margin-top:10px">A Zoom Meeting Is Created In Your Connected Account. The Parent, Learner And You Receive The Invitation.</p>'
    + '</form></section>';
}

function calendarPage() {
  const list = meetings();
  if (!list.length) {
    return hero('Lesson Calendar', 'Your Scheduled Zoom Lessons.')
      + card('No Lessons Scheduled', '<p class="muted">Book A Lesson From My Learners To Create Your First Zoom Meeting.</p>');
  }
  return hero('Lesson Calendar', 'Your Scheduled Zoom Lessons.')
    + card('Scheduled Lessons', list.map((meeting) => '<div class="row"><div><strong>' + esc(meeting.learner || 'Learner') + '</strong><br><small>' + esc(meeting.when ? fmt(meeting.when) : 'Scheduled') + '</small></div>' + pill('Confirmed') + '</div>').join(''));
}

function classroomPage() {
  const list = meetings().filter((meeting) => meeting.start || meeting.join);
  if (!list.length) {
    return hero('Live Classroom', 'Start Or Join Your Zoom Lessons.')
      + card('No Meetings Available', '<p class="muted">Create A Lesson First. Your Host Link Appears Here Once Zoom Confirms The Meeting.</p>');
  }
  return hero('Live Classroom', 'Start Or Join Your Zoom Lessons.')
    + '<div class="grid">' + list.map((meeting) => card(meeting.learner || 'Zoom Lesson',
      '<p class="muted">' + esc(meeting.when ? fmt(meeting.when) : 'Scheduled Lesson') + '</p>'
      + (meeting.password ? '<p><small>Passcode</small> ' + esc(meeting.password) + '</p>' : '')
      + '<div class="actions">'
      + (meeting.start ? '<a class="primary" style="display:inline-block;padding:9px 14px;border-radius:11px;text-decoration:none;font-weight:700" href="' + esc(meeting.start) + '" target="_blank" rel="noopener noreferrer">Start as host</a>' : '')
      + (meeting.join ? '<a style="display:inline-block;padding:9px 14px;border-radius:11px;border:1px solid var(--line);text-decoration:none;font-weight:700" href="' + esc(meeting.join) + '" target="_blank" rel="noopener noreferrer">Open join link</a>' : '')
      + '</div>',
    )).join('') + '</div>';
}

function unavailable(title, note) {
  return hero(title, note)
    + card('Not Available Yet', '<p class="muted">' + esc(note) + ' This Section Needs A Database Table And API Before It Can Show Live Data, So It Stays Empty Rather Than Displaying Sample Content.</p>');
}

function profilePage() {
  let availability = { days: [], start: '16:00', end: '18:00' };
  try {
    availability = { ...availability, ...JSON.parse(localStorage.getItem(AVAILABILITY_KEY) || '{}') };
  } catch {
    availability = { days: [], start: '16:00', end: '18:00' };
  }
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return hero('Profile & Availability', 'Your Educator Profile Is Stored In Supabase.')
    + '<section class="card"><form id="profileForm">'
    + '<div class="field"><label for="profileName">Full Name</label><input id="profileName" name="name" maxlength="60" required value="' + esc(state.profile.name) + '"></div>'
    + '<div class="field"><label>Email</label><input value="' + esc(state.user?.email || '') + '" readonly></div>'
    + '<div class="field"><label for="profileBio">Teaching Introduction</label><textarea id="profileBio" name="bio" rows="4" maxlength="500">' + esc(state.profile.bio) + '</textarea></div>'
    + '<div class="field"><label for="profileFocus">Teaching Focus</label><textarea id="profileFocus" name="teaching_focus" rows="2" maxlength="240">' + esc(state.profile.teaching_focus) + '</textarea></div>'
    + '<div class="field"><label for="profileLanguage">Primary Teaching Language</label><select id="profileLanguage" name="teaching_language">'
    + LANGUAGES.map(([value, label]) => '<option value="' + value + '"' + (state.profile.teaching_language === value ? ' selected' : '') + '>' + label + '</option>').join('')
    + '</select></div>'
    + '<div class="actions"><button type="submit" class="primary">Save Profile</button></div>'
    + '</form></section>'
    + '<section class="card"><h3>Weekly Availability</h3><p class="muted">Saved On This Device. It Is Not Yet Shared With Families.</p>'
    + '<form id="availabilityForm"><div class="actions">'
    + days.map((day) => '<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="days" value="' + day + '"' + (availability.days?.includes(day) ? ' checked' : '') + '>' + day + '</label>').join('')
    + '</div>'
    + '<div class="field"><label for="availStart">Available From</label><input id="availStart" type="time" name="start" value="' + esc(availability.start) + '"></div>'
    + '<div class="field"><label for="availEnd">Available Until</label><input id="availEnd" type="time" name="end" value="' + esc(availability.end) + '"></div>'
    + '<div class="actions"><button type="submit">Save Availability</button></div></form></section>';
}

function homeworkPage() {
  if (state.feedbackAvailable === false) {
    return hero('Homework', 'Lesson Feedback')
      + '<section class="card"><h2>Feedback Is Not Open Yet</h2><p class="muted">Lesson Feedback Needs One Database Update Before It Can Be Saved. Your Learners, Lessons And Calendar All Still Work.</p></section>';
  }
  const open = (state.meetings || []).filter((meeting) => meeting.canGiveFeedback);
  const saved = state.feedback || [];
  const form = open.length
    ? '<form id="feedbackForm" class="card">'
      + '<h2>Record A Lesson</h2>'
      + '<label class="field"><span>Lesson</span><select name="meetingId">'
      + open.map((meeting) => '<option value="' + esc(meeting.id) + '">' + esc(meeting.topic || 'Lesson') + (meeting.learnerName ? ' · ' + esc(meeting.learnerName) : '') + ' · ' + esc(fmt(meeting.startsAt)) + '</option>').join('')
      + '</select></label>'
      + '<label class="field"><span>Attendance</span><select name="attendance"><option value="attended">Attended</option><option value="late">Late</option><option value="missed">Missed</option></select></label>'
      + '<label class="field"><span>How It Went</span><textarea name="summary" rows="3" maxlength="1000" required placeholder="What the learner did well, and what to work on."></textarea></label>'
      + '<label class="field"><span>Next Steps</span><textarea name="nextSteps" rows="2" maxlength="1000" placeholder="Optional"></textarea></label>'
      + '<label class="field"><span>Homework Title</span><input name="homeworkTitle" maxlength="120" placeholder="Optional"></label>'
      + '<label class="field"><span>Homework</span><textarea name="homeworkBody" rows="3" maxlength="1000" placeholder="Optional"></textarea></label>'
      + '<label class="field"><span>Homework Due</span><input type="date" name="homeworkDue"></label>'
      + '<button type="submit">Save Feedback</button>'
      + '</form>'
    : '<section class="card"><h2>No Lessons To Record Yet</h2><p class="muted">Feedback Opens Once A Lesson Has Started.</p></section>';
  const list = saved.length
    ? '<div class="grid">' + saved.map((item) => '<section class="card">'
      + '<h2>' + esc(fmt(item.createdAt)) + ' · ' + esc(item.attendance) + '</h2>'
      + '<p>' + esc(item.summary) + '</p>'
      + (item.nextSteps ? '<p class="muted"><small>Next: ' + esc(item.nextSteps) + '</small></p>' : '')
      + (item.hasHomework ? '<p class="muted"><small>Homework: ' + esc(item.homeworkTitle || item.homeworkBody) + '</small></p>' : '')
      + '</section>').join('') + '</div>'
    : '<p class="muted">No Feedback Recorded Yet.</p>';
  return hero('Homework', 'Lesson Feedback')
    + form
    + '<h2>Recorded Feedback</h2>'
    + list;
}

function messagesPage() {
  if (state.messagesAvailable === false) {
    return hero('Messages', 'Messages')
      + '<section class="card"><h2>Messaging Is Not Open Yet</h2><p class="muted">Messaging Needs One Database Update Before Learners Can Reach You. Your Learners, Lessons And Calendar All Still Work.</p></section>';
  }
  const messages = state.messages || [];
  if (!messages.length) {
    return hero('Messages', 'Messages')
      + '<section class="card"><h2>No Messages Yet</h2><p class="muted">Messages Learners Send You Appear Here Once A Guardian Approves Them, Or Straight Away For Adult Learners.</p></section>';
  }
  const rows = messages.map((message) => '<section class="card">'
    + '<h2>' + esc(message.learner) + ' · ' + esc(String(message.topic || 'message')) + '</h2>'
    + '<p class="muted">' + esc(fmt(message.createdAt)) + '</p>'
    + '<p>' + esc(message.body) + '</p>'
    + '</section>').join('');
  return hero('Messages', 'Messages')
    + '<p class="muted">Every Message Here Has Already Passed The Guardian Gate For Child Learners.</p>'
    + '<div class="grid">' + rows + '</div>';
}

function notificationsPage() {
  return hero('Notifications', 'Requests And Decisions That Need Your Attention.')
    + card('Pending Connection Requests', state.requests.length
      ? state.requests.map((request) => '<div class="row"><div><strong>' + esc(request.learner) + '</strong><br><small>' + esc(fmt(request.requestedAt)) + '</small></div>' + btn('Review', 'nav', 'Connection Requests') + '</div>').join('')
      : '<p class="muted">No Pending Requests.</p>');
}

function renderMain() {
  if (state.loading) {
    $('main').innerHTML = '<div class="grid"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>';
    return;
  }
  if (state.error) {
    $('main').innerHTML = '<div class="status error" role="alert"><strong>Your Workspace Could Not Load.</strong><p>' + esc(state.error) + '</p><div class="actions">' + btn('Try Again', 'refresh', '', 'primary') + '</div></div>';
    return;
  }
  const pages = {
    Overview: overview,
    'Connection Requests': requestsPage,
    'My Learners': learnersPage,
    'Registered Families': familiesPage,
    Messages: () => unavailable('Messages', 'Tutor Messaging Is Not Enabled Yet.'),
    'Lesson Calendar': calendarPage,
    'Live Classroom': classroomPage,
    'Lesson Planner': () => unavailable('Lesson Planner', 'Lesson Planning Is Not Enabled Yet.'),
    Messages: messagesPage,
    Assessments: () => unavailable('Assessments', 'Assessments Are Not Enabled Yet.'),
    Homework: homeworkPage,
    Earnings: () => unavailable('Earnings', 'Payouts And Commission Reporting Are Not Enabled Yet.'),
    'Profile & Availability': profilePage,
    Notifications: notificationsPage,
  };
  if (state.page === 'Family') {
    $('main').innerHTML = familyPage();
    return;
  }
  if (state.page === 'Learner Progress') {
    $('main').innerHTML = progressPage();
    return;
  }
  if (state.page === 'Booking') {
    $('main').innerHTML = bookingPage();
    return;
  }
  $('main').innerHTML = (pages[state.page] || overview)();
}

function render() {
  renderSidebar();
  renderIdentity();
  renderMain();
}

async function loadDashboard() {
  state.loading = true;
  state.error = '';
  render();
  try {
    const token = await getSessionAccessToken();
    const response = await fetch('/api/dashboard/educator', {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    });
    if (response.status === 401) {
      location.replace(LOGIN);
      return;
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error || 'Your Tutor Workspace Could Not Be Loaded.');
    state.educator = data.educator || {};
    state.messages = Array.isArray(data.messages) ? data.messages : [];
    state.messagesAvailable = data.messagesAvailable !== false;
    state.meetings = Array.isArray(data.meetings) ? data.meetings : [];
    state.feedback = Array.isArray(data.feedback) ? data.feedback : [];
    state.feedbackAvailable = data.feedbackAvailable !== false;
    const analytics = Array.isArray(data.learners) ? data.learners : [];
    const byId = new Map(analytics.map((item) => [item.id, item]));
    const requests = Array.isArray(data.requests) ? data.requests : [];
    state.learners = requests.filter((request) => request.status === 'approved').map((request) => {
      const extra = byId.get(request.childId) || {};
      return {
        connectionId: request.id,
        childId: request.childId,
        name: request.learner || extra.name || 'Learner',
        completedLessons: Number(request.completedLessons) || 0,
        codingSessions: Number(request.codingSessions) || 0,
        voicePractices: Number(request.voicePractices) || 0,
        voiceScore: typeof request.averageVoiceScore === 'number' ? request.averageVoiceScore : null,
        streak: Number(extra.streak) || 0,
        bio: extra.bio || '',
        avatarUrl: extra.avatarUrl || null,
        parentName: extra.parentName || '',
        parentBio: extra.parentBio || '',
        parentAvatarUrl: extra.parentAvatarUrl || null,
        zoom: request.zoomMeeting || null,
        teachingRequestId: request.teachingRequestId || null,
      };
    });
    state.requests = requests.filter((request) => request.status === 'pending' && !request.teachingDecision);
    state.teachingRequests = Array.isArray(data.teachingRequests) ? data.teachingRequests : [];
    state.families = Array.isArray(data.families) ? data.families : [];
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Your Tutor Workspace Could Not Be Loaded.';
  } finally {
    state.loading = false;
    render();
  }
}

async function decide(id, decision) {
  if (state.busy) return;
  if (decision === 'reject' && !confirm('Decline This Request?')) return;
  state.busy = true;
  try {
    await decideEducatorTeachingRequest(id, decision);
    toast(decision === 'accept' ? 'Request Accepted.' : 'Request Declined.');
    await loadDashboard();
  } catch (error) {
    toast(error instanceof Error ? error.message : 'The Request Could Not Be Updated.');
  } finally {
    state.busy = false;
  }
}

document.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  const id = target.dataset.id || '';
  if (action === 'nav') {
    state.page = id;
    render();
    window.scrollTo(0, 0);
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
  if (action === 'refresh') {
    void loadDashboard();
    return;
  }
  if (action === 'signout') {
    void supabase.auth.signOut().finally(() => location.replace('/tutor-login.html'));
    return;
  }
  if (action === 'accept') {
    void decide(id, 'accept');
    return;
  }
  if (action === 'decline') {
    void decide(id, 'reject');
    return;
  }
  if (action === 'family') {
    state.familyId = id;
    state.page = 'Family';
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (action === 'family-learner') {
    const learnerName = target.dataset.name || '';
    const approved = findApprovedLearner(state.learners, learnerName);
    if (approved) {
      state.selected = approved.childId;
      state.page = 'Learner Progress';
      render();
      window.scrollTo(0, 0);
      return;
    }
    state.familyId = id;
    state.page = 'Family';
    render();
    window.scrollTo(0, 0);
    toast(learnerName + ' has not been approved for lessons yet. Ask the guardian to approve your connection.');
    return;
  }
  if (action === 'family-approve-help') {
    const learnerName = target.dataset.name || 'This Learner';
    toast('Send ' + learnerName + '\u2019s guardian a connection request from Connection Requests, then arrange the lesson once it is approved.');
    state.page = 'Connection Requests';
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (action === 'book') {
    state.bookingFor = id;
    state.page = 'Booking';
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (action === 'progress') {
    state.selected = id;
    state.page = 'Learner Progress';
    render();
    window.scrollTo(0, 0);
  }
});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (form.id === 'bookingForm') {
    event.preventDefault();
    if (state.busy) return;
    const data = new FormData(form);
    const start = new Date(String(data.get('date')) + 'T' + String(data.get('time')));
    if (!Number.isFinite(start.getTime()) || start.getTime() < Date.now()) {
      toast('Choose A Start Time In The Future.');
      return;
    }
    state.busy = true;
    const submit = form.querySelector('button[type="submit"]');
    if (submit) {
      submit.disabled = true;
      submit.textContent = 'Creating Lesson…';
    }
    try {
      await createEducatorZoomMeeting({
        childId: form.dataset.child,
        startAt: start.toISOString(),
        durationMinutes: Number(data.get('duration')),
        topic: String(data.get('topic') || 'Idilewa Lesson'),
        details: String(data.get('details') || ''),
      });
      toast('Zoom Lesson Created And The Invitation Emailed To The Family.');
      state.page = 'Lesson Calendar';
      await loadDashboard();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'The Lesson Could Not Be Created.');
    } finally {
      state.busy = false;
      if (submit) {
        submit.disabled = false;
        submit.textContent = 'Create Zoom Lesson And Email Family';
      }
    }
    return;
  }
  if (form.id === 'feedbackForm') {
    event.preventDefault();
    if (state.busy) return;
    const data = new FormData(form);
    const submit = form.querySelector('button[type="submit"]');
    state.busy = true;
    if (submit) {
      submit.disabled = true;
      submit.textContent = 'Saving…';
    }
    try {
      const token = await getSessionAccessToken();
      const response = await fetch('/api/dashboard/educator', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit-feedback',
          meetingId: String(data.get('meetingId') || ''),
          feedback: {
            attendance: String(data.get('attendance') || 'attended'),
            summary: String(data.get('summary') || ''),
            nextSteps: String(data.get('nextSteps') || ''),
            homeworkTitle: String(data.get('homeworkTitle') || ''),
            homeworkBody: String(data.get('homeworkBody') || ''),
            homeworkDue: String(data.get('homeworkDue') || ''),
          },
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || 'That Feedback Could Not Be Saved.');
      toast(payload?.message || 'Feedback Saved.');
      await loadDashboard();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'That Feedback Could Not Be Saved.');
    } finally {
      state.busy = false;
      if (submit) {
        submit.disabled = false;
        submit.textContent = 'Save Feedback';
      }
    }
    return;
  }
  if (form.id === 'profileForm') {
    event.preventDefault();
    if (state.busy) return;
    const data = new FormData(form);
    const next = {
      name: String(data.get('name') || '').trim(),
      bio: String(data.get('bio') || ''),
      teaching_focus: String(data.get('teaching_focus') || ''),
      teaching_language: String(data.get('teaching_language') || 'yoruba'),
    };
    state.busy = true;
    try {
      await updateEducatorProfile(next, { expectedUserId: state.user.id });
      state.profile = next;
      toast('Profile Saved.');
      render();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Your Profile Could Not Be Saved.');
    } finally {
      state.busy = false;
    }
    return;
  }
  if (form.id === 'availabilityForm') {
    event.preventDefault();
    const data = new FormData(form);
    const payload = {
      days: data.getAll('days').map(String),
      start: String(data.get('start') || '16:00'),
      end: String(data.get('end') || '18:00'),
    };
    try {
      localStorage.setItem(AVAILABILITY_KEY, JSON.stringify(payload));
      toast('Availability Saved On This Device.');
    } catch {
      toast('Availability Could Not Be Saved In This Browser.');
    }
  }
});

async function boot() {
  const { data } = await supabase.auth.getSession();
  if (!data?.session) {
    location.replace(LOGIN);
    return;
  }
  state.user = data.session.user;
  try {
    const { data: profile } = await supabase.from('profiles')
      .select('name,bio,teaching_focus,teaching_language')
      .eq('id', state.user.id)
      .maybeSingle();
    if (profile) {
      state.profile = {
        name: profile.name || '',
        bio: profile.bio || '',
        teaching_focus: profile.teaching_focus || '',
        teaching_language: profile.teaching_language || 'yoruba',
      };
    }
  } catch {
    // Profile details are optional; the dashboard data still loads.
  }
  await loadDashboard();
}

render();
void boot();
