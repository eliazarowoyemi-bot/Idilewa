import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { validateChildRegistration } from '../src/server/childRegistration.js';
import { createChildLearnerAccount } from '../src/server/childRegistration.js';
import { GuardianConsentError } from '../src/server/guardianConsent.js';

const root = path.join(import.meta.dirname, '..');
const page = readFileSync(path.join(root, 'app.js'), 'utf8');
const server = readFileSync(path.join(root, 'src/server/childRegistration.js'), 'utf8');
const styles = readFileSync(path.join(root, 'styles.css'), 'utf8');

const base = {
  childName: 'Ayo',
  childEmail: '  Ayo.Learner@Example.com ',
  childPassword: 'Talkingdrum7',
  ageGroup: '6_8',
  gender: 'boy',
  avatar: 'a1',
  languages: ['yoruba'],
  interests: ['stories'],
  parentName: 'Bisi Okafor',
  parentEmail: 'parent@example.com',
  relationship: 'parent',
  consent: true,
  marketingOptIn: false,
};

test('a child email and password are accepted and the email is normalised', () => {
  const result = validateChildRegistration(base, 'parent@example.com');
  assert.equal(result.childEmail, 'ayo.learner@example.com');
  assert.equal(result.childPassword, 'Talkingdrum7');
});

test('the child email must be real and different from the parent’s', () => {
  assert.throws(() => validateChildRegistration({ ...base, childEmail: '' }, 'parent@example.com'), GuardianConsentError);
  assert.throws(() => validateChildRegistration({ ...base, childEmail: 'not-an-email' }, 'parent@example.com'), GuardianConsentError);
  assert.throws(
    () => validateChildRegistration({ ...base, childEmail: 'Parent@Example.com' }, 'parent@example.com'),
    /different email address/i,
  );
  assert.throws(
    () => validateChildRegistration({ ...base, childEmail: `${'a'.repeat(115)}@example.com` }, 'parent@example.com'),
    GuardianConsentError,
  );
});

test('the child password must be strong enough to hand to a learner', () => {
  assert.throws(() => validateChildRegistration({ ...base, childPassword: '' }, 'parent@example.com'), /Choose a password/i);
  assert.throws(() => validateChildRegistration({ ...base, childPassword: 'short1' }, 'parent@example.com'), /at least 10/i);
  assert.throws(() => validateChildRegistration({ ...base, childPassword: 'onlyletters' }, 'parent@example.com'), /letter and one number/i);
  assert.throws(() => validateChildRegistration({ ...base, childPassword: '1234567890' }, 'parent@example.com'), /letter and one number/i);
  assert.throws(() => validateChildRegistration({ ...base, childPassword: ' talkingdrum7' }, 'parent@example.com'), /space/i);
  assert.throws(() => validateChildRegistration({ ...base, childPassword: 'a1'.repeat(40) }, 'parent@example.com'), /72/);
});

test('the learner sign-in is created with the chosen email and password', async () => {
  let sent = null;
  const admin = {
    auth: { admin: { createUser: async (payload) => { sent = payload; return { data: { user: { id: 'user-1' } }, error: null }; } } },
  };
  const user = await createChildLearnerAccount(admin, {
    email: 'ayo.learner@example.com',
    password: 'Talkingdrum7',
    childName: 'Ayo',
    parentUserId: 'parent-1',
  });
  assert.equal(user.id, 'user-1');
  assert.equal(sent.email, 'ayo.learner@example.com');
  assert.equal(sent.password, 'Talkingdrum7');
  assert.equal(sent.email_confirm, true);
  assert.equal(sent.user_metadata.role, 'learner');
  assert.equal(sent.user_metadata.parent_user_id, 'parent-1');
});

test('a taken email is reported as a conflict, not a crash', async () => {
  const admin = {
    auth: { admin: { createUser: async () => ({ data: null, error: { status: 422, message: 'User already registered' } }) } },
  };
  await assert.rejects(
    () => createChildLearnerAccount(admin, { email: 'taken@example.com', password: 'Talkingdrum7', childName: 'Ayo', parentUserId: 'p' }),
    (error) => error instanceof GuardianConsentError && error.statusCode === 409,
  );
});

test('an unexpected auth failure surfaces as a retryable error', async () => {
  const admin = { auth: { admin: { createUser: async () => ({ data: null, error: { status: 500, message: 'boom' } }) } } };
  await assert.rejects(
    () => createChildLearnerAccount(admin, { email: 'a@b.co', password: 'Talkingdrum7', childName: 'Ayo', parentUserId: 'p' }),
    (error) => error instanceof GuardianConsentError && error.statusCode === 502,
  );
});

test('the form shows both boxes, marks them required and keeps the password masked', () => {
  assert.match(page, /name="childEmail" type="email"[^>]*required/);
  assert.match(page, /name="childPassword" type="password" minlength="10" maxlength="72"[^>]*required/);
  assert.match(page, /data-password-toggle="familyAddChildPassword"/);
  assert.match(page, /Child’s email/);
  assert.match(page, /Child’s password/);
});

test('the page sends the two values and validates them before the request', () => {
  assert.match(page, /childEmail,\s*\n\s*childPassword,/);
  assert.match(page, /Enter a valid email address for your child\./);
  assert.match(page, /Choose a child password with at least 10 characters, including a letter and a number\./);
  assert.match(page, /email: result\.childEmail \|\| childEmail/);
});

test('the server never writes the child password to the profile row', () => {
  const insert = server.slice(server.indexOf(".from('children')"), server.indexOf(".from('children')") + 400);
  assert.ok(!/password/i.test(insert), 'the children row must not carry the password');
  assert.match(server, /admin\.auth\.admin\.createUser/);
});

test('the new fields are styled for touch and keyboard', () => {
  assert.match(styles, /\.family-password-toggle \{[\s\S]*min-height: 36px/);
  assert.match(styles, /\.family-password-toggle:focus-visible/);
  assert.match(styles, /\.family-field-hint/);
});
