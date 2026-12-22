import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { sendFamilyOnboardingEmails } from '../src/server/childRegistration.js';
import { createFamilyWelcomeEmail } from '../src/server/welcomeEmail.js';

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

test('the family welcome names the parent and the child and explains the verification step', () => {
  const email = createFamilyWelcomeEmail({
    parentName: 'Bisi Okafor',
    childName: 'Adéyẹmí',
    dashboardUrl: 'https://idilewa.com/parents.html#/parent-dashboard',
  });

  assert.match(email.subject, /Welcome/);
  assert.match(email.subject, /Adéyẹmí/);
  assert.match(email.text, /Bisi Okafor/);
  assert.match(email.text, /verification email/i);
  assert.match(email.html, /Adéyẹmí/);
  assert.match(email.html, /parents\.html#\/parent-dashboard/);
  assert.match(email.html, /idilewa-mark\.png/);
});

test('the welcome escapes names before they reach the markup', () => {
  const email = createFamilyWelcomeEmail({
    parentName: '<img src=x onerror=alert(1)>',
    childName: '<script>alert(1)</script>',
    dashboardUrl: 'https://idilewa.com/parents.html#/parent-dashboard',
  });

  assert.doesNotMatch(email.html, /<script>alert/);
  assert.doesNotMatch(email.html, /<img src=x/);
  assert.match(email.html, /&lt;script&gt;/);
});

test('creating a child sends a welcome and then a verification to the parent address', async () => {
  const sent = [];
  const result = await sendFamilyOnboardingEmails({
    ...onboarding,
    send: async (message) => { sent.push(message); },
  });

  assert.deepEqual(result, { welcome: true, verification: true });
  assert.equal(sent.length, 2);
  assert.ok(sent.every((message) => message.to === 'parent@example.com'));
  assert.match(sent[0].subject, /Welcome/);
  assert.match(sent[0].text, /Adéyẹmí/);
  assert.match(sent[1].subject, /Verify your email/);
  assert.match(sent[1].text, /consent\?token=abc123/);
  assert.match(sent[1].html, /consent\?token=abc123/);
  assert.match(sent[1].html, /Verify my email and activate the profile/);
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
  assert.equal(attempts, 3);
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

  let verificationAttempts = 0;
  await assert.rejects(
    sendFamilyOnboardingEmails({
      ...onboarding,
      send: async () => {
        verificationAttempts += 1;
        if (verificationAttempts > 1) throw new Error('verification failed');
      },
    }),
    /verification failed/,
  );
  assert.equal(verificationAttempts, 3);
});

test('the child handler enforces both emails and undoes the profile when they fail', () => {
  assert.match(registration, /import \{ createFamilyVerificationEmail, createFamilyWelcomeEmail \} from '\.\/welcomeEmail\.js';/);
  assert.match(registration, /await sendFamilyOnboardingEmails\(\{/);
  assert.match(registration, /await deletePendingChild\(admin, childId\);\s*\n\s*childId = null;\s*\n\s*await deleteChildLearnerAccount\(admin, learnerUserId\);/);
  assert.match(registration, /emails: \{ welcome: true, verification: true, childCodes: true \}/);
  assert.match(registration, /await sendChildSignInEmail\(\{/);
  assert.match(registration, /\.eq\('status', 'pending'\)/);
  assert.doesNotMatch(registration, /Confirm your child’s Idilewa profile/);
});

test('the parent sees a created confirmation naming the child, not a rotating code', () => {
  assert.match(page, /openChildCreatedDialog\(\{/);
  assert.match(page, /Child profile created successfully/);
  assert.match(page, /credentials created and sent/);
  assert.match(page, /A verification link also went to/);
  assert.match(page, /Sending welcome and verification emails…/);
  assert.doesNotMatch(page, /changes every 30 seconds/);
  assert.doesNotMatch(page, /Secret for the authenticator app/);
  assert.doesNotMatch(page, /childLiveCode/);
});
