import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { LAYOUT_FIX_CSS, mapTutorDashboard } from '../src/tutorLiveData.js';

const bridge = await readFile(new URL('../src/tutorLiveData.js', import.meta.url), 'utf8');
const page = await readFile(new URL('../educator-portal.html', import.meta.url), 'utf8');
const modulePage = await readFile(new URL('../tutor-workspace.html', import.meta.url), 'utf8');
const workspaceSource = await readFile(new URL('../src/tutorWorkspace.js', import.meta.url), 'utf8');
const layoutFixSource = await readFile(new URL('../src/tutorLayoutFixes.js', import.meta.url), 'utf8');

const payload = {
  educator: { name: 'Tutor Bisi' },
  requests: [
    { id: 'c1', childId: 'k1', learner: 'Kemi', status: 'approved', completedLessons: 12 },
    { id: 'c2', childId: 'k2', learner: 'Dara', status: 'pending', completedLessons: 0 },
    { id: 'c3', childId: 'k3', learner: 'Seyi', status: 'declined', completedLessons: 4 },
  ],
  learners: [{ id: 'k1', name: 'Kemi', completedLessons: 12, subject: 'Yorùbá' }],
  meetings: [
    { id: 'm1', topic: 'Greetings', startsAt: '2026-12-20T17:00:00.000Z', durationMinutes: 60, learnerName: 'Kemi', startedAt: null, endedAt: null },
    { id: 'm2', topic: 'Numbers', startsAt: '2026-12-10T15:30:00.000Z', durationMinutes: 45, learnerName: 'Kemi', startedAt: '2026-12-10T15:30:00.000Z', endedAt: '2026-12-10T16:15:00.000Z' },
    { id: 'm3', topic: 'Orphan', startsAt: '2026-12-21T10:00:00.000Z', durationMinutes: 30, learnerName: 'Nobody', startedAt: null, endedAt: null },
  ],
  feedback: [
    { id: 'f1', meetingId: 'm2', attendance: 'attended', summary: 'Good work', hasHomework: true, createdAt: '2026-12-10T16:20:00.000Z' },
    { id: 'f2', meetingId: 'm3', attendance: 'missed', hasHomework: false, createdAt: '2026-12-21T10:30:00.000Z' },
  ],
  messages: [
    { id: 'g1', learnerId: 'k1', learner: 'Kemi', topic: 'Booking', body: 'Can we meet on Friday?', createdAt: '2026-12-15T09:00:00.000Z' },
    { id: 'g2', learnerId: 'unknown', learner: 'Nobody', topic: 'Hello', body: 'Unmatched', createdAt: '2026-12-15T09:00:00.000Z' },
  ],
};

const state = mapTutorDashboard(payload);

test('live learners come from approved and pending connections only', () => {
  assert.deepEqual(state.learners.map((l) => l.name), ['Kemi', 'Dara']);
  assert.equal(state.learners[0].status, 'Approved');
  assert.equal(state.learners[1].status, 'Pending');
  assert.equal(state.learners[0].connectionId, 'c1');
  assert.equal(state.learners[0].type, 'Child');
  assert.equal(state.learners[0].progress, 100);
  assert.equal(state.learners[0].level, 'Elementary');
});

test('live lessons map to bookings and orphan meetings are dropped', () => {
  assert.equal(state.bookings.length, 2);
  assert.deepEqual(state.bookings[0], {
    id: 'm1', learner: 'k1', date: '2026-12-20', time: '17:00', zone: 'UTC',
    duration: 60, price: 0, goal: 'Greetings', status: 'Confirmed', invite: 'Approved',
  });
  assert.equal(state.bookings[1].status, 'Completed');
  assert.equal(state.bookings[1].duration, 45);
});

test('lesson feedback becomes real learner history', () => {
  assert.equal(state.history.k1.length, 1);
  assert.deepEqual(state.history.k1[0], {
    date: '2026-12-10', topic: 'Numbers', score: null, homework: 'Assigned', attendance: 'Attended',
  });
});

test('inbox messages attach to the right learner and drop strangers', () => {
  assert.deepEqual(state.messages.k1, [{ by: 'Learner', text: 'Can we meet on Friday?', topic: 'Booking' }]);
  assert.equal(Object.keys(state.messages).length, 1);
});

test('workspace notes survive a live reload', () => {
  const withNotes = mapTutorDashboard(payload, {
    plans: [{ type: 'Lesson plan', topic: 'Vowels' }],
    slots: [{ id: 's1', date: '2026-12-22', time: '09:00', duration: '30' }],
    profile: { rate: 22 },
  });
  assert.equal(withNotes.plans.length, 1);
  assert.equal(withNotes.slots.length, 1);
  assert.equal(withNotes.profile.rate, 22);
  assert.equal(withNotes.profile.zone, 'Europe/London');
});

test('an empty payload still produces a renderable state', () => {
  const empty = mapTutorDashboard(null);
  assert.deepEqual(empty.learners, []);
  assert.deepEqual(empty.bookings, []);
  assert.deepEqual(empty.messages, {});
  assert.deepEqual(empty.history, {});
  assert.ok(empty.profile && empty.events.length === 1);
});

test('a signed-out visitor keeps the demo data', () => {
  assert.match(bridge, /const token = await getSessionAccessToken\(\);\s*\n\s*if \(!token\) return null;/);
  assert.match(bridge, /if \(response\.status === 401\) return null;/);
  assert.match(bridge, /const payload = await fetchLiveDashboard\(\);\s*\n\s*if \(!payload\) return false;/);
});

test('live learner data is never written to the demo storage key', () => {
  assert.match(bridge, /if \(key === STORAGE_KEY && live\)/);
  assert.match(bridge, /nativeSetItem\.call\(this, NOTES_KEY/);
  assert.match(bridge, /profile: parsed\.profile,/);
});

test('connection decisions reach the real API', () => {
  assert.match(bridge, /decideEducatorTeachingRequest\(learner\.connectionId, action === 'accept' \? 'accept' : 'reject'\)/);
  assert.match(bridge, /if \(!learner \|\| learner\.status !== 'Pending' \|\| !learner\.connectionId\) return;/);
  assert.match(bridge, /await hydrate\(\);/);
});

test('a reply never pretends to be delivered', () => {
  assert.match(bridge, /if \(action === 'reply'\)/);
  assert.match(bridge, /this message was not sent/);
  assert.doesNotMatch(bridge, /by: 'Tutor'/);
});

test('demo wording is replaced once live data is on screen', () => {
  assert.match(bridge, /Proposal sent in demo/);
  assert.match(bridge, /Saved to this workspace only/);
  assert.match(bridge, /'Prototype controls'/);
  assert.match(bridge, /Approved tutor · Live data/);
});

test('the page keeps the V3 layout and loses the prototype notice', () => {
  assert.match(page, /const sections=\[\['Overview'/);
  assert.match(page, /function seed\(\)/);
  assert.match(page, /summary-grid/);
  assert.doesNotMatch(page, /Standalone tutor prototype/);
  assert.doesNotMatch(page, /Sample data and simulated services/);
});

test('tapping a nav item cannot resize it on phones', () => {
  assert.match(bridge, /installLayoutFixes\(\);/);
  assert.match(layoutFixSource, /idilewa-tutor-layout-fixes/);
  assert.match(workspaceSource, /installLayoutFixes\(\);/);
  assert.match(LAYOUT_FIX_CSS, /-webkit-text-size-adjust:none/);
  assert.match(LAYOUT_FIX_CSS, /touch-action:manipulation/);
  assert.match(LAYOUT_FIX_CSS, /-webkit-tap-highlight-color:transparent/);
  assert.match(LAYOUT_FIX_CSS, /\.side button\{[^}]*font-size:15px/);
  assert.match(LAYOUT_FIX_CSS, /\.side button\{[^}]*line-height:1\.3/);
  assert.match(LAYOUT_FIX_CSS, /\.side button\{[^}]*padding:9px 14px/);
  assert.match(LAYOUT_FIX_CSS, /transform:none!important/);
  assert.match(LAYOUT_FIX_CSS, /zoom:1!important/);
  assert.doesNotMatch(LAYOUT_FIX_CSS, /font-size:1[6-9]px|font-size:[2-9]\dpx/);
});

test('every nav row keeps one fixed height in every state', () => {
  assert.match(page, /\.side button\{[^}]*height:42px[^}]*min-height:42px/);
  assert.match(page, /\.side button:hover,\.side button:active,\.side button:focus,\.side button\.active\{[^}]*height:42px/);
  assert.match(page, /\.side button \.lbl\{[^}]*white-space:nowrap/);
  assert.match(page, /\.side button \.lbl\{[^}]*text-overflow:ellipsis/);
  assert.match(LAYOUT_FIX_CSS, /height:42px!important/);
  assert.match(LAYOUT_FIX_CSS, /max-height:42px!important/);
});

test('the nav column pins each row so no state can stretch it', () => {
  assert.match(page, /\.side\{[^}]*flex-direction:column/);
  assert.match(page, /\.side button\{[^}]*flex:0 0 42px[^}]*overflow:hidden/);
  assert.match(page, /\.side button:hover,\.side button:active,\.side button:focus,\.side button\.active\{[^}]*flex:0 0 42px/);
  assert.match(page, /nav-rows-pinned-v2/);
  assert.match(page, /\.side button,\.side button:hover,\.side button:active,\.side button:focus,\.side button\.active\{[^}]*flex:0 0 auto/);
  assert.match(LAYOUT_FIX_CSS, /flex:0 0 42px!important/);
  assert.match(LAYOUT_FIX_CSS, /overflow:hidden!important/);
  assert.match(LAYOUT_FIX_CSS, /@media\(max-width:850px\)/);
  assert.match(LAYOUT_FIX_CSS, /flex-direction:row!important/);
  assert.match(LAYOUT_FIX_CSS, /@media\(max-width:850px\)\{[\s\S]*?\.side button,\.side button:hover,\.side button:active,\.side button:focus,\.side button\.active\{[\s\S]*?flex:0 0 auto!important/);
});

test('the narrow shell never stretches the nav row into white space', () => {
  assert.match(LAYOUT_FIX_CSS, /\.shell\{grid-template-rows:auto 1fr!important/);
  assert.match(LAYOUT_FIX_CSS, /@media\(max-width:850px\)\{[\s\S]*?\.side\{[^}]*height:auto!important/);
  assert.match(LAYOUT_FIX_CSS, /@media\(max-width:850px\)\{[\s\S]*?\.side\{[^}]*align-self:start!important/);
});

test('the nav label and the request count are separate so the row cannot wrap', () => {
  assert.match(page, /<span class="lbl">'\+esc\(s\)\+'<\/span>/);
  assert.match(page, /<span class="cnt">'\+pending\(\)\.length\+'<\/span>/);
  assert.match(page, /\.side button \.cnt\{[^}]*flex:0 0 auto/);
  assert.match(workspaceSource, /<span class="lbl">' \+ esc\(name\) \+ '<\/span>/);
  assert.match(workspaceSource, /<span class="cnt">' \+ state\.requests\.length \+ '<\/span>/);
});

test('the focus ring on a nav item stays inside it', () => {
  assert.match(LAYOUT_FIX_CSS, /\.side button:focus\{outline:none!important\}/);
  assert.match(LAYOUT_FIX_CSS, /\.side button:focus-visible\{outline:none!important;box-shadow:inset 0 0 0 2px/);
  assert.match(page, /\.side button:focus\{outline:none\}/);
  assert.match(page, /\.side button:focus-visible\{outline:none;box-shadow:inset 0 0 0 2px/);
});

test('both tutor workspace headers link the brand back to the homepage', () => {
  for (const source of [page, modulePage]) {
    assert.match(source, /<a class="brand" href="\/" aria-label="Idilewa home">/);
    assert.match(source, /\.brand\{[^}]*text-decoration:none/);
  }
  assert.doesNotMatch(page, /<div class="brand">/);
  assert.doesNotMatch(modulePage, /<div class="brand">/);
});

test('the page carries the row metrics the bridge then re-asserts', () => {
  assert.match(page, /text-size-adjust:none/);
  assert.match(page, /touch-action:manipulation/);
  assert.doesNotMatch(page, /idilewa-tutor-layout-fixes/);
});
