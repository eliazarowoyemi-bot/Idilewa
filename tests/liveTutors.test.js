import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

import {
  matchesLanguage,
  orderTutors,
  tutorCardMarkup,
  tutorPillMarkup,
  tutorSubtitle,
} from '../src/liveTutors.js';
import { languageLabel, tutorInitials } from '../src/tutorLabels.js';
import { TUTOR_AVATAR_PRESETS, isTutorAvatarPreset } from '../src/tutorAvatars.js';
import { normalizeEducatorProfile } from '../src/educatorProfile.js';

const home = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const directory = await readFile(new URL('../tutors.html', import.meta.url), 'utf8');
const client = await readFile(new URL('../src/supabaseClient.js', import.meta.url), 'utf8');
const dialog = await readFile(new URL('../src/authDialog.js', import.meta.url), 'utf8');
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261220120000_tutor_gender.sql', import.meta.url), 'utf8');

const payload = {
  verified: [
    { id: 'paid', name: 'Bea', badged: true, verified: true, teachingLanguage: 'yoruba', teachingFocus: 'Conversation' },
    { id: 'free', name: 'Ade', badged: false, verified: true, teachingLanguage: 'igbo', teachingFocus: '' },
  ],
  tutors: [{ id: 'new', name: 'Cleo', badged: false, verified: false, teachingLanguage: 'hausa', teachingFocus: 'Beginners' }],
  total: 3,
  verifiedCount: 2,
};

test('live tutors: paid tutors lead, then verified, then everyone else', () => {
  assert.deepEqual(orderTutors(payload).map((tutor) => tutor.id), ['paid', 'free', 'new']);
  assert.deepEqual(orderTutors({}).map((tutor) => tutor.id), []);
  assert.deepEqual(orderTutors({ verified: null, tutors: null }).length, 0);
});

test('live tutors: only a paid and verified tutor carries the blue tick', () => {
  const paid = tutorCardMarkup(payload.verified[0]);
  const verifiedOnly = tutorCardMarkup(payload.verified[1]);
  const newcomer = tutorCardMarkup(payload.tutors[0]);

  assert.match(paid, /class="tutorBadge"/);
  assert.doesNotMatch(verifiedOnly, /class="tutorBadge"/);
  assert.doesNotMatch(newcomer, /class="tutorBadge"/);
  assert.doesNotMatch(paid, /Badged tutor|Registered tutor|Verified tutor/);
  assert.doesNotMatch(verifiedOnly, /Badged tutor|Registered tutor|Verified tutor/);
});

test('live tutors: cards keep the portrait, the name and a profile link', () => {
  const withPhoto = tutorCardMarkup({ ...payload.verified[0], avatarUrl: '/assets/avatars/tutor-03.svg' });
  assert.match(withPhoto, /<img class="tutorAvatar" src="\/assets\/avatars\/tutor-03\.svg"/);
  assert.match(withPhoto, /<h3 class="tutorName">Bea<\/h3>/);
  assert.match(withPhoto, /href="\/tutors#tutor-paid"/);

  const withoutPhoto = tutorCardMarkup({ id: 'x', name: 'Samuel Owoyemi', teachingLanguage: 'yoruba' });
  assert.match(withoutPhoto, /tutorAvatar tutorAvatarInitials[^>]*>SO</);
  assert.match(withoutPhoto, /Yorùbá/);
});

test('live tutors: a missing language or focus still reads as a tutor card', () => {
  assert.equal(tutorSubtitle({ teachingLanguage: 'yoruba', teachingFocus: 'English' }), 'Yorùbá · English');
  assert.equal(tutorSubtitle({ teachingLanguage: 'igbo' }), 'Igbo');
  assert.equal(tutorSubtitle({}), 'Ìdíléwa tutor');
  assert.equal(languageLabel('kiswahili'), 'Kiswahili');
  assert.equal(languageLabel('swahili'), 'Kiswahili');
  assert.equal(tutorInitials('  samuel   owoyemi '), 'SO');
});

test('live tutors: language filters match the stored slug, not the label', () => {
  assert.equal(matchesLanguage({ teachingLanguage: 'yoruba' }, 'all'), true);
  assert.equal(matchesLanguage({ teachingLanguage: 'yoruba' }, 'yoruba'), true);
  assert.equal(matchesLanguage({ teachingLanguage: 'yoruba' }, 'igbo'), false);
});

test('homepage no longer ships the simulated tutor set', () => {
  assert.doesNotMatch(home, /data-language="Yorùbá"><img alt="Adult Language Tutor Portrait"/);
  for (const name of ['Adé', 'Nneka', 'Sani', 'Asha']) {
    assert.doesNotMatch(home, new RegExp(`<h3 class="tutorName">${name}</h3>`), `${name} must not be a live tutor card`);
  }
  assert.doesNotMatch(home, /openTutorChat|tutorChatLog|id="tutorModal"/);
  assert.doesNotMatch(home, /Tutor Identities, Portraits And Availability Shown Here Are Examples/);
  assert.match(home, /<script type="module" src="\.\/src\/liveTutors\.js"><\/script>/);
  assert.match(home, /<div class="tutorGrid"><\/div>/);
});

test('the tutor directory keeps one list with no category labels', () => {
  assert.doesNotMatch(directory, /Verified And Badged Tutors|Still Verifying/);
  assert.doesNotMatch(directory, /Badged tutor|Verified tutor|Registered tutor/);
  assert.doesNotMatch(directory, /id="verified-grid"/);
  assert.match(directory, /id="tutor-grid"/);
  assert.match(directory, /const badged = verified\.filter/);
  assert.doesNotMatch(directory, /Blue Tick Means Every Document Is Approved/);
  assert.doesNotMatch(directory, /Blue Tick Is Never The Whole Story/);
  assert.match(directory, /See How To Become A Verified Tutor/);
});

test('preset avatars exist and are the only plain avatar_url a tutor may save', async () => {
  assert.equal(TUTOR_AVATAR_PRESETS.length, 24);
  assert.equal(new Set(TUTOR_AVATAR_PRESETS).size, 24);
  assert.equal(isTutorAvatarPreset('/assets/avatars/tutor-01.svg'), true);
  assert.equal(isTutorAvatarPreset('/assets/avatars/tutor-24.svg'), true);
  assert.equal(isTutorAvatarPreset('/assets/avatars/tutor-25.svg'), false);
  assert.equal(isTutorAvatarPreset('https://example.test/me.jpg'), false);
  assert.equal(isTutorAvatarPreset(null), false);

  const files = await readdir(new URL('../public/assets/avatars', import.meta.url));
  assert.deepEqual(
    files.filter((file) => file.endsWith('.svg')).sort(),
    TUTOR_AVATAR_PRESETS.map((path) => path.split('/').pop()).sort(),
  );

  assert.match(client, /'avatar_url'/);
  assert.match(client, /isTutorAvatarPreset\(avatarUrl\)/);
  assert.match(client, /payload\.profile_avatar_path = null/);
});

test('the side rail pills come from the marketplace, never from sample names', async () => {
  const pill = tutorPillMarkup({ id: 'z 1', name: 'Aisha <Bello>', teachingLanguage: 'hausa' });
  assert.match(pill, /href="\/tutors#tutor-z%201"/);
  assert.match(pill, /Aisha &lt;Bello&gt;/);
  assert.match(pill, /<small>HA<\/small>/);

  const shell = await readFile(new URL('../src/homeAppShell.js', import.meta.url), 'utf8');
  assert.match(shell, /data-live-tutor-pills/);
  assert.match(shell, /data-live-tutor-languages/);
  assert.doesNotMatch(shell, /Adé, Nneka, Sani/, 'sample tutor names are gone');
  assert.doesNotMatch(shell, /class="p1-tutor-pill"/, 'pills are drawn from the marketplace, not hard-coded');
});

test('the avatar picker offers the whole set plus the tutor own photo', () => {
  assert.match(app, /TUTOR_AVATAR_PRESETS\.map\(/);
  assert.match(app, /data-action="tutor-avatar-upload"/, 'a tile that opens the file picker');
  assert.match(app, /getElementById\('tutor-avatar-input'\)\?\.click\(\)/);
  assert.match(app, /data-tutor-image="avatar"/, 'the upload input still exists');
});

test('tutor sign-up asks male or female and stores it on the profile', () => {
  assert.match(dialog, /name="gender"/);
  assert.match(dialog, /<option value="female">Female<\/option><option value="male">Male<\/option>/);
  assert.match(dialog, /gender: String\(formData\.get\('gender'\) \|\| ''\)\.trim\(\)/);
  assert.match(client, /gender: normalizedEducatorProfile\.gender/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS gender TEXT/);
  assert.match(migration, /CHECK \(gender IS NULL OR gender IN \('female', 'male'\)\)/);
  assert.match(migration, /new\.raw_user_meta_data->>'gender'/);
});

test('gender is validated when present and optional for older accounts', () => {
  const base = {
    country: 'United Kingdom',
    timeZone: 'Europe/London',
    teachingSubject: 'Yorùbá',
    teachingExperience: '1–3 years',
  };
  assert.equal(normalizeEducatorProfile({ ...base, gender: 'female' }).gender, 'female');
  assert.equal(normalizeEducatorProfile({ ...base, gender: 'MALE' }).gender, 'male');
  assert.equal(normalizeEducatorProfile(base).gender, undefined);
  assert.throws(() => normalizeEducatorProfile({ ...base, gender: 'other' }), /Choose male or female/);
});
