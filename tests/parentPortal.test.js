import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const authDialogSource = await readFile(new URL('../src/authDialog.js', import.meta.url), 'utf8');
const parentDashboardSource = await readFile(new URL('../src/server/dashboardParent.js', import.meta.url), 'utf8');
const dashboardDataSource = await readFile(new URL('../src/server/dashboardData.js', import.meta.url), 'utf8');
const styleSource = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const clientSource = await readFile(new URL('../src/supabaseClient.js', import.meta.url), 'utf8');
const callbackSource = await readFile(new URL('../src/authCallback.js', import.meta.url), 'utf8');
const viteSource = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');
const parentAvatarMigrationSource = await readFile(new URL('../supabase/migrations/20261203150000_parent_profile_avatars.sql', import.meta.url), 'utf8');

test('Family portal exposes landing, account, dashboard, learning and settings routes', () => {
  for (const route of [
    'families', 'parent-login', 'parent-signup', 'parent-dashboard', 'parent-children',
    'parent-progress', 'parent-messages', 'parent-settings'
  ]) {
    assert.match(appSource, new RegExp(`'${route}'`));
    assert.match(appSource, new RegExp(`case '${route}':`));
  }
  assert.match(appSource, /label: 'For Parents', route: 'families'/);
  assert.match(appSource, /import '\.\/src\/authDialogLoader\.js';/);
  assert.match(appSource, /if \(page === 'parent-login' \|\| page === 'parent-signup'\) return renderParentAccess\(\);/);
  assert.match(appSource, /case 'parent-settings': return renderParentPortal\(page, params\);/);
  assert.match(authDialogSource, /data-auth-form="parent"/);
  assert.match(appSource, /data-form="parent-profile"/);
  assert.match(appSource, /getRoleDashboard\('\/api\/dashboard\/parent'\)/);
});

test('The retired parent welcome URL resolves directly to login or the authenticated dashboard', () => {
  assert.match(appSource, /if \(page === 'parent-welcome'\) \{\s*page = getCurrentUser\(\)\?\.role === 'parent' \? 'parent-dashboard' : 'parent-login';/);
  assert.doesNotMatch(appSource, /function renderParentWelcome\(/);
});

test('Parent account registration and email confirmation return to the protected family dashboard', () => {
  assert.match(authDialogSource, /redirectRoute: 'parent-dashboard'/);
  assert.match(authDialogSource, /expectedRole = role === 'tutor' \? 'educator' : 'parent'/);
  assert.match(authDialogSource, /continueToDashboard\('tutor-profile'\)/);
  assert.match(authDialogSource, /continueToDashboard\('child-dashboard'\)/);
  assert.match(authDialogSource, /if \(!session\) \{\s*setConfirmation\(/);
  assert.match(clientSource, /role === 'parent' && phone/);
  assert.match(clientSource, /\['index', 'profile', 'tutor-login', 'tutor-dashboard', 'tutor-profile', 'parent-dashboard'\]\.includes\(redirectRoute\)/);
  assert.match(callbackSource, /'tutor-dashboard', 'tutor-profile', 'parent-dashboard', 'parent-signup'\]\.includes\(next/);
  assert.match(callbackSource, /destination === 'parent-dashboard'[\s\S]*?\/parents\.html#\/parent-dashboard/);
});

test('Parent dashboard route stays in the authenticated server-backed family portal', () => {
  assert.doesNotMatch(appSource, /window\.location\.replace\('\/parent-dashboard\.html'\)/);
  assert.match(appSource, /if \(page === 'parent-dashboard'\) return renderParentDashboard\(\)/);
  assert.match(appSource, /getCurrentUser\(\)\?\.role !== 'parent'\) return renderParentAccess\(\)/);
});

test('Parent dashboard initializes user-scoped data and keeps its workspace navigation valid', () => {
  assert.match(appSource, /const PARENT_PORTAL_LINKS = \[/);
  assert.match(appSource, /const PARENT_PREFERENCES_KEY = 'idilewa-parent-preferences';/);
  assert.match(appSource, /function getParentPreferences\(\)/);
  assert.match(appSource, /let parentDashboardData = null;/);
  assert.match(appSource, /let parentDashboardLoading = false;/);
  assert.match(appSource, /let parentDashboardError = '';/);
  assert.match(appSource, /let parentDashboardRequest = 0;/);
  assert.match(appSource, /function synchronizeParentDashboardCache\(userId\)/);
  assert.match(appSource, /parentDashboardDataUserId !== user\.id/);
  assert.match(appSource, /\$\{brandLogo\(\)\}<\/a>\s*<nav class="family-sidebar-nav"/);
  assert.match(appSource, /<div class="family-workspace-main">/);
  assert.match(appSource, /aria-labelledby="family-dashboard-children-heading"/);
  assert.match(appSource, /class="family-dashboard-metrics"/);
  assert.match(appSource, /function renderParentWeeklyActivity/);
  assert.match(appSource, /family-dashboard-shortcut/);
  assert.match(appSource, /const parentPortal = currentUser\?\.role === 'parent'/);
  assert.match(appSource, /route: 'parent-dashboard', label: 'Overview'/);
  assert.match(appSource, /href="\/family-tasks\.html" class="family-sidebar-link"/);
  assert.match(dashboardDataSource, /weeklyActivity/);
  assert.match(styleSource, /\.family-workspace-parent-dashboard \.family-sidebar \{[^}]*background: #fff;/);
  assert.match(styleSource, /@media \(min-width: 960px\) \{\s*\.family-workspace-parent-dashboard \.family-dashboard-metrics \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/);
  assert.match(styleSource, /body\[data-page\^="parent-"\] \.family-sidebar-nav \{ display: none; \}/);
  assert.match(styleSource, /body\[data-page\^="parent-"\] #mobile-nav \{ grid-template-columns: repeat\(5, minmax\(0, 1fr\)\); \}/);
  assert.match(styleSource, /body\[data-page\^="parent-"\] \.mobile-nav\.mobile-bottom-navigation \{[\s\S]*?inset-inline: 10px;[\s\S]*?width: auto;[\s\S]*?transform: none;/);
  assert.match(styleSource, /@media \(max-width: 360px\) \{\s*body\[data-page\^="parent-"\] \.mobile-navigation-item \{ padding-inline: 2px; font-size: 10px; \}/);
  assert.match(styleSource, /body\[data-page\^="parent-"\] #idilewa-support-assistant \.id-support-launcher[\s\S]*?bottom: calc\(88px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(styleSource, /\.family-workspace-parent-dashboard \.family-child-card/);
});

test('Parent dashboard uses live family data without the local demo labels', () => {
  const dashboardRenderer = appSource.match(/function renderParentDashboard\(\) \{([\s\S]*?)\n  function renderParentGuardianApprovals/);
  assert.ok(dashboardRenderer, 'Parent dashboard renderer should be present');
  assert.match(dashboardRenderer[1], /Number\(child\.completedLessons\)/);
  assert.match(dashboardRenderer[1], /parentDashboardData\?\.guardianApprovals/);
  assert.match(dashboardRenderer[1], /if \(!hasDashboardData\) \{[\s\S]*?family-data-state/);
  assert.match(dashboardRenderer[1], /if \(!children\.length\) \{\s*return renderParentWorkspace[\s\S]*?renderParentDashboardSetup\(\)/);
  assert.ok(dashboardRenderer[1].indexOf('if (!children.length)') < dashboardRenderer[1].indexOf('const metrics'));
  assert.doesNotMatch(dashboardRenderer[1], /Your family space is ready/);
  assert.doesNotMatch(dashboardRenderer[1], /Local demo|Demo data|Rule-based demo|sample information/i);
  const setupRenderer = appSource.match(/function renderParentDashboardSetup\(\) \{([\s\S]*?)\n  function renderParentGuardianApprovals/);
  assert.ok(setupRenderer, 'The zero-child setup state should be present');
  assert.match(setupRenderer[1], /family-dashboard-setup/);
  assert.match(setupRenderer[1], /Add child profile/);
  assert.match(setupRenderer[1], /guardianApprovals/);
  assert.match(setupRenderer[1], /connectionRequests/);
  assert.match(styleSource, /\.family-workspace-parent-dashboard \.family-dashboard-setup-steps \{[\s\S]*?grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(styleSource, /@media \(max-width: 760px\)[\s\S]*?\.family-workspace-parent-dashboard \.family-dashboard-setup-steps \{ grid-template-columns: minmax\(0, 1fr\); \}/);
});

test('Parent views keep learner data behind guardian-approved authentication and consent', () => {
  assert.match(appSource, /getCurrentUser\(\)\?\.role !== 'parent'\) return renderParentAccess\(\)/);
  assert.match(appSource, /parent-withdraw-consent/);
  assert.match(appSource, /cancel-parent-subscription/);
  assert.match(appSource, /withdraw-child-consent/);
  assert.match(appSource, /renderParentBilling/);
  assert.match(appSource, /\/api\/payments\/cancel/);
  assert.match(appSource, /href="\/family-tasks\.html">Family Tasks/);
  assert.match(appSource, /Direct messages aren’t enabled yet/);
  assert.match(appSource, /PARENT_PORTAL_LINKS/);
});

test('Parent dashboard exposes pending child approvals with the requested orange treatment', () => {
  assert.match(appSource, /function renderParentGuardianApprovals\(\)/);
  assert.match(appSource, /data-parent-guardian-approval-form/);
  assert.match(appSource, /Approve &amp; email code|Approve & email code/);
  assert.match(parentDashboardSource, /guardianApprovals/);
  assert.match(parentDashboardSource, /\.eq\('parent_email', parentEmail\)/);
  assert.match(parentDashboardSource, /status\.eq\.pending,and\(status\.eq\.approved,code_sent_at\.is\.null\)/);
  assert.match(parentDashboardSource, /issue_guardian_access_code/);
  assert.match(parentDashboardSource, /mark_guardian_access_code_sent/);
  assert.match(styleSource, /\.family-guardian-approvals[\s\S]*?#e8ad7b/);
  assert.match(styleSource, /grid-template-columns: minmax\(0,1fr\);[\s\S]*?family-guardian-approval-item/);
});

test('Family portal is responsive and reuses existing project imagery', async () => {
  assert.match(styleSource, /@media \(max-width: 760px\)[\s\S]*?\.family-workspace \{ display: block; \}/);
  assert.match(styleSource, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.family-button/);
  assert.match(appSource, /family-learning\.jpg/);
  assert.match(viteSource, /'parents'/);
  await access(new URL('../public/assets/home-family-learning.jpg', import.meta.url));
});

test('parent profile picture uploads use private, parent-owned storage', () => {
  assert.match(appSource, /data-parent-avatar/);
  assert.match(appSource, /uploadParentProfileAvatar\(image, \{ expectedUserId: user\.id \}\)/);
  assert.match(clientSource, /export async function uploadParentProfileAvatar/);
  assert.match(clientSource, /\.eq\('role', 'parent'\)/);
  assert.match(parentAvatarMigrationSource, /bucket_id = 'tutor-profile-media'/);
  assert.match(parentAvatarMigrationSource, /storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::TEXT/);
  assert.match(parentAvatarMigrationSource, /storage\.foldername\(name\)\)\[2\] = 'avatar'/);
  assert.match(parentAvatarMigrationSource, /profiles\.role = 'parent'/);
  assert.match(appSource, /private parent account/);
});
