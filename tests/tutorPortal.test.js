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

test('Tutor Portal provides independent routes for every supplied interface', () => {
  for (const route of [
    'tutor', 'tutor-login', 'tutor-signup', 'tutor-dashboard', 'tutor-find-child',
    'tutor-consent', 'tutor-students', 'tutor-lesson', 'tutor-messages',
    'tutor-profile', 'tutor-availability', 'tutor-settings'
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
  assert.match(appSource, /function renderTutorHomeLink\(\)[\s\S]*?href="\/" aria-label="Go to Idilewa home"/);
  assert.doesNotMatch(appSource, /renderAuthRoutePlaceholder/);
  assert.match(appSource, /tutor-topbar-home[^>]*href="\/"/);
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
  assert.match(appSource, /student details are not available|No learner information is shared before consent/);
  assert.match(appSource, /A parent or guardian must approve before any learner details are shared/);
  assert.match(appSource, /Messages aren’t enabled in this portal yet/);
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

test('tutor dashboard menu opens an accessible navigation dialog for all tutor interfaces', () => {
  const dashboardSource = appSource.slice(appSource.indexOf('function renderTutorDashboard'), appSource.indexOf('function renderTutorFindChild'));
  assert.match(dashboardSource, /aria-controls="id-tutor-navigation"/);
  assert.match(dashboardSource, /<dialog class="id-tutor-navigation" id="id-tutor-navigation"/);
  assert.match(dashboardSource, /data-route="\$\{item\.route\}"/);
  for (const route of [
    'tutor-dashboard', 'tutor-find-child', 'tutor-students', 'tutor-consent',
    'tutor-lesson', 'tutor-messages', 'tutor-profile', 'tutor-availability', 'tutor-settings',
  ]) {
    assert.match(appSource, new RegExp(`route: '${route}'`));
  }
  assert.match(appSource, /case 'tutor-menu': \{[\s\S]*?menu\.showModal\(\)/);
  assert.match(appSource, /function closeTutorMenu\(\)/);
  assert.doesNotMatch(appSource, /case 'tutor-menu': \{\s*el\.setAttribute\('aria-expanded'[\s\S]*?navigate\('tutor-profile'\)/);
});

test('tutor dashboard creates Zoom lessons inline with details and a copyable link', () => {
  const dashboardSource = appSource.slice(appSource.indexOf('function renderTutorDashboard'), appSource.indexOf('function renderTutorFindChild'));
  assert.match(dashboardSource, /data-action="create-zoom-meeting"/);
  assert.match(dashboardSource, /\$\{renderTutorZoomLessons\(\)\}/);
  assert.match(appSource, /data-form="tutor-zoom-lesson"/);
  for (const field of ['learner', 'topic', 'details', 'date', 'time', 'durationMinutes']) {
    assert.match(appSource, new RegExp(`name="${field}"`));
  }
  assert.match(appSource, /What will you teach\?/);
  assert.doesNotMatch(appSource, /data-action="copy-zoom-link"/);
  assert.match(appSource, /data-action="send-zoom-meeting-email"/);
  assert.match(appSource, /Send to parent and child/);
  assert.match(appSource, /Waiting for others to join/);
  assert.match(appSource, /showZoomLessonReady\(lesson\)/);
  assert.doesNotMatch(appSource, /window\.location\.assign\(zoomUrl\)/);
  assert.match(styleSource, /\.zoom-lesson-copy-field/);
  assert.match(styleSource, /\.id-tutor-zoom-lesson-list/);
});

test('tutor dashboard removes the lesson route CTA and uses a wide desktop layout', () => {
  const dashboardSource = appSource.slice(appSource.indexOf('function renderTutorDashboard'), appSource.indexOf('function renderTutorFindChild'));
  assert.doesNotMatch(dashboardSource, /Start or Schedule Lesson/);
  assert.match(dashboardSource, /data-action="create-zoom-meeting"/);
  assert.match(styleSource, /\.id-tutor-main \{[^}]*box-sizing: border-box;[^}]*width: min\(1560px, 100%\);/);
  assert.match(styleSource, /\.id-tutor-main \{[^}]*padding: 22px clamp\(22px, 3vw, 36px\) 92px;/);
  assert.match(styleSource, /@media \(max-width: 620px\) \{[\s\S]*?\.id-tutor-main \{ width: calc\(100% - 20px\); padding: 10px 0 88px;/);
});

test('educator profiles and private images are scoped to the signed-in tutor', () => {
  const dashboardSource = appSource.slice(appSource.indexOf('function renderTutorDashboard'), appSource.indexOf('function renderTutorFindChild'));
  assert.match(appSource, /getProfileDetailsStorageKey\(userId = getCurrentUser\(\)\?\.id\)/);
  assert.match(appSource, /tutorDashboardDataUserId === user\.id/);
  assert.match(appSource, /data-form="tutor-profile-settings"/);
  assert.match(appSource, /data-tutor-image="avatar"/);
  assert.match(appSource, /data-tutor-image="background"/);
  assert.doesNotMatch(dashboardSource, /Onilude Hammed|onilsonly@gmail\.com|Sample Learners|yoruba-educator-woman\.jpg/);
  assert.match(supabaseClientSource, /export async function updateEducatorProfile/);
  assert.match(supabaseClientSource, /\.eq\('id', user\.id\)[\s\S]*?\.eq\('role', 'educator'\)/);
  assert.match(supabaseClientSource, /createSignedUrl\(path, 60 \* 60\)/);
  assert.match(supabaseClientSource, /upsert: false/);
  assert.match(tutorProfileMigrationSource, /'tutor-profile-media'[\s\S]*?FALSE/);
  assert.match(tutorProfileMigrationSource, /CREATE POLICY "Educators can read their own tutor profile media"[\s\S]*?auth\.uid\(\)::TEXT/);
  assert.match(tutorProfileMigrationSource, /CREATE POLICY "Educators can upload their own tutor profile media"[\s\S]*?auth\.uid\(\)::TEXT/);
  assert.match(tutorProfileMigrationSource, /CREATE POLICY "Educators can remove their own tutor profile media"[\s\S]*?auth\.uid\(\)::TEXT/);
  assert.match(appSource, /if \(!force && tutorProfileMediaState\.loadedAt[\s\S]*?applyTutorProfileMedia\(\);/);
  assert.match(appSource, /if \(page\.startsWith\('tutor'\)\) applyTutorProfileMedia\(\);/);
  assert.match(styleSource, /\.id-tutor-hero-photo\.has-background \.id-tutor-cover-placeholder \{ display: none; \}/);
  assert.match(styleSource, /\.id-tutor-avatar, \.id-tutor-profile-photo, \.tutor-profile-avatar \{[^}]*overflow: hidden/s);
  assert.match(styleSource, /\.id-tutor-avatar img, \.id-tutor-profile-photo img, \.tutor-profile-avatar img \{[^}]*object-fit: cover/s);
  assert.match(appSource, /id-tutor-family-bios/);
  assert.match(appSource, /parentBio/);
  assert.match(appSource, /const squareAvatar = kind === 'avatar'/);
});
