import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { buildMarketplace } from '../src/server/tutorMarketplace.js';

const tutors = [
  { id: 't-1', name: 'Bea', bio: 'Yorùbá tones', teachingFocus: 'Yorùbá', teachingLanguage: 'Yorùbá', avatarUrl: null },
  { id: 't-2', name: 'Ade', bio: 'Igbo basics', teachingFocus: 'Igbo', teachingLanguage: 'Igbo', avatarUrl: 'https://example.test/a.jpg' },
  { id: 't-3', name: 'Cleo', bio: '', teachingFocus: 'Hausa', teachingLanguage: 'Hausa', avatarUrl: null },
];

test('badged tutors lead the verified list and are the only ones with a badge', () => {
  const statuses = new Map([
    ['t-1', { verified: true, badged: true, permission: { child: true, adult: false } }],
    ['t-2', { verified: true, badged: false, permission: { child: false, adult: false } }],
  ]);
  const result = buildMarketplace(tutors, statuses);

  assert.deepEqual(result.verified.map((tutor) => tutor.id), ['t-1', 't-2'], 'badged first, then verified');
  assert.deepEqual(result.tutors.map((tutor) => tutor.id), ['t-3']);
  assert.equal(result.total, 3);
  assert.equal(result.verifiedCount, 2);
  assert.equal(result.badgedCount, 1);

  assert.equal(result.verified[0].badge, 'Blue tick');
  assert.equal(result.verified[0].badged, true);
  assert.equal(result.verified[0].statusLabel, 'Documents approved and fee paid');
  assert.deepEqual(result.verified[0].permission, { child: true, adult: false });

  assert.equal(result.verified[1].verified, true, 'an unpaid tutor is still verified');
  assert.equal(result.verified[1].badged, false);
  assert.equal(result.verified[1].badge, '', 'only a paid tutor carries the badge');
  assert.equal(result.verified[1].statusLabel, 'Documents approved');

  const unverified = result.tutors[0];
  assert.equal(unverified.verified, false);
  assert.equal(unverified.badge, '');
  assert.equal(unverified.statusLabel, '');
  assert.deepEqual(unverified.permission, { child: false, adult: false });
});

test('a card cannot claim the badge without being verified first', () => {
  const statuses = new Map([['t-1', { verified: false, badged: true }]]);
  const result = buildMarketplace(tutors, statuses);
  const card = [...result.verified, ...result.tutors].find((tutor) => tutor.id === 't-1');
  assert.equal(card.badged, false, 'badged is derived from verified, never trusted from the payload');
  assert.equal(card.badge, '');
});

test('unverified tutors are ordered by name and carry no permission claims', () => {
  const result = buildMarketplace(tutors, new Map());
  assert.equal(result.verifiedCount, 0);
  assert.deepEqual(result.verified, []);
  assert.deepEqual(result.tutors.map((tutor) => tutor.name), ['Ade', 'Bea', 'Cleo']);
  assert.equal(result.tutors.every((tutor) => tutor.badge === ''), true);
});

test('a broken or empty directory produces an empty marketplace', () => {
  assert.deepEqual(buildMarketplace([], new Map()), { verified: [], tutors: [], total: 0, verifiedCount: 0, badgedCount: 0 });
  assert.deepEqual(buildMarketplace(null, null).total, 0);
});

test('the marketplace page renders the blue tick only for paid and verified tutors', () => {
  const page = readFileSync(new URL('../tutors.html', import.meta.url), 'utf8');
  assert.match(page, /\/api\/marketplace\/tutors/);
  assert.match(page, /id="tutor-grid"/);
  assert.match(page, /\$\{tutor\.badged \? ` \$\{tickMarkup\(\)\}` : ''\}/, 'the tick is gated on the paid badge');
  assert.doesNotMatch(page, /Badged tutor|Verified tutor|Registered tutor/, 'a card carries the tick, never a category label');
  assert.doesNotMatch(page, /Verified And Badged Tutors|Still Verifying|id="verified-band"/, 'one list, no tier headings');
  assert.match(page, /const badged = verified\.filter\(\(tutor\) => tutor\?\.badged === true\)/, 'paid tutors lead the list');
});

test('a family can open a tutor profile from the marketplace and see the tier', () => {
  const page = readFileSync(new URL('../tutors.html', import.meta.url), 'utf8');
  assert.match(page, /id="profile-dialog"/, 'the profile has somewhere to open');
  assert.match(page, /data-profile="\$\{esc\(tutor\.id\)\}"/, 'the card is a trigger');
  assert.match(page, /function openProfile\(id\)/);
  assert.match(page, /const statusExplanation = \(tutor\) =>/);
  assert.match(page, /location\.hash\.startsWith\('#tutor-'\)/, 'a profile can be linked to directly');
  assert.match(page, /els\.profileDialog\.showModal\(\)/);
});

test('the parent dashboard card opens the same profile', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /data-action="family-tutor-profile"/, 'the card must be clickable');
  assert.match(app, /case 'family-tutor-profile': openTutorProfile\(el\.dataset\.id\); break;/);
  assert.match(app, /function openTutorProfile\(id\)/);
  assert.match(app, /if \(tutor\.badged\) return TUTOR_BADGED_BADGE;/, 'only a badged tutor gets the tick');
  assert.match(app, /if \(tutor\.verified\) return TUTOR_VERIFIED_TAG;/);
});

test('the tutor verification page explains every step of the journey', () => {
  const page = readFileSync(new URL('../tutor-verification.html', import.meta.url), 'utf8');
  for (const marker of ['id="pipeline"', 'id="requirements"', 'id="application-form"', 'id="pay-fee"']) {
    assert.equal(page.includes(marker), true, `missing ${marker}`);
  }
  const script = readFileSync(new URL('../src/tutorVerificationPage.js', import.meta.url), 'utf8');
  for (const step of ['Register', 'Verify application', 'Admin review', 'Teaching permission', 'Badge displayed', 'Parent approval', 'Lesson booking', 'Classroom access']) {
    assert.equal(script.includes(`'${step}'`), true, `missing pipeline step ${step}`);
  }
  assert.match(script, /\/api\/verification\/status/);
  assert.match(script, /\/api\/verification\/submit/);
  assert.match(script, /\/api\/verification\/fee/);
});

test('the tutor never sees reviewer tools on the verification page', () => {
  const page = readFileSync(new URL('../tutor-verification.html', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /reviewer-queue|reviewer-key|reviewer-open|Reviewer tools|reviewer-heading/);
  const script = readFileSync(new URL('../src/tutorVerificationPage.js', import.meta.url), 'utf8');
  assert.doesNotMatch(script, /reviewer-queue|reviewer-key|reviewer-open|REVIEWER_STORAGE|reviewAction|data-review/);
  assert.doesNotMatch(script, /x-verification-admin/);
});

test('the verification page is linked where the tutor finds settings and sign out', () => {
  const portal = readFileSync(new URL('../educator-portal.html', import.meta.url), 'utf8');
  const menuIndex = portal.indexOf('id="accountMenu"');
  const linkIndex = portal.indexOf('href="/tutor-verification"');
  assert.ok(menuIndex > -1, 'account menu exists');
  assert.ok(linkIndex > menuIndex, 'verification link sits inside the account menu');
  assert.ok(portal.indexOf('data-action="signout"') > linkIndex, 'verification link sits beside sign out');

  const workspace = readFileSync(new URL('../tutor-workspace.html', import.meta.url), 'utf8');
  assert.match(workspace, /href="\/tutor-verification"/);
  assert.ok(workspace.indexOf('href="/tutor-verification"') < workspace.indexOf('data-action="signout"'));
});

test('parents and children can reach the marketplace', () => {
  const nav = readFileSync(new URL('../src/siteNav.js', import.meta.url), 'utf8');
  assert.match(nav, /\['\/tutors', 'Find a Tutor'\]/);

  const parent = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(parent, /href="\/tutors">Tutor marketplace/);

  const learner = readFileSync(new URL('../src/learnerWorkspace.js', import.meta.url), 'utf8');
  assert.match(learner, /href="\/tutors">Browse the tutor marketplace/);

  const vite = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');
  assert.match(vite, /'tutors'/);
  assert.match(vite, /'tutor-verification'/);
});

test('both dashboards carry the verified flag into their tutor cards', () => {
  const parent = readFileSync(new URL('../src/server/dashboardParent.js', import.meta.url), 'utf8');
  assert.match(parent, /verificationStatusMap/);
  assert.match(parent, /tutors: tutors\.map\(withBadge\)/);

  const child = readFileSync(new URL('../src/server/dashboardChild.js', import.meta.url), 'utf8');
  assert.match(child, /verificationStatusMap/);
  assert.match(child, /directory: directory\.map\(withBadge\)/);
});
