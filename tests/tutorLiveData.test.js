import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { LAYOUT_FIX_CSS, mapTutorDashboard } from '../src/tutorLiveData.js';
import { splitStart } from '../src/tutorDashboardMapping.js';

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
    { id: 'm1', topic: 'Greetings', startsAt: '2027-12-20T17:00:00.000Z', durationMinutes: 60, learnerName: 'Kemi', startedAt: null, endedAt: null },
    { id: 'm2', topic: 'Numbers', startsAt: '2027-12-10T15:30:00.000Z', durationMinutes: 45, learnerName: 'Kemi', startedAt: '2026-12-10T15:30:00.000Z', endedAt: '2027-12-10T16:15:00.000Z' },
    { id: 'm3', topic: 'Orphan', startsAt: '2027-12-21T10:00:00.000Z', durationMinutes: 30, learnerName: 'Nobody', startedAt: null, endedAt: null },
  ],
  feedback: [
    { id: 'f1', meetingId: 'm2', attendance: 'attended', summary: 'Good work', hasHomework: true, createdAt: '2027-12-10T16:20:00.000Z' },
    { id: 'f2', meetingId: 'm3', attendance: 'missed', hasHomework: false, createdAt: '2027-12-21T10:30:00.000Z' },
  ],
  messages: [
    { id: 'g1', learnerId: 'k1', learner: 'Kemi', topic: 'Booking', body: 'Can we meet on Friday?', createdAt: '2026-12-15T09:00:00.000Z' },
    { id: 'g2', learnerId: 'unknown', learner: 'Nobody', topic: 'Hello', body: 'Unmatched', createdAt: '2026-12-15T09:00:00.000Z' },
  ],
};

const state = mapTutorDashboard(payload, {}, { timeZone: 'Europe/London' });

test('live learners come from approved and pending connections only', () => {
  assert.deepEqual(state.learners.map((l) => l.name), ['Kemi', 'Dara']);
  assert.equal(state.learners[0].status, 'Approved');
  assert.equal(state.learners[1].status, 'Pending');
  assert.equal(state.learners[0].connectionId, 'c1');
  assert.equal(state.learners[0].type, 'Child');
  assert.equal(state.learners[0].progress, 100);
  assert.equal(state.learners[0].level, 'Elementary');
});

test('live lessons keep every meeting, labelled in the tutor time zone', () => {
  assert.equal(state.bookings.length, 3);
  assert.deepEqual(state.bookings[0], {
    id: 'm1', learner: 'k1', learnerName: 'Kemi', date: '2027-12-20', time: '17:00',
    zone: 'Europe/London', duration: 60, price: null, goal: 'Greetings',
    status: 'Confirmed', invite: 'Approved',
  });
  assert.equal(state.bookings[1].status, 'Completed');
  assert.equal(state.bookings[1].duration, 45);
});

test('a meeting whose learner no longer matches a connection stays visible', () => {
  const orphan = state.bookings.find((booking) => booking.id === 'm3');
  assert.ok(orphan, 'the lesson must not disappear from the tutor classroom');
  assert.equal(orphan.learner, null);
  assert.equal(orphan.learnerName, 'Nobody');
  assert.equal(orphan.status, 'Confirmed');
});

test('lesson times are converted out of UTC instead of merely relabelled', () => {
  assert.deepEqual(splitStart('2026-12-20T17:00:00.000Z', 'Europe/London'), { date: '2026-12-20', time: '17:00' });
  assert.deepEqual(splitStart('2026-07-01T16:00:00.000Z', 'Europe/London'), { date: '2026-07-01', time: '17:00' });
  assert.deepEqual(splitStart('2026-07-01T16:00:00.000Z', 'Africa/Lagos'), { date: '2026-07-01', time: '17:00' });
  assert.deepEqual(splitStart('not a date', 'Europe/London'), { date: '', time: '' });
});

test('a zone declared by the tutor wins over the browser zone', () => {
  const lagos = mapTutorDashboard({ ...payload, profile: { zone: 'Africa/Lagos' } }, {}, { timeZone: 'Europe/London' });
  assert.equal(lagos.bookings[0].zone, 'Europe/London');
  const declared = mapTutorDashboard({ ...payload, profile: { zone: 'Africa/Lagos' } });
  assert.equal(declared.bookings[0].zone, 'Africa/Lagos');
  assert.equal(declared.bookings[0].time, '18:00');
});

test('a real lesson price is shown and a missing one is never invented', () => {
  const priced = mapTutorDashboard({
    ...payload,
    meetings: [{ ...payload.meetings[0], price: 15 }],
  }, {}, { timeZone: 'Europe/London' });
  assert.equal(priced.bookings[0].price, 15);
  assert.equal(state.bookings[0].price, null);
});

test('lesson feedback becomes real learner history', () => {
  assert.equal(state.history.k1.length, 1);
  assert.deepEqual(state.history.k1[0], {
    date: '2027-12-10', topic: 'Numbers', score: null, homework: 'Assigned', attendance: 'Attended',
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

test('the workspace never stores tutor data in the browser', () => {
  assert.doesNotMatch(page, /localStorage\.setItem/);
  assert.doesNotMatch(page, /idilewa_tutor_v3/);
  assert.doesNotMatch(bridge, /localStorage\.setItem/);
  assert.doesNotMatch(bridge, /STORAGE_KEY/);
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

test('the tutor dashboard carries no demo or simulated controls', () => {
  for (const demo of [
    /Prototype controls/,
    /Simulate acceptance/,
    /Simulate guardian approval/,
    /Simulate scheduled time/,
    /Add sample request/,
    /Reset demo/,
    /in demo/,
    /Sample data and simulated services/,
  ]) {
    assert.doesNotMatch(page, demo);
  }
  assert.match(bridge, /Approved tutor · Live data/);
});

test('the tutor dashboard lists live children and schedules a real meeting', () => {
  assert.match(page, /Live child profiles/);
  assert.match(page, /btn\('Schedule meeting','schedule',child\.id,'primary'\)/);
  assert.match(page, /if\(a==='schedule'\)\{scheduleFor=id\|\|'';go\('Schedule'\);return\}/);
  assert.match(page, /function scheduleForm\(picked\)/);
  assert.match(page, /name="childIds"/);
  assert.match(page, /What will you teach\?/);
  assert.match(page, /How long will it last\?/);
  assert.match(page, /Send Zoom link/);
  assert.match(page, /window\.idilewaCreateMeeting/);
  assert.match(bridge, /window\.idilewaCreateMeeting = async \(payload = \{\}\) => \{/);
  assert.match(bridge, /const result = await createEducatorZoomMeeting\(payload\);/);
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
  assert.match(LAYOUT_FIX_CSS, /@media\(max-width:850px\)\{[\s\S]*?\.side:not\(\.open\)\{[^}]*height:auto!important/);
  assert.match(LAYOUT_FIX_CSS, /@media\(max-width:850px\)\{[\s\S]*?\.side:not\(\.open\)\{[^}]*align-self:start!important/);
});

test('the open drawer keeps the column layout its own stylesheet sets', () => {
  assert.match(LAYOUT_FIX_CSS, /\.side:not\(\.open\)\{flex-direction:row!important/);
  assert.doesNotMatch(LAYOUT_FIX_CSS, /@media\(max-width:850px\)\{\s*[\s\S]*?[^:]\.side\{flex-direction:row/);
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
    assert.match(source, /<a class="brand" href="\/\?visit=home" aria-label="Idilewa home">/);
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

test('sign out lives inside the avatar menu, not loose in the header', () => {
  assert.equal(page.includes('class="signout"'), false, 'a loose Sign out button crowds the mobile header');
  assert.match(page, /id="accountToggle"/);
  assert.match(page, /id="accountMenu"[^>]*role="menu"/);
  const menu = page.slice(page.indexOf('id="accountMenu"'), page.indexOf('</header>'));
  assert.match(menu, /data-action="signout"/, 'the menu must carry the sign out action');
  assert.match(menu, /data-action="nav" data-id="Profile &amp; Availability"/);
  assert.match(menu, /data-action="nav" data-id="Phone alerts"/);
  assert.match(menu, /data-action="nav" data-id="Notifications"/);
  assert.match(menu, /href="\/tutor-verification"/, 'the menu links to the verification page');
  assert.equal((menu.match(/role="menuitem"/g) || []).length, 5);
});

test('the account menu is a real accessible menu', () => {
  assert.match(page, /aria-haspopup="menu"/);
  assert.match(page, /aria-expanded="false"/);
  assert.match(page, /aria-controls="accountMenu"/);
  assert.match(page, /aria-labelledby="accountToggle"/);
  assert.match(bridge, /function wireAccountMenu\(\)/);
  assert.match(bridge, /event\.key === 'Escape'/);
  assert.match(bridge, /event\.key === 'ArrowDown'/);
  assert.match(bridge, /toggle\.setAttribute\('aria-expanded', 'true'\)/);
  assert.match(bridge, /wireAccountMenu\(\);\s*wireSignOut\(\);/);
});

test('the account menu cannot push the mobile header sideways', () => {
  assert.match(page, /\.accountMenu\{position:absolute;top:calc\(100% \+ 8px\);right:0/);
  assert.match(page, /max-width:calc\(100vw - 24px\)/);
  assert.match(page, /\.accountMenu\{width:min\(260px,calc\(100vw - 20px\)\)\}/);
  assert.match(page, /\.accountMenu \.menuItem\{[^}]*min-height:44px/);
  assert.match(page, /@media\(prefers-reduced-motion:reduce\)\{\.accountMenu\{animation:none\}/);
});

test('live lessons render the price only when the data has one', () => {
  assert.match(page, /let money=Number\(b\.price\)>0\?' · £'\+Number\(b\.price\)\.toFixed\(2\):''/);
  assert.equal(/esc\(b\.duration\+' min · £'\+Number\(b\.price\)\.toFixed\(2\)\)/.test(page), false);
});

test('a lesson without a linked learner still renders a card', () => {
  assert.match(page, /function bookingCard\(b,selectable\)\{let name=b\.learnerName\|\|person\(b\.learner\)\?\.name\|\|'Learner'/);
  assert.equal(page.includes("function bookingCard(b){let p=person(b.learner);if(!p)return '';"), false);
});

test('an approved family shows its photo, bio and guardian; a pending request does not', () => {
  const withFamily = mapTutorDashboard({
    ...payload,
    learners: [{
      id: 'k1',
      name: 'Kemi',
      bio: 'Loves Yorùbá songs.',
      avatarUrl: 'https://cdn.test/kemi.jpg',
      parentName: 'Mrs Bakare',
      parentBio: 'Runs a busy household.',
      parentAvatarUrl: 'https://cdn.test/parent.jpg',
    }],
    requests: [
      { id: 'c1', childId: 'k1', learner: 'Kemi', status: 'approved', completedLessons: 12 },
      { id: 'c2', childId: 'k2', learner: 'Dara', status: 'pending', completedLessons: 0 },
    ],
  }, {}, { timeZone: 'Europe/London' });

  const approved = withFamily.learners.find((learner) => learner.name === 'Kemi');
  assert.equal(approved.avatarUrl, 'https://cdn.test/kemi.jpg');
  assert.equal(approved.bio, 'Loves Yorùbá songs.');
  assert.equal(approved.guardianName, 'Mrs Bakare');
  assert.equal(approved.guardianAvatarUrl, 'https://cdn.test/parent.jpg');
  assert.equal(approved.guardianBio, 'Runs a busy household.');
  assert.equal(approved.guardian, true, 'the guardian flag survives the new fields');

  const pending = withFamily.learners.find((learner) => learner.name === 'Dara');
  assert.equal(pending.avatarUrl, null, 'a pending request stays name-only');
  assert.equal(pending.bio, '');
  assert.equal(pending.guardianName, '');
});

test('a learner-sent request reaches the tutor dashboard while the guardian is still deciding', () => {
  const mapped = mapTutorDashboard({
    requests: [
      { id: 'c9', childId: 'k9', learner: 'Tomi', status: 'pending_guardian', initiatedBy: 'learner', learnerMessage: 'Please help with tones.' },
    ],
  });
  assert.equal(mapped.learners.length, 1);
  assert.equal(mapped.learners[0].name, 'Tomi');
  assert.equal(mapped.learners[0].status, 'Pending');
  assert.equal(mapped.learners[0].guardianApprovalPending, true);
  assert.equal(mapped.learners[0].avatarUrl, null, 'a pending learner request stays name-only');
  assert.equal(mapped.learners[0].guardianName, '');
});

test('a family photo reaches the learner card markup, and initials remain the fallback', () => {
  assert.match(page, /function avatar\(p\)\{[^}]*avatarUrl/);
  assert.match(page, /avatar-photo/);
  assert.match(page, /learner-bio/);
  assert.match(page, /learner-guardian/);
  assert.match(workspaceSource, /function personAvatar\(name, url\)/);
  assert.match(workspaceSource, /guardian-row/);
});

test('registered families reach the tutor page state', () => {
  const family = {
    id: 'family-1',
    name: 'Amaka Okafor',
    bio: 'Two learners at home.',
    avatarUrl: 'https://cdn.test/parents/amaka.jpg',
    learners: [{ id: 'learner-1', name: 'Tunde', bio: '', avatarUrl: null, ageGroup: '9_12' }],
  };
  const mapped = mapTutorDashboard({ ...payload, families: [family] });
  assert.equal(mapped.families.length, 1);
  assert.equal(mapped.families[0].name, 'Amaka Okafor');
  assert.equal(mapped.families[0].learners[0].name, 'Tunde');
  assert.deepEqual(mapTutorDashboard(payload).families, [], 'a payload without families still renders');
});

test('both tutor pages offer a registered families section', () => {
  assert.match(page, /'Registered Families'/);
  assert.match(page, /function families\(\)/);
  assert.match(page, /familyCard/);
  assert.match(workspaceSource, /'Registered Families': familiesPage/);
  assert.match(workspaceSource, /function familiesPage\(\)/);
  assert.match(modulePage, /child-chip/);
});
