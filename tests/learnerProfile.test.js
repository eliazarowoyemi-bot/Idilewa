import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  canSwitchTo,
  categoryForRole,
  describeProfile,
  isProfileComplete,
  normalizeLearnerProfile,
  permissionsFor,
  TIME_SLOTS,
} from '../src/server/learnerProfile.js';

const dashboard = await readFile(new URL('../src/server/dashboardChild.js', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../src/learnerWorkspace.js', import.meta.url), 'utf8');

test('stage 2: category comes from the account role, never from the browser', () => {
  assert.equal(categoryForRole('child'), 'child');
  assert.equal(categoryForRole('adult'), 'adult');
  assert.equal(categoryForRole('parent'), null);
  assert.equal(categoryForRole('educator'), null);
  assert.match(dashboard, /await requireAuthenticatedProfile\(req, \['child', 'adult'\]\)/);
  assert.match(dashboard, /const category = categoryForRole\(profile\.role\)/);
});

test('children need a guardian for contact, booking and classroom entry', () => {
  const child = permissionsFor('child');
  assert.equal(child.requiresGuardianApproval, true);
  assert.equal(child.canContactTutorsDirectly, false);
  assert.equal(child.canBookIndependently, false);
  assert.equal(child.canJoinWithoutApproval, false);
  assert.equal(child.guardianManagedMessaging, true);

  const adult = permissionsFor('adult');
  assert.equal(adult.requiresGuardianApproval, false);
  assert.equal(adult.canContactTutorsDirectly, true);
  assert.equal(adult.canBookIndependently, true);
  assert.equal(adult.canJoinWithoutApproval, true);
});

test('stage 6: an adult request reaches the tutor without a guardian detour', () => {
  assert.match(dashboard, /if \(category === 'adult'\) \{[\s\S]*?status: 'pending'[\s\S]*?guardian_email: null/);
  assert.match(dashboard, /Request sent to \$\{educator\.name \|\| 'your tutor'\}/);
  // the child path still stops at the guardian
  assert.match(dashboard, /status: 'pending_guardian'/);
  assert.match(dashboard, /guardian-connection\.html\?token=/);
});

test('stage 3: a profile is only accepted with every required field', () => {
  const bad = normalizeLearnerProfile({ subject: '', language: '', level: 'expert', preferredTimes: [] });
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['language', 'level', 'preferredTimes', 'subject']);

  const good = normalizeLearnerProfile({
    subject: 'Yorùbá conversation',
    language: 'yoruba',
    level: 'beginner',
    goal: 'Talk with my grandmother.',
    objectives: ['Speak with confidence', 'Speak with confidence', 'Read and write'],
    preferredTimes: ['weekday_evening', 'someday', 'weekend_morning'],
  });
  assert.equal(good.ok, true);
  assert.deepEqual(good.value.objectives, ['Speak with confidence', 'Read and write'], 'objectives are de-duplicated');
  assert.deepEqual(good.value.preferredTimes, ['weekday_evening', 'weekend_morning'], 'unknown slots are dropped');
  assert.equal(good.value.complete, true);
});

test('stage 3: stored profiles round-trip and incomplete ones stay incomplete', () => {
  const stored = { subject: 'Igbo', language: 'igbo', level: 'intermediate', preferredTimes: ['weekday_morning'], objectives: [] };
  assert.equal(isProfileComplete(stored), true);
  assert.equal(describeProfile(stored).complete, true);
  assert.equal(isProfileComplete({ subject: 'Igbo' }), false);
  assert.equal(isProfileComplete(null), false);
  assert.equal(describeProfile({ level: 'EXPERT' }).level, '', 'unknown levels are not trusted');
  assert.deepEqual(describeProfile({ preferredTimes: ['weekend_evening'] }).preferredTimes, []);
  assert.ok(TIME_SLOTS.includes('weekend_afternoon'));
});

test('stage 15: a child session can never switch to an adult profile', () => {
  assert.equal(canSwitchTo({ actorRole: 'child', targetCategory: 'adult' }), false);
  assert.equal(canSwitchTo({ actorRole: 'child', targetCategory: 'child' }), false, 'children do not switch profiles');
  assert.equal(canSwitchTo({ actorRole: 'adult', targetCategory: 'adult', linked: true }), true);
  assert.equal(canSwitchTo({ actorRole: 'adult', targetCategory: 'child', linked: true }), false);
  assert.equal(canSwitchTo({ actorRole: 'parent', targetCategory: 'child', linked: true }), true);
  assert.equal(canSwitchTo({ actorRole: 'parent', targetCategory: 'child', linked: false }), false);
  assert.equal(canSwitchTo({ actorRole: 'parent', targetCategory: 'adult', linked: true }), true);
});

test('the switch endpoint refuses an unauthorised target on the server', () => {
  assert.match(dashboard, /body\.action === 'switch-profile'/);
  assert.match(dashboard, /canSwitchTo\(\{ actorRole: profile\.role, targetCategory: categoryForRole\(target\.role\), linked: false \}\)/);
  assert.match(dashboard, /throw new GuardianConsentError\(403, 'You are not allowed to open that learner profile\.'\)/);
});

test('the dashboard returns category, permissions and the learning profile', () => {
  assert.match(dashboard, /permissions: permissionsFor\(category\)/);
  assert.match(dashboard, /learnerProfile,/);
  assert.match(dashboard, /switchable: \[\{ id: profile\.id/);
});

test('the learner workspace opens setup only as the first screen, never over a chosen tab', () => {
  assert.match(workspace, /if \(!state\.initialized\) \{[\s\S]*?learnerProfile\?\.complete === false && !PAGES\[hash\]\) state\.page = 'setup'/);
  assert.doesNotMatch(workspace, /needsSetup/);
  assert.match(workspace, /setup: setupPage/);
  assert.match(workspace, /data-action="save-profile"|'save-profile'/);
  assert.match(workspace, /Stage 2 · Learner category/);
  assert.match(workspace, /Stage 3 · Learning profile/);
});

test('the workspace copy follows the category instead of assuming a guardian', () => {
  assert.match(workspace, /const child = state\.data\?\.permissions\?\.requiresGuardianApproval !== false/);
  assert.match(workspace, /child \? 'Send to my guardian' : 'Request this lesson'/);
});
