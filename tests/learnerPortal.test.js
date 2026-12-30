import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const portalSource = await readFile(new URL('../learner-portal.html', import.meta.url), 'utf8');
const loginSource = await readFile(new URL('../learner-login.html', import.meta.url), 'utf8');
const authDialogSource = await readFile(new URL('../src/authDialog.js', import.meta.url), 'utf8');
const workspaceSource = await readFile(new URL('../src/learnerWorkspace.js', import.meta.url), 'utf8');
const routesSource = await readFile(new URL('../src/standaloneAppRoutes.js', import.meta.url), 'utf8');
const viteSource = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');

test('learner portal loads the live workspace module', () => {
  assert.match(portalSource, /src="\.\/src\/learnerWorkspace\.js"/);
  assert.match(portalSource, /Learner Workspace/);
  assert.match(portalSource, /aria-label="Learner navigation"/);
});

test('learner workspace reads the authenticated child dashboard and never demo data', () => {
  assert.match(workspaceSource, /fetch\('\/api\/dashboard\/child'/);
  assert.match(workspaceSource, /Authorization: `Bearer \$\{token\}`/);
  assert.match(workspaceSource, /getSessionAccessToken/);
  assert.doesNotMatch(workspaceSource, /localStorage/);
  assert.doesNotMatch(workspaceSource, /demo/i);
});

test('learner workspace redirects unauthenticated or unauthorised visitors to learner sign in', () => {
  assert.match(workspaceSource, /const LOGIN = '\/learner-login\.html'/);
  assert.match(workspaceSource, /response\.status === 401 \|\| response\.status === 403/);
  assert.match(workspaceSource, /location\.replace\(`\$\{LOGIN\}\?next=/);
});

test('live classroom join is gated on the tutor starting the lesson', () => {
  assert.match(workspaceSource, /function meetingStatus\(meeting\)[\s\S]*?meeting\.startedAt[\s\S]*?return 'live'/);
  assert.match(workspaceSource, /function canJoin\(meeting\)[\s\S]*?meetingStatus\(meeting\) === 'live'/);
  assert.match(workspaceSource, /function join\(id\) \{[\s\S]*?if \(!meeting \|\| !canJoin\(meeting\)\) return;/);
});

test('every child dashboard menu tab opens its own screen', () => {
  for (const id of ['overview', 'tutors', 'requests', 'book', 'lessons', 'classroom', 'progress', 'homework', 'assessments', 'messages', 'alerts', 'profile']) {
    assert.match(workspaceSource, new RegExp(`\\b${id}: `), `${id} has a screen in PAGES`);
  }
  assert.doesNotMatch(workspaceSource, /directory: directoryPage/, 'the public tutor directory is gone');
  assert.doesNotMatch(workspaceSource, /Find a Tutor|Find a tutor|Browse the tutor marketplace/, 'no tutor discovery link remains');
  assert.match(workspaceSource, /function assessmentsPage\(\)/);
  assert.match(workspaceSource, /assessments: assessmentsPage/);
  assert.match(workspaceSource, /Average voice score/);
  assert.match(workspaceSource, /homework: homeworkPage/);
  assert.match(workspaceSource, /Stage 12 · Complete a lesson/);
});

test('an incomplete learning profile does not block the menu tabs', () => {
  assert.match(workspaceSource, /if \(!state\.initialized\) \{[\s\S]*?learnerProfile\?\.complete === false && !PAGES\[hash\]\) state\.page = 'setup'/);
  assert.doesNotMatch(workspaceSource, /if \(needsSetup && state\.page !== 'setup'\) state\.page = 'setup'/);
  assert.match(workspaceSource, /Set up my learning/);
});

test('messaging is a real surface now, still gated by the guardian', () => {
  assert.match(workspaceSource, /messages: messagesPage/);
  assert.match(workspaceSource, /Your guardian reads every message before your tutor does/);
});

test('learner sign in runs through the shared child sign-in popup', () => {
  assert.match(loginSource, /\/journey\?role=child(?:&amp;|&)mode=signin/);
  assert.match(authDialogSource, /expectedRole: 'child'/);
  assert.match(authDialogSource, /beginMfaCheck\('child', signedIn\.user, 'Welcome back\. Your child account is ready\.', 'child-dashboard'\)/);
});

test('learner pages are registered for the build and as native app routes', () => {
  assert.match(viteSource, /'learner-portal', 'learner-login'/);
  assert.match(routesSource, /'learner-login',\s*\n\s*'learner-portal',/);
});

test('the child dashboard paints the last saved view at once and refreshes in the background', () => {
  assert.match(workspaceSource, /function readDashboardCache\(userId\)/);
  assert.match(workspaceSource, /function writeDashboardCache\(userId, data\)/);
  assert.match(workspaceSource, /const cached = readDashboardCache\(state\.user\.id\);/);
  assert.match(workspaceSource, /await load\(\{ silent: Boolean\(cached\) \}\);/);
  assert.match(workspaceSource, /void load\(\{ silent: true \}\);/);
  assert.match(workspaceSource, /sessionStorage\.setItem/);
  assert.doesNotMatch(workspaceSource, /localStorage/);
});

test('the header initials open an account menu and the profile photo opens a headshot picker', () => {
  assert.match(portalSource, /id="identityAvatar"[^>]*data-action="toggle-account-menu"/);
  assert.match(portalSource, /id="identityDropdown"/);
  assert.match(portalSource, /data-page="alerts">Phone alerts</);
  assert.match(portalSource, /data-page="profile">My Profile</);
  assert.match(portalSource, /data-page="profile" data-focus="settings">Settings</);
  assert.match(portalSource, /role="menuitem" data-action="signout" class="danger">Sign Out</);
  assert.doesNotMatch(portalSource, /<button type="button" data-action="signout" class="danger">Sign Out<\/button>\s*<\/header>/);
  const dropdown = portalSource.slice(portalSource.indexOf('identityDropdown'), portalSource.indexOf('</header>'));
  assert.ok(dropdown.includes('data-action="signout"'), 'sign out sits inside the account menu');
  assert.doesNotMatch(workspaceSource, /id: 'profile', label: 'My Profile'/);
  assert.match(workspaceSource, /case 'toggle-account-menu':/);
  assert.match(workspaceSource, /case 'change-avatar':/);
  assert.match(workspaceSource, /id="profile-avatar-input"/);
  assert.match(workspaceSource, /action: 'avatar-upload-url'/);
  assert.match(workspaceSource, /action: 'save-avatar'/);
  assert.match(workspaceSource, /uploadToSignedUrl/);
  assert.match(workspaceSource, /function prepareAvatarImage\(file\)/);
});
