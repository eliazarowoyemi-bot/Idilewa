import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { validateBroadcastInput } from '../admin/server/broadcast.js';
import { renderBroadcastEmail } from '../admin/server/broadcastEmail.js';
import { buildFcmMessage, firebaseConfigured, firebaseWebConfig } from '../src/server/firebasePush.js';

const dispatchSource = await readFile(new URL('../src/server/broadcastDispatch.js', import.meta.url), 'utf8');
const pushSource = await readFile(new URL('../src/broadcastPush.js', import.meta.url), 'utf8');
const navSource = await readFile(new URL('../src/siteNav.js', import.meta.url), 'utf8');
const clientSource = await readFile(new URL('../src/supabaseClient.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261229150000_broadcast_studio.sql', import.meta.url), 'utf8');

test('the broadcast composer validates every template, audience and channel', () => {
  const input = validateBroadcastInput({
    template: 'newsletter',
    audience: 'parents',
    channels: ['email', 'push'],
    subject: 'A letter for families',
    title: 'A little language every week',
    body: 'One paragraph.\n\nAnother paragraph.',
    ctaLabel: 'Read the letter',
    ctaUrl: '/pricing.html',
    pushUrl: '/family-tasks',
  });
  assert.equal(input.template, 'newsletter');
  assert.equal(input.audience, 'parents');
  assert.deepEqual(input.channels, ['email', 'push']);
  assert.equal(input.ctaUrl, 'https://idilewa.com/pricing.html');
  assert.equal(input.pushUrl, '/family-tasks');
});

test('the broadcast composer refuses an empty or unsafe message', () => {
  assert.throws(() => validateBroadcastInput({}), /Choose a broadcast template/);
  assert.throws(() => validateBroadcastInput({
    template: 'announcement', audience: 'all', channels: [], subject: 'x', title: 'x', body: 'x',
  }), /Choose email/);
  assert.throws(() => validateBroadcastInput({
    template: 'announcement', audience: 'all', channels: ['email'], subject: 'x', title: 'x', body: 'x', pushUrl: '//evil.example',
  }), /valid in-app destination/);
});

test('the email template escapes content and carries the call to action', () => {
  const rendered = renderBroadcastEmail({
    template: 'event',
    subject: 'You are invited',
    title: 'Come and share <a word>',
    body: 'Bring your family & curiosity.\n\nSave your place.',
    ctaLabel: 'Save my place',
    ctaUrl: 'https://idilewa.com/pricing.html',
  });
  assert.match(rendered.html, /Come and share &lt;a word&gt;/);
  assert.match(rendered.html, /Bring your family &amp; curiosity/);
  assert.match(rendered.html, /https:\/\/idilewa\.com\/pricing\.html/);
  assert.match(rendered.text, /Save my place: https:\/\/idilewa\.com\/pricing\.html/);
});

test('broadcast emails are sent one family at a time, never as a shared recipient list', () => {
  assert.match(dispatchSource, /to: recipient\.email/);
  assert.doesNotMatch(dispatchSource, /to: batch\.map/);
  assert.match(dispatchSource, /emailFailed/);
});

test('phone capture is available at signup and for existing accounts', () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS phone TEXT/);
  assert.match(migration, /raw_user_meta_data->>'phone'/);
  assert.match(clientSource, /role !== 'child' && !normalizedPhone/);
  assert.match(clientSource, /export async function updateAccountPhone/);
  assert.match(pushSource, /createPhoneCaptureForm/);
  assert.match(pushSource, /updateAccountPhone/);
  assert.match(navSource, /accountNeedsPhone/);
  assert.match(navSource, /createPhoneCaptureForm/);
});

test('the phone alert path uses Firebase Cloud Messaging Web Push, not SMS', () => {
  assert.match(pushSource, /firebase-messaging-sw\.js/);
  assert.match(pushSource, /firebase\/messaging/);
  assert.match(pushSource, /getToken/);
  assert.match(pushSource, /family-tasks-sw\.js/);
  assert.match(pushSource, /Notification\.requestPermission/);
  assert.match(dispatchSource, /sendPush/);
  assert.doesNotMatch(dispatchSource, /twilio|nexmo|sms/i);
});

test('Firebase messages carry the notification, link and public config', () => {
  const previous = {
    apiKey: process.env.FIREBASE_API_KEY,
    authDomain: process.env.FIREBASE_AUTH_DOMAIN,
    projectId: process.env.FIREBASE_PROJECT_ID,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.FIREBASE_APP_ID,
    vapidKey: process.env.FIREBASE_VAPID_KEY,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY,
  };
  process.env.FIREBASE_API_KEY = 'test-api-key';
  process.env.FIREBASE_AUTH_DOMAIN = 'idilewa-test.firebaseapp.com';
  process.env.FIREBASE_PROJECT_ID = 'idilewa-test';
  process.env.FIREBASE_STORAGE_BUCKET = 'idilewa-test.appspot.com';
  process.env.FIREBASE_MESSAGING_SENDER_ID = '1234567890';
  process.env.FIREBASE_APP_ID = '1:1234567890:web:abcdef';
  process.env.FIREBASE_VAPID_KEY = 'test-vapid-key';
  process.env.FIREBASE_CLIENT_EMAIL = 'firebase@idilewa-test.iam.gserviceaccount.com';
  process.env.FIREBASE_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\\nkey\\n-----END PRIVATE KEY-----';
  try {
    const config = firebaseWebConfig();
    assert.equal(config.projectId, 'idilewa-test');
    assert.equal(firebaseConfigured(), true);
    const message = buildFcmMessage('device-token', {
      id: 'broadcast-1',
      title: 'A new lesson',
      body: 'Open your path.',
      url: '/family-tasks',
    });
    assert.equal(message.message.token, 'device-token');
    assert.equal(message.message.notification.title, 'A new lesson');
    assert.equal(message.message.data.url, 'https://idilewa.com/family-tasks');
    assert.equal(message.message.webpush.fcm_options.link, 'https://idilewa.com/family-tasks');
  } finally {
    for (const [key, value] of Object.entries({
      FIREBASE_API_KEY: previous.apiKey,
      FIREBASE_AUTH_DOMAIN: previous.authDomain,
      FIREBASE_PROJECT_ID: previous.projectId,
      FIREBASE_STORAGE_BUCKET: previous.storageBucket,
      FIREBASE_MESSAGING_SENDER_ID: previous.messagingSenderId,
      FIREBASE_APP_ID: previous.appId,
      FIREBASE_VAPID_KEY: previous.vapidKey,
      FIREBASE_CLIENT_EMAIL: previous.clientEmail,
      FIREBASE_PRIVATE_KEY: previous.privateKey,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
