import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { validateChildRegistration } from '../src/server/childRegistration.js';

process.env.GUARDIAN_TOKEN_SECRET ||= 'test-only-secret-that-is-at-least-32-characters';

const root = path.join(import.meta.dirname, '..');
const page = readFileSync(path.join(root, 'app.js'), 'utf8');
const server = readFileSync(path.join(root, 'src/server/childRegistration.js'), 'utf8');
const router = readFileSync(path.join(root, 'api/guardian/[...path].js'), 'utf8');
const vercel = JSON.parse(readFileSync(path.join(root, 'vercel.json'), 'utf8'));

const base = {
  childName: 'Ayo',
  childEmail: 'ayo.learner@example.com',
  childPassword: 'Talkingdrum7',
  ageGroup: '6_8',
  gender: 'boy',
  avatar: 'a1',
  languages: ['yoruba'],
  interests: ['stories'],
  parentName: 'Bisi Okafor',
  parentEmail: 'parent@example.com',
  relationship: 'parent',
  marketingOptIn: false,
};

test('a parent creates a child profile without any consent flag', () => {
  const result = validateChildRegistration(base, 'parent@example.com');
  assert.equal(result.childName, 'Ayo');
  assert.equal('consent' in base, false);
});

test('a child profile is saved as active, ready to use straight away', () => {
  assert.match(server, /status: 'active',/);
  assert.doesNotMatch(server, /status: 'pending_consent'/);
});

test('creating a profile writes no consent record and sends no consent link', () => {
  assert.doesNotMatch(server, /from\('parent_consents'\)\.insert/);
  assert.doesNotMatch(server, /\/api\/guardian\/consent\?token=/);
  assert.doesNotMatch(server, /createFamilyVerificationEmail/);
  assert.doesNotMatch(server, /sendFamilyOnboardingEmails/);
  assert.doesNotMatch(server, /confirm_child_parental_consent/);
});

test('the consent endpoint and page are gone', () => {
  assert.doesNotMatch(router, /consent: /);
  assert.doesNotMatch(router, /consentConfirmationHandler/);
  assert.equal(existsSync(path.join(root, 'consent.html')), false);
  assert.doesNotMatch(page, /case 'consent': return/);
  assert.doesNotMatch(page, /LABELS\.consent/);
});

test('the family dashboard offers no consent prompt or cancel-request action', () => {
  assert.doesNotMatch(page, /Consent Pending/);
  assert.doesNotMatch(page, /Awaiting Your Consent Confirmation/);
  assert.doesNotMatch(page, /withdraw-child-consent/);
  assert.doesNotMatch(page, /family-form-consent"><input type="checkbox" name="consent"/);
  assert.match(page, /The Profile Is Active Straight Away/);
});

test('old consent links land on the family page instead of a dead endpoint', () => {
  for (const source of ['/consent', '/consent.html', '/api/guardian/consent']) {
    const redirect = vercel.redirects.find((entry) => entry.source === source);
    assert.ok(redirect, `${source} still needs a redirect`);
    assert.equal(redirect.destination, '/parents.html');
  }
  assert.equal(Object.hasOwn(vercel, 'rewrites'), true);
  for (const rewrite of vercel.rewrites) {
    assert.doesNotMatch(rewrite.source, /consent/);
    assert.doesNotMatch(rewrite.destination, /consent/);
  }
});
