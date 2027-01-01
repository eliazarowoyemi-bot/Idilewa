import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  adminAlertRecipients,
  markAdminNotified,
  adminConsoleUrl,
  buildAdminLessonEmail,
  buildRecordingNoticeEmail,
  sendAdminLessonInvite,
  sendAdminRecordingNotice,
} from '../src/server/zoomAdminNotices.js';

const secret = 'a'.repeat(48);
const meeting = {
  id: '6f1d6a3e-0e4e-4a4c-9d0e-3f3d6a5b7c11',
  topic: 'Yorùbá greetings',
  learnerName: 'Adé',
  startAt: '2027-01-01T16:00:00.000Z',
  durationMinutes: 30,
};

test('the safeguarding copy goes to the admin inbox, one address at a time', () => {
  assert.deepEqual(adminAlertRecipients({ ADMIN_ALERT_EMAIL: 'Safeguarding@Idilewa.com' }), ['safeguarding@idilewa.com']);
  assert.deepEqual(
    adminAlertRecipients({ ADMIN_ALERT_EMAIL: 'a@idilewa.com, b@idilewa.com', SUPPORT_EMAIL: 'b@idilewa.com' }),
    ['a@idilewa.com', 'b@idilewa.com'],
    'duplicates are dropped',
  );
  assert.deepEqual(adminAlertRecipients({ SUPPORT_EMAIL: 'support@idilewa.com' }), ['support@idilewa.com']);
  assert.deepEqual(adminAlertRecipients({ ADMIN_ALERT_EMAIL: 'not-an-email' }), []);
  assert.equal(adminConsoleUrl({}), 'https://admin.idilewa.com');
  assert.equal(adminConsoleUrl({ ADMIN_CONSOLE_URL: 'https://admin.idilewa.com/' }), 'https://admin.idilewa.com');
  assert.equal(adminConsoleUrl({ ADMIN_CONSOLE_URL: 'http://insecure.example' }), 'https://admin.idilewa.com');
});

test('the admin receives the same link the child received, signed for an observer', () => {
  const { subject, html, text } = buildAdminLessonEmail({
    meeting,
    observerUrl: 'https://idilewa.com/lesson-room?room=r1&watch=t1',
    roomUrl: 'https://idilewa.com/lesson-room?room=r1',
  });
  assert.match(subject, /Monitoring link/);
  assert.match(html, /watch=t1/, 'the observer link is in the email');
  assert.match(text, /camera off, microphone muted/i);
  assert.match(html, /<a href="https:\/\/idilewa\.com\/lesson-room\?room=r1">/, 'the family link is named too');
  assert.match(html, /records automatically in the cloud/);
});

test('without an observer secret the copy says so instead of sending a broken link', () => {
  const { html } = buildAdminLessonEmail({ meeting, observerUrl: '' });
  assert.match(html, /ZOOM_OBSERVER_SECRET/);
  assert.doesNotMatch(html, /watch=/);
});

test('an invite is sent once to the admin inbox and reports what happened', async () => {
  const sent = [];
  const result = await sendAdminLessonInvite({
    meeting,
    roomUrl: 'https://idilewa.com/lesson-room?room=r1',
    env: { ADMIN_ALERT_EMAIL: 'safeguarding@idilewa.com', ZOOM_OBSERVER_SECRET: secret },
    send: async (payload) => { sent.push(payload); },
  });
  assert.equal(result.sent, true);
  assert.deepEqual(result.recipients, ['safeguarding@idilewa.com']);
  assert.equal(sent.length, 1);
  assert.match(sent[0].html, /watch=/, 'the invite carries the observer link');

  const skipped = await sendAdminLessonInvite({ meeting, env: {}, send: async () => { throw new Error('should not send'); } });
  assert.equal(skipped.sent, false);
  assert.equal(skipped.reason, 'no-admin-address');

  const failed = await sendAdminLessonInvite({
    meeting,
    env: { ADMIN_ALERT_EMAIL: 'safeguarding@idilewa.com' },
    send: async () => { throw new Error('brevo is down'); },
  });
  assert.equal(failed.sent, false);
  assert.equal(failed.reason, 'send-failed');
});

test('a recording notice names the lesson and links the recording', async () => {
  const { subject, html } = buildRecordingNoticeEmail({
    meeting,
    notice: { event: 'recording.completed', shareUrl: 'https://zoom.us/rec/share/abc', durationMinutes: 27 },
  });
  assert.match(subject, /Recording ready/);
  assert.match(html, /https:\/\/zoom\.us\/rec\/share\/abc/);
  assert.match(html, /Adé/);

  const started = buildRecordingNoticeEmail({ meeting, notice: { event: 'recording.started' } });
  assert.match(started.subject, /Recording started/);

  const sent = [];
  await sendAdminRecordingNotice({
    meeting,
    notice: { event: 'recording.started' },
    env: { ADMIN_ALERT_EMAIL: 'safeguarding@idilewa.com' },
    send: async (payload) => { sent.push(payload); },
  });
  assert.equal(sent.length, 1);
});

test('the webhook and the educator dashboard are wired to the notifier', async () => {
  const webhook = await readFile(new URL('../src/server/zoomWebhook.js', import.meta.url), 'utf8');
  assert.match(webhook, /isRecordingEvent\(body\.event\)/);
  assert.match(webhook, /handleRecordingEvent\(/);
  const educator = await readFile(new URL('../src/server/dashboardEducator.js', import.meta.url), 'utf8');
  assert.equal((educator.match(/sendAdminLessonInvite\(/g) || []).length, 2, 'create and resend both tell safeguarding');
  assert.match(educator, /adminNotified: adminInvite\.sent/);
});

test('a lesson is stamped once safeguarding has been told, and a failed stamp is harmless', async () => {
  const updates = [];
  const admin = {
    from(table) {
      return {
        update(patch) {
          updates.push({ table, patch });
          return { eq: async (column, value) => { updates.push({ column, value }); return { error: null }; } };
        },
      };
    },
  };
  assert.equal(await markAdminNotified(admin, '6f1d6a3e-0e4e-4a4c-9d0e-3f3d6a5b7c11', { sent: true }), true);
  assert.equal(updates[0].table, 'educator_zoom_meetings');
  assert.ok(updates[0].patch.admin_notified_at);
  assert.equal(updates[1].column, 'id');

  assert.equal(await markAdminNotified(admin, 'x', { sent: false }), false, 'a failed email is not a stamp');
  assert.equal(await markAdminNotified(admin, '', { sent: true }), false);

  const broken = {
    from: () => ({ update: () => ({ eq: async () => { throw new Error('permission denied'); } }) }),
  };
  assert.equal(await markAdminNotified(broken, '6f1d6a3e-0e4e-4a4c-9d0e-3f3d6a5b7c11', { sent: true }), false);
});
