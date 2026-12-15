import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import test from 'node:test';
import { normalizeEducatorProfile } from '../src/educatorProfile.js';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const homepageProgressSource = await readFile(new URL('../src/homepageProgressSync.js', import.meta.url), 'utf8');
const onboardingSource = await readFile(new URL('../src/onboarding.js', import.meta.url), 'utf8');
const onboardingStyles = await readFile(new URL('../styles/onboarding.css', import.meta.url), 'utf8');
const authDialogStyles = await readFile(new URL('../src/authDialog.css', import.meta.url), 'utf8');
const onboardingHtml = await readFile(new URL('../onboarding.html', import.meta.url), 'utf8');

test('first-time root visitors see the homepage and signed-in users retain role destinations', () => {
  assert.doesNotMatch(homepageProgressSource, /windowObject\.location\.replace\('\/onboarding\.html#\/onboarding\/splash'\)/);
  assert.match(homepageProgressSource, /const isHomepageEntry = windowObject\.location\.pathname === '\/'/);
  assert.match(homepageProgressSource, /\/parents\.html#\/parent-dashboard/);
  assert.match(homepageProgressSource, /\/educator-portal\.html#\/tutor-dashboard/);
  assert.match(homepageProgressSource, /windowObject\.location\.replace\('\/profile\.html'\)/);
  assert.match(appSource, /await restoreAuthSession\(\)/);
  assert.match(onboardingSource, /setTimeout\(\(\) => \{[\s\S]*?\}, 2600\)/);
  assert.match(onboardingSource, /gsap\.fromTo\(/);
});

test('all onboarding views retain the supplied artwork set and preserve guardian approval', async () => {
  assert.match(onboardingSource, /window\.devicePixelRatio\s*>=\s*2/);
  assert.match(onboardingSource, /window\.matchMedia\('\(min-width: 768px\)'\)\.matches/);
  assert.ok(onboardingSource.includes("path.replace(/\\.png$/, '-sharp.png')"));

  for (const route of [
    '/onboarding/splash', '/onboarding/welcome', '/onboarding/role', '/onboarding/profile',
    '/dashboard/child', '/learn', '/explore', '/profile',
  ]) {
    assert.ok(onboardingSource.includes(`'${route}'`), `Missing route ${route}`);
  }
  assert.match(onboardingHtml, /id="main"/);
  assert.match(onboardingHtml, /src="\/src\/onboarding\.js"/);
  assert.match(onboardingSource, /\/api\/guardian\/verify/);
  assert.match(onboardingSource, /guardianAccessRequestId:\s*approval\.approvalId/);
  assert.match(onboardingSource, /name="guardianCode"[^>]+required/);
  assert.doesNotMatch(onboardingSource, /landing-journey-learners|tutor-signup-happy-toon|child-language-yoruba/);

  for (const name of [
    'splash-tree', 'splash-children', 'welcome-children', 'role-child', 'role-parent',
    'role-tutor', 'avatar-child', 'avatar-child-2', 'avatar-child-3', 'home-lesson-child',
    'home-culture', 'home-proverbs', 'home-ifa', 'learn-teacher', 'culture-oriki',
    'culture-proverbs', 'culture-traditions', 'culture-ifa', 'culture-voices', 'profile-avatar',
  ]) {
    const path = new URL(`../public/assets/onboarding-reference/${name}.png`, import.meta.url);
    await access(path);
    const image = await readFile(path);
    assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${name} is not a PNG asset`);

    const highDensityImage = await readFile(new URL(`../public/assets/onboarding-reference/${name}-sharp.png`, import.meta.url));
    assert.deepEqual([...highDensityImage.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${name} high-density variant is not a PNG asset`);
    assert.equal(highDensityImage.readUInt32BE(16), image.readUInt32BE(16) * 2, `${name} high-density width is not 2x`);
    assert.equal(highDensityImage.readUInt32BE(20), image.readUInt32BE(20) * 2, `${name} high-density height is not 2x`);
  }
});

test('child onboarding keeps one supplied cartoon portrait and maps saved avatars to it', async () => {
  const boyImage = await readFile(new URL('../public/assets/onboarding-reference/child-avatar-boy.png', import.meta.url));
  assert.deepEqual([...boyImage.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.deepEqual({
    width: boyImage.readUInt32BE(16),
    height: boyImage.readUInt32BE(20),
  }, { width: 1374, height: 1145 });
  assert.equal(boyImage[25], 6, 'The cartoon PNG must retain an alpha channel');
  let chunkOffset = 8;
  const imageData = [];
  while (chunkOffset < boyImage.length) {
    const chunkLength = boyImage.readUInt32BE(chunkOffset);
    if (boyImage.toString('ascii', chunkOffset + 4, chunkOffset + 8) === 'IDAT') {
      imageData.push(boyImage.subarray(chunkOffset + 8, chunkOffset + 8 + chunkLength));
    }
    chunkOffset += chunkLength + 12;
  }
  const firstPixelData = inflateSync(Buffer.concat(imageData));
  assert.equal(firstPixelData[4], 0, 'The cartoon background must be transparent at the top-left corner');
  await assert.rejects(
    access(new URL('../public/assets/onboarding-reference/child-avatar-girl.jpeg', import.meta.url)),
    { code: 'ENOENT' },
  );

  assert.match(onboardingSource, /child-avatar-boy\.png/);
  assert.doesNotMatch(onboardingSource, /child-avatar-girl\.jpeg/);
  assert.doesNotMatch(onboardingSource, /childAvatarImage\('child-avatar-girl'\)/);
  assert.match(onboardingSource, /\['avatar-child',\s*'child-avatar-boy'\]/);
  assert.match(onboardingSource, /\['avatar-child-2',\s*'child-avatar-boy'\]/);
  assert.match(onboardingSource, /\['avatar-child-3',\s*'child-avatar-boy'\]/);
  assert.match(onboardingSource, /\['child-avatar-girl',\s*'child-avatar-boy'\]/);
  assert.match(onboardingSource, /name="avatar" value="\$\{DEFAULT_CHILD_AVATAR\}"/);
  assert.doesNotMatch(onboardingSource, /avatar-grid|avatar-choice|bindAvatarPicker/);
  assert.doesNotMatch(onboardingSource, /(?:splash-children|welcome-children|role-child|home-lesson-child)\.png/);
  assert.doesNotMatch(onboardingSource, /asset\(`\$\{(?:AVATARS|selected\.value)\}\.png`\)/);
  assert.match(onboardingStyles, /\.splash-art\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(onboardingStyles, /\.welcome-art\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.doesNotMatch(onboardingStyles, /\[data-avatar-kind="girl"\]/);
  assert.match(onboardingStyles, /\.role-card img\s*\{[^}]*height:\s*auto/);
  assert.match(onboardingStyles, /\.welcome-art\s*\{[^}]*background:\s*transparent/);
  assert.match(onboardingStyles, /\.role-card img\[data-avatar-kind="boy"\]\s*\{[^}]*background:\s*transparent/);
  assert.match(onboardingStyles, /\.child-profile-hero\s*\{\s*background:\s*transparent;\s*\}/);
  assert.match(onboardingSource, /class="profile-hero child-profile-hero"/);
  assert.match(onboardingStyles, /\.profile-hero > img\s*\{[^}]*height:\s*auto/);
});

test('learning and profile screens read real account progress instead of sample totals', () => {
  assert.match(onboardingSource, /getUserProgress\(user\.id\)/);
  assert.doesNotMatch(onboardingSource, /Day streak|<strong>120<\/strong>|width:35%/);
  assert.match(onboardingSource, /progress could not be loaded/);
  assert.match(onboardingSource, /View plans/);
});

test('the signed-in child profile offers an accessible sign-out action through the shared auth service', () => {
  assert.match(onboardingSource, /data-onboarding-sign-out/);
  assert.match(onboardingSource, /signOut as signOutAccount/);
  assert.match(onboardingSource, /await signOutAccount\(\)/);
  assert.match(onboardingSource, /button\.setAttribute\('aria-disabled', 'true'\)/);
  assert.match(onboardingSource, /You have signed out\./);
});

test('culture search hides every non-matching collection, including the featured collection', () => {
  assert.match(onboardingSource, /card\.hidden = !card\.textContent\.toLocaleLowerCase\(\)\.includes\(query\)/);
  assert.match(onboardingStyles, /\[data-culture-card\]\[hidden\]\s*\{\s*display:\s*none;\s*\}/);
});

test('onboarding layouts do not force narrow viewports wider than their available content area', () => {
  assert.doesNotMatch(onboardingStyles, /(?:html|body)\s*\{[^}]*min-width:\s*320px/);
  assert.match(onboardingStyles, /\.bottom-nav\s*\{[^}]*width:\s*min\(1120px,\s*100%\)/);
});

test('welcome and role selection use spacious layouts on wider screens', () => {
  assert.match(onboardingSource, /phone-stage welcome-stage/);
  assert.match(onboardingSource, /phone-stage wide role-stage/);
  assert.match(onboardingStyles, /@media \(min-width: 768px\)[\s\S]*?\.phone-stage\.welcome-stage\s*\{[^}]*display:\s*grid/);
  assert.match(onboardingStyles, /@media \(min-width: 900px\)[\s\S]*?\.role-stage \.role-list\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
});

test('tutor signup submits a valid teaching experience and the auth lamp is hidden only on phones', () => {
  assert.match(onboardingSource, /id="tutor-experience" name="teachingExperience" required/);
  assert.match(onboardingSource, /teachingExperience:\s*String\(data\.get\('teachingExperience'\)\)/);
  assert.match(onboardingSource, /<option value="Kiswahili">Swahili<\/option>/);
  assert.match(onboardingSource, /id="tutor-country" name="country" autocomplete="country-name" required/);
  assert.match(onboardingSource, /timeZone:\s*EDUCATOR_TIME_ZONES\.has\(detectedTimeZone\)\s*\?\s*detectedTimeZone\s*:\s*'other'/);
  const countries = ['United Kingdom', 'Nigeria', 'Ghana', 'United States', 'Canada', 'Other'];
  const subjects = ['Yorùbá', 'Igbo', 'Hausa', 'Kiswahili'];
  for (const country of countries) {
    assert.ok(onboardingSource.includes(`<option>${country}</option>`), `Missing supported country ${country}`);
  }
  for (const teachingSubject of subjects) {
    assert.ok(onboardingSource.includes(`<option${teachingSubject === 'Kiswahili' ? ' value="Kiswahili"' : ''}>${teachingSubject === 'Kiswahili' ? 'Swahili' : teachingSubject}</option>`));
  }
  for (const experience of ['Less than 1 year', '1–3 years', '4–7 years', '8+ years']) {
    assert.ok(onboardingSource.includes(`<option>${experience}</option>`), `Missing teaching experience ${experience}`);
    for (const country of countries) {
      for (const teachingSubject of subjects) {
        assert.doesNotThrow(() => normalizeEducatorProfile({
          country,
          timeZone: 'other',
          teachingSubject,
          teachingExperience: experience,
          qualifications: 'Proudly yoruba',
        }), `${country}, ${teachingSubject}, ${experience} should be accepted`);
      }
    }
  }
  assert.match(authDialogStyles, /@media \(max-width: 560px\)[\s\S]*?\.id-auth-lamp-wrap,\s*\.id-auth-lamp-hint\s*\{\s*display:\s*none;/);
  assert.match(authDialogStyles, /@media \(max-width: 900px\)[\s\S]*?\.id-auth-lamp-wrap\s*\{/);
});

test('only the welcome screen renders a functional skip action', () => {
  assert.match(onboardingSource, /topbar\('', '', '\/onboarding\/role'\)/);
  assert.match(onboardingSource, /function topbar\(title = '', back = '', skipRoute = ''\)/);
  assert.match(onboardingSource, /topbar\('', '\/onboarding\/welcome'\)/);
});
