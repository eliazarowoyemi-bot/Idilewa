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
const phoneAlertsViewSource = await readFile(new URL('../src/phoneAlertsView.js', import.meta.url), 'utf8');
const phoneAlertsStyleSource = await readFile(new URL('../src/phoneAlerts.css', import.meta.url), 'utf8');

test('Family portal exposes landing, account, dashboard, learning and settings routes', () => {
  for (const route of [
    'families', 'parent-login', 'parent-signup', 'parent-dashboard', 'parent-children',
    'parent-progress', 'parent-rewards', 'parent-messages', 'parent-settings', 'parent-alerts'
  ]) {
    assert.match(appSource, new RegExp(`'${route}'`));
    assert.match(appSource, new RegExp(`case '${route}':`));
  }
  assert.match(appSource, /label: 'For Parents', route: 'families'/);
  assert.match(appSource, /import '\.\/src\/authDialogLoader\.js';/);
  assert.match(appSource, /if \(page === 'parent-login'\) return renderParentAccess\('signin'\);/);
  assert.match(appSource, /case 'parent-settings':\s*\n      case 'parent-alerts': return renderParentPortal\(page, params\);/);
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
  assert.match(authDialogSource, /beginMfaCheck\('tutor', user,[\s\S]*?'tutor-dashboard'\)/);
  assert.match(authDialogSource, /beginMfaCheck\('child', signedIn\.user,[\s\S]*?'child-dashboard'\)/);
  assert.match(authDialogSource, /if \(!session\) \{\s*setConfirmation\(/);
  assert.match(clientSource, /normalizedPhone \? \{ phone: normalizedPhone \}/);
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
  assert.match(appSource, /return `<div class="family-workspace family-workspace-parent-dashboard family-workspace-parent-dashboard-reference">/);
  assert.match(appSource, /const sidebarBrand = `\$\{brandLogo\(\)\}<small>Parent Dashboard<\/small>`/);
  assert.match(appSource, /\$\{sidebarBrand\}<\/a>\s*<nav class="family-sidebar-nav"/);
  assert.match(appSource, /<div class="family-workspace-main">/);
  assert.match(appSource, /aria-labelledby="family-reference-children-heading"/);
  assert.match(appSource, /class="family-reference-metrics"/);
  assert.match(appSource, /function renderParentWeeklyActivity/);
  assert.match(appSource, /family-reference-module/);
  assert.match(appSource, /const parentPortal = currentUser\?\.role === 'parent'/);
  assert.match(appSource, /route: 'parent-dashboard', label: 'Overview'/);
  assert.match(appSource, /const links = PARENT_DASHBOARD_NAV\.map\(\(item\) => navLink\(item, 17, 'family-sidebar-link'\)\)\.join\(''\);/);
  assert.match(appSource, /const drawerLinks = PARENT_DASHBOARD_NAV\.map\(\(item\) => navLink\(item, 18, 'family-drawer-link'\)\)\.join\(''\);/);
  assert.match(appSource, /function parentNavHref\(item\) \{\s*if \(item\.href\) return item\.href;\s*return `#\/\$\{item\.route\}\$\{item\.section \? `\?section=\$\{item\.section\}` : ''\}`;/);
  assert.match(dashboardDataSource, /weeklyActivity/);
  assert.match(styleSource, /\.family-workspace-parent-dashboard \.family-sidebar \{[^}]*background: #FFFFFF;/i);
  assert.match(styleSource, /\.family-reference-metrics \{[\s\S]*?grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(styleSource, /body\[data-page\^="parent-"\] \.family-sidebar-nav \{ display: none; \}/);
  assert.doesNotMatch(styleSource, /body\[data-page\^="parent-"\] #mobile-nav \{ grid-template-columns/);
  assert.match(styleSource, /\.family-drawer\.is-open \.family-drawer-backdrop \{ opacity: 1; \}/);
  assert.match(styleSource, /\.family-drawer\.is-open \.family-drawer-panel \{ transform: translate3d\(0, 0, 0\); \}/);
  assert.match(styleSource, /body\.parent-drawer-open \{ overflow: hidden; \}/);
  assert.match(styleSource, /@media \(max-width: 959px\) \{\s*body\[data-page\^="parent-"\] \.family-topbar-menu \{/);
  assert.match(styleSource, /body\[data-page\^="parent-"\] #idilewa-support-assistant \.id-support-launcher \{\s*bottom: calc\(20px \+ env\(safe-area-inset-bottom, 0px\)\);\s*\}/);
  assert.match(styleSource, /\.family-workspace-parent-dashboard \.family-child-card/);
  for (const label of ['My children', 'Learning progress', 'Tutorship', 'Family tasks', 'Rewards', 'Parental controls', 'Phone alerts', 'Settings']) {
    assert.match(appSource, new RegExp(`label: '${label}'`));
  }
  assert.match(appSource, /<button class="family-topbar-menu" type="button" data-action="toggle-parent-drawer" aria-label="Open menu" aria-expanded="false" aria-controls="parent-drawer">/);
  assert.match(appSource, /<div class="family-drawer" id="parent-drawer" hidden>/);
  assert.match(appSource, /<nav class="family-drawer-nav" aria-label="Family portal">\$\{drawerLinks\}<\/nav>/);
  assert.match(appSource, /route: 'parent-alerts', label: 'Phone alerts'/);
  assert.match(appSource, /function renderParentPhoneAlerts\(\)/);
  assert.match(phoneAlertsViewSource, /data-phone-alerts-label/);
  assert.match(phoneAlertsStyleSource, /\.pa-list-icon \{[^}]*align-items: center;[^}]*justify-content: center;/);
  assert.match(phoneAlertsStyleSource, /\.pa-list-icon svg \{[^}]*width: 18px;[^}]*height: 18px;/);
  assert.match(phoneAlertsStyleSource, /\.pa-link svg \{[^}]*width: 14px;[^}]*height: 14px;/);
  assert.doesNotMatch(phoneAlertsStyleSource, /\.pa-list span \{/);
  assert.match(appSource, /case 'toggle-parent-drawer':/);
  assert.match(appSource, /case 'close-parent-drawer':/);
  assert.match(appSource, /if \(!parentDrawerIsOpen\(\)\) return;/);
  assert.match(appSource, /if \(event\.key === 'Escape'\) \{\s*event\.preventDefault\(\);\s*closeParentDrawer\(\{ restoreFocus: true \}\);/);
  assert.match(appSource, /if \(event\.key !== 'Tab'\) return;/);
  assert.match(appSource, /document\.body\.appendChild\(parentDrawerNode\)/);
});

test('Parent dashboard renders only live family data', () => {
  const dashboardRenderer = appSource.match(/function renderParentDashboard\(\) \{([\s\S]*?)\n  function renderParentGuardianApprovals/);
  assert.ok(dashboardRenderer, 'Parent dashboard renderer should be present');
  const dashboard = dashboardRenderer[1];
  assert.doesNotMatch(appSource, /PARENT_DASHBOARD_SAMPLE_/, 'no simulated dashboard fixtures may ship');
  assert.doesNotMatch(appSource, /parentDashboardSample/, 'no simulated dashboard state may ship');
  assert.doesNotMatch(appSource, /Adunni/, 'sample children must not be hardcoded');
  assert.doesNotMatch(appSource, /Ms\. Amina/, 'sample tutor lessons must not be hardcoded');
  assert.doesNotMatch(appSource, /Choose A Storybook/, 'sample reward requests must not be hardcoded');
  assert.match(dashboard, /familyChildren\(\)/);
  assert.match(dashboard, /renderParentWeeklyActivity\(selected, hasDashboardData\)/);
  assert.match(dashboard, /renderParentRecentActivity\(selected, hasDashboardData\)/);
  assert.match(dashboard, /guardianApprovals/);
  assert.match(dashboard, /connectionRequests/);
  assert.match(dashboard, /averageVoiceScore/);
  assert.match(dashboard, /Nothing Needs Your Attention Right Now/);
  assert.match(appSource, /No Child Profiles Yet\. Add A Child To Start Their Learning Journey\./);
  assert.match(appSource, /Loading Your Family/);
  assert.match(appSource, /Learning Data/);
  assert.match(dashboard, /Lessons This Week/);
  assert.match(dashboard, /Lessons Completed/);
  assert.match(dashboard, /Pending Approvals/);
  assert.match(dashboard, /Action Centre/);
  assert.match(dashboard, /Recent Activity/);
  assert.doesNotMatch(dashboard, /Active Learning/);
  assert.doesNotMatch(dashboard, /37m/);
  assert.doesNotMatch(dashboard, /data-parent-dashboard-filter="period"/);
  assert.doesNotMatch(appSource, /Rule-based demo/);
  assert.doesNotMatch(appSource, /Local demo/);
  assert.match(appSource, /class="family-topbar-home" href="\/\?visit=home" aria-label="Ìdíléwa home"/);
  assert.match(appSource, /const PARENT_DASHBOARD_NAV = \[\s*\{ href: '\/\?visit=home', label: 'Home', icon: 'home' \}/);
  assert.match(appSource, /class="family-topbar-actions family-topbar-actions-dashboard"/);
  assert.match(styleSource, /body\[data-page\^="parent-"\] \.family-workspace-parent-dashboard-reference \.family-sidebar \{ display: none; \}/);
  assert.match(styleSource, /\.family-workspace-parent-dashboard-reference \.family-topbar-actions-dashboard \{\s*grid-area: 1 \/ 2;/);
  assert.match(appSource, /data-parent-dashboard-filter="child"/);
  assert.match(appSource, /if \(el\.matches\('\[data-parent-dashboard-filter\]'\)\)/);
  assert.match(appSource, /parentDashboardChildFilter = el\.value;/);
  assert.match(appSource, /getRoleDashboard\('\/api\/dashboard\/parent'\)/);
  assert.match(appSource, /function renderParentChildren\(\) \{[\s\S]*?familyChildren\(\)/);
  assert.match(appSource, /function renderParentProgress\(params = \{\}\) \{[\s\S]*?familyChildren\(\)/);
  assert.match(appSource, /getCurrentUser\(\)\?\.role !== 'parent'\) return renderParentAccess\(\)/);
  assert.doesNotMatch(appSource, /function renderParentDashboardSetup\(/);
  assert.doesNotMatch(styleSource, /family-dashboard-setup/);
});

test('parent learning cards link to their working destination screens', () => {
  for (const [label, href] of [
    ['Language Academy', '/voice_lessons.html'],
    ['Sounds and Vowels', '/voice_lessons.html#/voice-audio'],
    ['AI Conversation', '/ai-conversation.html'],
    ['Coding Academy', '/development-center.html'],
    ['Unified Games Hub', '/kids.html'],
    ['Vocabulary Champions', '/voice_lessons.html#/voice-translation'],
    ['Presentation Champions', '/heritage-library.html'],
    ['Heritage Stories', '/heritage-library.html'],
    ['Mathematics', '/mathematics-champions.html'],
    ['World Builder', '/creative-studio.html'],
    ['Life Adventures', '/milestone-achievement.html'],
  ]) {
    assert.match(appSource, new RegExp(`label: '${label}'.*href: '${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`));
  }
  assert.match(appSource, /class="family-reference-module" href="\$\{item\.href\}"/);
});

test('every parent menu entry opens a destination of its own', () => {
  const navStart = appSource.indexOf('const PARENT_DASHBOARD_NAV = [');
  assert.ok(navStart > -1, 'the parent menu is declared');
  const navEnd = appSource.indexOf('\n  ];', navStart);
  assert.ok(navEnd > navStart, 'the parent menu closes before the modules');
  const entries = [...appSource.slice(navStart, navEnd).matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]);
  assert.equal(entries.length, 11, 'eleven menu entries');
  const destinations = entries.map((entry) => {
    const href = entry.match(/href: '([^']+)'/)?.[1];
    const route = entry.match(/route: '([^']+)'/)?.[1];
    const section = entry.match(/section: '([^']+)'/)?.[1];
    return href || `${route}${section ? `:${section}` : ''}`;
  });
  assert.equal(new Set(destinations).size, destinations.length, 'no two entries open the same screen');
  assert.ok(destinations.includes('/?visit=home'), 'Home opens the public homepage');
  assert.ok(destinations.includes('/family-tasks.html'), 'Family tasks opens its own page');
  assert.ok(destinations.includes('/payment.html'), 'Payment opens the checkout page');
  assert.ok(destinations.includes('parent-settings:controls'), 'Parental controls opens its own panel');
  assert.ok(destinations.includes('parent-alerts'), 'Phone alerts opens its own page');
});

test('Parental controls is a real destination inside settings, not a copy of Settings', () => {
  assert.match(appSource, /\{ route: 'parent-settings', section: 'controls', label: 'Parental controls', icon: 'shield' \}/);
  assert.doesNotMatch(appSource, /\{ route: 'parent-settings', label: 'Parental controls'/);
  assert.match(appSource, /function renderParentSettings\(params = \{\}\) \{\s*const controlsView = params\.section === 'controls';/);
  assert.match(appSource, /id="family-parental-controls"/);
  assert.match(appSource, /activeKey: controlsView \? 'parent-settings:controls' : 'parent-settings'/);
  assert.match(appSource, /crumb: controlsView \? 'Parental controls' : undefined/);
  assert.match(appSource, /data-section="\$\{item\.section\}"/);
  assert.match(appSource, /document\.getElementById\('family-parental-controls'\)\?\.scrollIntoView/);
  assert.match(styleSource, /\.family-controls-panel \{ grid-column: 1 \/ -1; padding: 16px 15px 6px; scroll-margin-top: 88px; \}/);
});

test('parent learning cards never send a signed-in parent back to the dashboard', () => {
  const modules = appSource.slice(appSource.indexOf('const PARENT_DASHBOARD_MODULES'));
  const list = modules.slice(0, modules.indexOf('];'));
  assert.doesNotMatch(list, /\/\?view=/);
  assert.doesNotMatch(list, /href: '\/heritage-library'/);
});

test('the Rewards menu item opens the family rewards view, not the Life Adventures game', () => {
  assert.match(appSource, /'parent-progress', 'parent-rewards', 'parent-messages'/);
  assert.match(appSource, /'parent-rewards': 'Rewards'/);
  assert.match(appSource, /case 'parent-rewards':/);
  assert.match(appSource, /if \(page === 'parent-rewards'\) return renderParentRewards\(\);/);
  assert.match(appSource, /\{ route: 'parent-rewards', label: 'Rewards', icon: 'star' \}/);
  assert.doesNotMatch(appSource, /\{ href: '\/milestone-achievement\.html', label: 'Rewards'/);
  assert.match(appSource, /<a href="#\/parent-rewards" data-route="parent-rewards" aria-label="View All Rewards">/);
});

test('rewards artwork comes from the approved scene set and badges count saved activity only', () => {
  assert.match(appSource, /const heroArt = V5_ASSETS\.sceneCraftProud;/);
  assert.match(appSource, /<img src="\$\{heroArt\.sm\}" srcset="\$\{heroArt\.srcset\}"/);
  for (const art of ['vocabulary', 'academy', 'coding', 'presentation', 'life', 'money']) {
    assert.match(appSource, new RegExp(`art: '${art}'`));
  }
  assert.match(appSource, /const value = Math\.floor\(Number\(child\?\.\[metric\]\)\);/);
  assert.match(appSource, /earned: rewardCount\(child, badge\.metric\) >= badge\.target/);
  assert.match(appSource, /<article class="family-reward-badge\$\{badge\.earned \? ' is-earned' : ''\}">/);
  assert.match(appSource, /Rewards begin once this child signs in on their own learner account\./);
  assert.match(appSource, /Rewards are counted from saved learning activity only\./);
});

test('rewards stay readable on a phone', () => {
  assert.match(styleSource, /\.family-reward-badges \{ margin-top: 14px; display: grid; grid-template-columns: repeat\(6, minmax\(0,1fr\)\); gap: 8px; \}/);
  assert.match(styleSource, /@media \(max-width: 760px\) \{\s*\.family-rewards-hero \{ grid-template-columns: minmax\(0,1fr\); padding: 16px; gap: 14px; \}/);
  assert.match(styleSource, /\.family-reward-badges \{ grid-template-columns: repeat\(3, minmax\(0,1fr\)\); \}/);
  assert.match(styleSource, /\.family-rewards-hero-art \{ order: -1;/);
  assert.match(styleSource, /\.family-rewards-note \{ grid-template-columns: minmax\(0,1fr\);/);
});

test('modules without an interface yet read as coming soon instead of linking nowhere', () => {
  assert.match(appSource, /label: 'African Farm', icon: 'leaf', soon: true/);
  assert.match(appSource, /<span class="family-reference-module is-soon">/);
  assert.match(appSource, /<small>Coming soon<\/small>/);
  assert.match(styleSource, /\.family-reference-module\.is-soon\b/);
});

test('Parent views keep learner data behind guardian-approved authentication', () => {
  assert.match(appSource, /getCurrentUser\(\)\?\.role !== 'parent'\) return renderParentAccess\(\)/);
  assert.match(appSource, /parent-withdraw-consent/);
  assert.match(appSource, /cancel-parent-subscription/);
  assert.doesNotMatch(appSource, /withdraw-child-consent/);
  assert.match(appSource, /renderParentBilling/);
  assert.match(appSource, /\/api\/payments\/cancel/);
  assert.match(appSource, /href: '\/family-tasks\.html', label: 'Family tasks'/);
  assert.match(appSource, /Family chat is on\./);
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

test('Parent and tutor portal rerenders stay visually stable', () => {
  assert.match(appSource, /const routeChanged = outgoingPage !== page;/);
  assert.match(appSource, /if \(routeChanged && !page\.startsWith\('parent'\) && !page\.startsWith\('tutor'\)\) \{\s*void mainElement\.offsetWidth;\s*mainElement\.classList\.add\('route-enter'\);\s*\}/);
  assert.match(styleSource, /html \{[^}]*scrollbar-gutter:\s*stable;/);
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

test('the family labels keep the casing they are written in', async () => {
  const skinSource = await readFile(new URL('../src/dashboardSkin.css', import.meta.url), 'utf8');
  for (const [name, css] of [['styles.css', styleSource], ['dashboardSkin.css', skinSource]]) {
    const rule = css.match(/\.family-eyebrow\s*\{[^}]*\}/);
    assert.ok(rule, `${name} styles .family-eyebrow`);
    assert.match(rule[0], /text-transform:\s*none/, `${name} must not shout "My Children" or "Delete profile"`);
    assert.doesNotMatch(rule[0], /uppercase/);
  }

  const guard = styleSource.match(/\/\* The family portal keeps its labels as written[\s\S]*?family-text-link\) \{ text-transform: none; \}/);
  assert.ok(guard, 'the family casing guard is in styles.css');
  assert.match(guard[0], /\.family-workspace h1/);
  assert.match(guard[0], /#app \.family-workspace :is\(button, a\.family-button, \.family-text-link\)/);
  assert.match(guard[0], /#modal-root \.family-portal-modal :is\(button, a\.family-button, \.family-text-link\)/);
  assert.doesNotMatch(guard[0], /uppercase/);

  for (const label of ['My Children', 'Delete profile']) {
    assert.equal(appSource.includes(label), true, `missing label ${label}`);
  }
  assert.doesNotMatch(appSource, /My children<|DELETE PROFILE/);
});

test('Parent Settings carry the only in-portal route to account deletion', () => {
  assert.match(
    appSource,
    /<strong>Delete Account<\/strong><p>Permanently Delete Your Family Account[\s\S]*?class="family-button family-button-danger" href="\/delete-account\.html">Delete Account<\/a>/,
    'the family dashboard must offer deletion from its settings',
  );
});

test('the delete action keeps its own label and its danger treatment', async () => {
  const skinSource = await readFile(new URL('../src/dashboardSkin.css', import.meta.url), 'utf8');
  assert.match(
    styleSource,
    /\.family-setting-row > \.family-button[^{]*\{[^}]*flex: 0 0 auto; white-space: nowrap/,
    'a row button must not be squeezed into wrapping its label',
  );
  assert.match(
    styleSource,
    /\.family-setting-row, \.tutor-setting-row \{ flex-wrap: wrap; \}/,
    'small screens must let the button drop below the copy instead of overflowing',
  );
  assert.match(
    skinSource,
    /body:not\(\.id-app\) \.family-button\.family-button-danger \{/,
    'the danger skin must out-rank the shared button skin that :is() makes heavier',
  );
});

test('the parent dashboard lists a child created in the portal only once', () => {
  assert.match(
    parentDashboardSource,
    /mergeParentChildren\(\{ learners: learnerChildren, managedChildren, childIdByLearner \}\)/,
    'the guardian profile and its learner sign-in must be joined into one card',
  );
  assert.doesNotMatch(
    parentDashboardSource,
    /\.\.\.metrics\.map\(\(child\) => \(\{ \.\.\.child, name: aliases/,
    'listing the analytics copy beside the managed profile is what duplicated the child',
  );
});
