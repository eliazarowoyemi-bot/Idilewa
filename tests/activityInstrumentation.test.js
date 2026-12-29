import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

async function source(path) {
  return readFile(new URL(`../${path}`, import.meta.url), 'utf8');
}

test('each dashboard records its own server-side view event', async () => {
  assert.match(await source('src/server/dashboardChild.js'), /child\.dashboard_view/);
  assert.match(await source('src/server/dashboardChild.js'), /adult\.dashboard_view/);
  assert.match(await source('src/server/dashboardParent.js'), /parent\.dashboard_view/);
  assert.match(await source('src/server/dashboardEducator.js'), /tutor\.dashboard_view/);
});

test('Zoom lessons are recorded when created and when the meeting starts or ends', async () => {
  const educator = await source('src/server/dashboardEducator.js');
  const webhook = await source('src/server/zoomWebhook.js');
  assert.match(educator, /tutoring\.lesson_created/);
  assert.match(webhook, /tutoring\.lesson_started/);
  assert.match(webhook, /tutoring\.lesson_ended/);
});

test('payment and subscription events are recorded from checkout and webhook paths', async () => {
  const billing = await source('src/server/billing.js');
  for (const eventType of [
    'payment.checkout_started',
    'payment.succeeded',
    'payment.failed',
    'subscription.changed',
    'subscription.canceled',
  ]) {
    assert.match(billing, new RegExp(eventType.replace('.', '\\.')));
  }
});

test('sign-in, sign-out and learning are recorded from the app', async () => {
  const client = await source('src/supabaseClient.js');
  const app = await source('app.js');
  assert.match(client, /sendActivityEvent\('auth\.signin'/);
  assert.match(client, /sendActivityEvent\('auth\.signout'/);
  assert.match(client, /learning\.lesson_completed/);
  assert.match(client, /learning\.voice_attempted/);
  assert.match(app, /learning\.lesson_started/);
});
