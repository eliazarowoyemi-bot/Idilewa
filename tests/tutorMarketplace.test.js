import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { buildMarketplace } from '../src/server/tutorMarketplace.js';

const tutors = [
  { id: 't-1', name: 'Bea', bio: 'Yorùbá tones', teachingFocus: 'Yorùbá', teachingLanguage: 'Yorùbá', avatarUrl: null },
  { id: 't-2', name: 'Ade', bio: 'Igbo basics', teachingFocus: 'Igbo', teachingLanguage: 'Igbo', avatarUrl: 'https://example.test/a.jpg' },
  { id: 't-3', name: 'Cleo', bio: '', teachingFocus: 'Hausa', teachingLanguage: 'Hausa', avatarUrl: null },
];

test('verified tutors come first and are the only ones with a badge', () => {
  const statuses = new Map([
    ['t-1', { verified: true, permission: { child: true, adult: false } }],
  ]);
  const result = buildMarketplace(tutors, statuses);

  assert.deepEqual(result.verified.map((tutor) => tutor.id), ['t-1']);
  assert.deepEqual(result.tutors.map((tutor) => tutor.id), ['t-2', 't-3']);
  assert.equal(result.total, 3);
  assert.equal(result.verifiedCount, 1);

  assert.equal(result.verified[0].badge, 'Verified tutor');
  assert.equal(result.verified[0].verified, true);
  assert.deepEqual(result.verified[0].permission, { child: true, adult: false });

  for (const tutor of result.tutors) {
    assert.equal(tutor.verified, false);
    assert.equal(tutor.badge, '');
    assert.deepEqual(tutor.permission, { child: false, adult: false });
  }
});

test('unverified tutors are ordered by name and carry no permission claims', () => {
  const result = buildMarketplace(tutors, new Map());
  assert.equal(result.verifiedCount, 0);
  assert.deepEqual(result.verified, []);
  assert.deepEqual(result.tutors.map((tutor) => tutor.name), ['Ade', 'Bea', 'Cleo']);
  assert.equal(result.tutors.every((tutor) => tutor.badge === ''), true);
});

test('a broken or empty directory produces an empty marketplace', () => {
  assert.deepEqual(buildMarketplace([], new Map()), { verified: [], tutors: [], total: 0, verifiedCount: 0 });
  assert.deepEqual(buildMarketplace(null, null).total, 0);
});

test('the marketplace page renders the badge only for verified tutors', () => {
  const page = readFileSync(new URL('../tutors.html', import.meta.url), 'utf8');
  assert.match(page, /id="verified-band"/);
  assert.match(page, /Verified tutors/);
  assert.match(page, /\/api\/marketplace\/tutors/);
  assert.match(page, /tutor\.verified\s*\n?\s*\?/, 'badge markup is conditional on the verified flag');
  assert.match(page, /All tutors/);
  assert.doesNotMatch(page, /class="badge"[^`]*Not verified/, 'unverified tutors never get a badge');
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
