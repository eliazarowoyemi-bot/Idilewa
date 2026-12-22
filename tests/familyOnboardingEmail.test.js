import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { sendFamilyOnboardingEmails } from '../src/server/childRegistration.js';

const root = path.join(import.meta.dirname, '..');
const registration = readFileSync(path.join(root, 'src/server/childRegistration.js'), 'utf8');
const page = readFileSync(path.join(root, 'app.js'), 'utf8');

const onboarding = {
  parentEmail: 'parent@example.com',
  parentName: 'Bisi Okafor',
  childName: 'Adéyẹmí',
  origin: 'https://idilewa.com',
  consentUrl: 'https://idilewa.com/api/guardian/consent?token=abc123',
};

test('creating a child sends one verification email to the parent address', async () => {
  const sent = [];
  const result = await sendFamilyOnboardingEmails({
    ...onboarding,
    send: async (message) => { sent.push(message); },
  });

  assert.deepEqual(result, { verification: true });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'parent@example.com');
  assert.match(sent[0].subject, /Verify your email/);
  assert.match(sent[0].text, /Adéyẹmí/);
  assert.match(sent[0].text, /consent\?token=abc123/);
  assert.match(sent[0].html, /consent\?token=abc123/);
  assert.match(sent[0].html, /Verify my email and activate the profile/);
});

test('a rejected send is retried once before the flow gives up', async () => {
  let attempts = 0;
  await sendFamilyOnboardingEmails({
    ...onboarding,
    send: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('Brevo hiccup');
    },
  });
  assert.equal(attempts, 2);
});

test('a delivery that keeps failing rejects so the profile can be rolled back', async () => {
  let attempts = 0;
  await assert.rejects(
    sendFamilyOnboardingEmails({
      ...onboarding,
      send: async () => {
        attempts += 1;
        throw new Error('Brevo is down');
      },
    }),
    /Brevo is down/,
  );
  assert.equal(attempts, 2);
});

test('the child handler sends the verification email and undoes the profile when it fails', () => {
  assert.match(registration, /import \{ createFamilyVerificationEmail \} from '\.\/welcomeEmail\.js';/);
  assert.match(registration, /await sendFamilyOnboardingEmails\(\{/);
  assert.match(registration, /await deletePendingChild\(admin, childId\);\s*\n\s*childId = null;\s*\n\s*await deleteChildLearnerAccount\(admin, learnerUserId\);/);
  assert.match(registration, /emails: \{ verification: true, childCodes: true \}/);
  assert.match(registration, /await sendChildSignInEmail\(\{/);
  assert.match(registration, /\.eq\('status', 'pending'\)/);
  assert.doesNotMatch(registration, /Confirm your child’s Idilewa profile/);
});

test('the parent sees a created confirmation naming the child, not a rotating code', () => {
  assert.match(page, /openChildCreatedDialog\(\{/);
  assert.match(page, /Child Profile Created Successfully/);
  assert.match(page, /Credentials Created And Sent/);
  assert.match(page, /A verification link also went to/);
  assert.match(page, /Sending The Verification Email…/);
  assert.doesNotMatch(page, /changes every 30 seconds/);
  assert.doesNotMatch(page, /Secret for the authenticator app/);
  assert.doesNotMatch(page, /childLiveCode/);
});

test('the retired family welcome email is gone from the project', () => {
  const welcomeModule = readFileSync(path.join(root, 'src/server/welcomeEmail.js'), 'utf8');
  assert.doesNotMatch(welcomeModule, /createFamilyWelcomeEmail/);
  assert.doesNotMatch(welcomeModule, /Hand over the sign-in/);
  assert.doesNotMatch(registration, /createFamilyWelcomeEmail/);
  assert.doesNotMatch(page, /Hand over the sign-in/);
});
