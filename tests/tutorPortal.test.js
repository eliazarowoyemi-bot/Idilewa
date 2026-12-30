import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { normalizeEducatorProfile } from '../src/supabaseClient.js';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const authDialogSource = await readFile(new URL('../src/authDialog.js', import.meta.url), 'utf8');
const styleSource = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const supabaseClientSource = await readFile(new URL('../src/supabaseClient.js', import.meta.url), 'utf8');
const authCallbackSource = await readFile(new URL('../src/authCallback.js', import.meta.url), 'utf8');
const tutorNavigationSource = await readFile(new URL('../src/tutorNavigation.js', import.meta.url), 'utf8');
const migrationSource = await readFile(new URL('../supabase/migrations/20261126141500_open_educator_registration.sql', import.meta.url), 'utf8');
const tutorProfileMigrationSource = await readFile(new URL('../supabase/migrations/20261127120000_private_tutor_profiles.sql', import.meta.url), 'utf8');
const workspaceSource = await readFile(new URL('../src/tutorWorkspace.js', import.meta.url), 'utf8');
const portalSource = await readFile(new URL('../educator-portal.html', import.meta.url), 'utf8');
const legacyWorkspacePage = await readFile(new URL('../tutor-workspace.html', import.meta.url), 'utf8');
const viteConfigSource = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');
const bridgeSource = await readFile(new URL('../src/tutorLiveData.js', import.meta.url), 'utf8');

test('Tutor Portal provides independent routes for every supplied interface', () => {
  for (const route of [
    'tutor', 'tutor-login', 'tutor-signup', 'tutor-dashboard', 'tutor-find-child',
    'tutor-consent', 'tutor-students', 'tutor-lesson', 'tutor-messages',
    'tutor-profile', 'tutor-availability', 'tutor-settings', 'tutor-alerts'
  ]) {
    assert.match(appSource, new RegExp(`'${route}'`));
    assert.match(appSource, new RegExp(`case '${route}':`));
  }
  assert.match(appSource, /label: 'For Tutors', route: 'tutor'/);
  assert.match(appSource, /import '\.\/src\/authDialogLoader\.js';/);
  assert.match(appSource, /if \(page === 'tutor-login' \|\| page === 'tutor-signup'\) return renderTutorAuthFallback\(page\);/);
  assert.match(authDialogSource, /data-auth-form="tutor"/);
});

test('tutor landing, authentication, and workspace link back to the main Idilewa home', () => {
  assert.match(appSource, /function renderTutorHomeLink\(\)[\s\S]*?href="\/\?visit=home" aria-label="Go to Idilewa home"/);
  assert.doesNotMatch(appSource, /renderAuthRoutePlaceholder/);
  assert.match(appSource, /tutor-topbar-home[^>]*href="\/\?visit=home"/);
});

test('tutor routes hide the empty global header and restore it for other routes', () => {
  const headerSource = appSource.slice(
    appSource.indexOf('function renderHeader'),
    appSource.indexOf('function renderMobileNav'),
  );
  assert.match(headerSource, /const siteHeader = document\.getElementById\('site-header'\)/);
  assert.match(headerSource, /siteHeader\.hidden = page\.startsWith\('tutor'\)/);
  assert.match(headerSource, /siteHeader\.innerHTML = ''/);
});

test('educator registration is open and preserves profile validation and child approval', () => {
  assert.doesNotMatch(authDialogSource, /verifyEducatorInvite|id-auth-tutor-invite|inviteCode/);
  assert.match(authDialogSource, /role: 'educator',\s*educatorProfile/);
  assert.match(authDialogSource, /educatorProfile:/);
  assert.doesNotMatch(supabaseClientSource, /educatorInviteId|educator_invite_id/);
  assert.match(supabaseClientSource, /role === 'educator'[\s\S]*?normalizeEducatorProfile\(educatorProfile\)/);
  assert.match(supabaseClientSource, /teaching_subject: normalizedEducatorProfile\.teachingSubject/);
  assert.match(supabaseClientSource, /safeguarding_accepted_at: new Date\(\)\.toISOString\(\)/);
  assert.match(migrationSource, /IF v_role = 'child' THEN[\s\S]*?guardian_access_requests/);
  assert.doesNotMatch(migrationSource, /educator_invites|educator_invite_id/);
  assert.match(authCallbackSource, /'tutor-login'/);
  assert.match(authDialogSource, /redirectRoute: 'tutor-dashboard'/);
});

test('educator signup captures and validates profile details before authentication', () => {
  const profile = normalizeEducatorProfile({
    country: ' Nigeria ',
    timeZone: 'Africa/Lagos',
    teachingSubject: 'Yorùbá',
    teachingExperience: '4–7 years',
    qualifications: '  Classroom and community teaching  ',
  });
  assert.deepEqual(profile, {
    country: 'Nigeria',
    timeZone: 'Africa/Lagos',
    teachingSubject: 'Yorùbá',
    teachingExperience: '4–7 years',
    qualifications: 'Classroom and community teaching',
  });
  assert.throws(() => normalizeEducatorProfile({ ...profile, teachingSubject: 'Learner records' }), /teaching subject/);
  assert.throws(() => normalizeEducatorProfile({ ...profile, qualifications: 'x'.repeat(601) }), /600 characters/);
  assert.match(authDialogSource, /name="firstName"/);
  assert.match(authDialogSource, /name="lastName"/);
  assert.match(authDialogSource, /name="timeZone"/);
  assert.match(authDialogSource, /name="teachingExperience"/);
});

test('legacy tutor application and dashboard navigation enter real educator auth routes', () => {
  assert.match(tutorNavigationSource, /createPortalLink\('tutor-signup', 'Become a Tutor'\)/);
  assert.doesNotMatch(tutorNavigationSource, /invitation code/);
  assert.match(tutorNavigationSource, /createPortalLink\('tutor-dashboard', 'Tutor Dashboard'\)/);
  assert.match(tutorNavigationSource, /link\.href = `\.\/educator-portal\.html#\/\$\{route\}`/);
  assert.doesNotMatch(tutorNavigationSource, /link\.href = `\.\/index\.html#\//);
  assert.match(tutorNavigationSource, /applicationForm\.replaceWith\(signupPanel\)/);
  assert.doesNotMatch(tutorNavigationSource, /Preview Application/);
});

test('learner connections use guardian approval and educator-only dashboard data', () => {
  assert.match(appSource, /submitEducatorConnectionRequest\(childEmail\)/);
  assert.match(appSource, /getRoleDashboard\('\/api\/dashboard\/educator'\)/);
  assert.match(workspaceSource, /A parent or guardian must approve this connection before any learner details are shared/);
  assert.match(workspaceSource, /request\.status === 'approved'/);
  assert.match(workspaceSource, /Tutor messaging is not enabled yet/);
});

test('Tutor Portal has responsive layouts and functional availability and preference controls', () => {
  assert.match(styleSource, /\.tutor-workspace\s*\{[^}]*grid-template-columns:\s*195px/s);
  assert.match(styleSource, /@media \(max-width: 760px\)[\s\S]*?\.tutor-workspace\s*\{[^}]*display:\s*block/s);
  assert.match(appSource, /data-form="tutor-availability"/);
  assert.match(appSource, /localStorage\.setItem\(TUTOR_AVAILABILITY_KEY/);
  assert.match(appSource, /data-action="tutor-toggle-preference"/);
});

test('Sign-in verification does not offer a skip option', () => {
  assert.doesNotMatch(authDialogSource, /data-auth-action="skip-mfa"/);
});

test('tutor workspace navigation covers every tutor section and loads live data', () => {
  for (const section of [
    'Overview', 'Connection Requests', 'My Learners', 'Messages', 'Lesson Calendar',
    'Live Classroom', 'Lesson Planner', 'Assessments', 'Homework', 'Earnings',
    'Profile & Availability', 'Notifications',
  ]) {
    assert.match(workspaceSource, new RegExp(`'${section}'`));
  }
  assert.match(workspaceSource, /data-action="nav"/);
  assert.match(workspaceSource, /fetch\('\/api\/dashboard\/educator'/);
  assert.match(workspaceSource, /decideEducatorTeachingRequest/);
  assert.match(workspaceSource, /supabase\.auth\.getSession\(\)/);
  assert.match(workspaceSource, /location\.replace\(LOGIN\)/);
  assert.match(workspaceSource, /supabase\.auth\.signOut\(\)/);
});

test('tutor workspace books live Zoom lessons with details and duration', () => {
  assert.match(workspaceSource, /id="bookingForm"/);
  assert.match(workspaceSource, /createEducatorZoomMeeting/);
  for (const field of ['topic', 'date', 'time', 'duration', 'details']) {
    assert.match(workspaceSource, new RegExp(`name="${field}"`));
  }
  assert.match(workspaceSource, /What will you teach\?/);
  assert.match(workspaceSource, /durationMinutes/);
  assert.match(workspaceSource, /start_url/);
  assert.match(workspaceSource, /join_url/);
});

test('the tutor dashboard is the V3 workspace wired to live data', () => {
  assert.doesNotMatch(appSource, /function renderTutorDashboard/);
  assert.doesNotMatch(appSource, /id-tutor-dashboard/);
  assert.match(appSource, /window\.location\.replace\('\/educator-portal\.html'\)/);
  assert.match(portalSource, /<main id="main" class="main">/);
  assert.match(portalSource, /const sections=\[\['Overview'/);
  assert.match(portalSource, /\['Phone alerts'/);
  assert.match(portalSource, /data-phone-alerts-label/);
  assert.match(portalSource, /Tutor Workspace V3/);
  assert.doesNotMatch(portalSource, /Standalone tutor prototype/);
  assert.doesNotMatch(portalSource, /Sample data and simulated services/);
});

test('only the tutor dashboard receives the live data bridge', () => {
  assert.match(viteConfigSource, /name: 'idilewa-tutor-live-data'/);
  assert.match(viteConfigSource, /src: '\/src\/tutorLiveData\.js'/);
  assert.match(viteConfigSource, /route !== 'educator-portal'/);
  assert.doesNotMatch(portalSource, /tutorLiveData\.js/);
});

test('the API backed workspace stays reachable for feedback and Zoom flows', () => {
  assert.match(legacyWorkspacePage, /src="\.\/src\/tutorWorkspace\.js"/);
  assert.match(viteConfigSource, /'tutor-workspace'/);
});

test('educator profiles and private images are scoped to the signed-in tutor', () => {
  assert.match(workspaceSource, /updateEducatorProfile\(/);
  assert.match(workspaceSource, /expectedUserId: state\.user\.id/);
  assert.match(supabaseClientSource, /export async function updateEducatorProfile/);
  assert.match(supabaseClientSource, /\.eq\('id', user\.id\)[\s\S]*?\.eq\('role', 'educator'\)/);
  assert.match(supabaseClientSource, /createSignedUrl\(path, 60 \* 60\)/);
  assert.match(supabaseClientSource, /upsert: false/);
  assert.match(tutorProfileMigrationSource, /'tutor-profile-media'[\s\S]*?FALSE/);
  assert.match(tutorProfileMigrationSource, /CREATE POLICY "Educators can read their own tutor profile media"[\s\S]*?auth\.uid\(\)::TEXT/);
  assert.match(tutorProfileMigrationSource, /CREATE POLICY "Educators can upload their own tutor profile media"[\s\S]*?auth\.uid\(\)::TEXT/);
  assert.match(tutorProfileMigrationSource, /CREATE POLICY "Educators can remove their own tutor profile media"[\s\S]*?auth\.uid\(\)::TEXT/);
});

test('Tutor Settings carry account deletion and style it as destructive', () => {
  assert.match(
    appSource,
    /<strong>Delete Account<\/strong><p>Permanently Delete Your Educator Account[\s\S]*?class="tutor-button tutor-button-danger" href="\/delete-account\.html">Delete Account<\/a>/,
    'the educator dashboard must offer deletion from its settings',
  );
  assert.match(styleSource, /\.tutor-button-danger \{ color: #b42318;/);
});

test('the tutor clears old lessons in a batch instead of letting the list pile up', () => {
  assert.match(portalSource, /let lessonsSelected=new Set\(\)/);
  assert.match(portalSource, /function lessonsToolbar\(\)/, 'the lessons panel needs its own toolbar');
  assert.match(portalSource, /btn\('Select lessons','lesson-select'\)/, 'selecting starts from one button');
  assert.match(portalSource, /'Select all','lesson-select-all'/, 'the whole history can be picked at once');
  assert.match(portalSource, /data-action="lesson-delete"/, 'the batch is deleted with one action');
  assert.match(portalSource, /data-action="lesson-toggle" data-id=/, 'each lesson card can be picked on its own');
  assert.match(portalSource, /if\(a==='lesson-delete'\)\{deleteLessons\(\);return\}/);
  assert.match(portalSource, /async function deleteLessons\(\)/, 'deleting asks the server, it does not hide cards locally');
  assert.match(portalSource, /window\.idilewaDeleteMeetings/, 'the live tutor deletes through the signed-in API');
  assert.match(portalSource, /confirm\('Delete '\+ids\.length\+' lesson/, 'a permanent delete is confirmed first');
  // Both lesson panels carry the toolbar, so history and upcoming lessons clear the same way.
  assert.match(portalSource, /if\(expanded==='upcoming'\)\{let list=bookings\(\);[\s\S]*?lessonsToolbar\(\)/);
  assert.match(portalSource, /if\(expanded==='completed'\)\{title='Completed Lesson History';body=lessonsToolbar\(\)/);
  assert.match(portalSource, /\.lesson-toolbar\{display:flex/);
  assert.match(portalSource, /\.lesson-pick\{display:flex/);
});

test('the live bridge deletes lessons through the educator API and reloads the dashboard', () => {
  assert.match(bridgeSource, /function exposeLessonCleanup\(\)/);
  assert.match(bridgeSource, /action: 'delete-lessons'/);
  assert.match(bridgeSource, /await hydrate\(\);\n    return data;/);
  assert.match(bridgeSource, /exposeLessonCleanup\(\);/);
});
