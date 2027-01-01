import assert from 'node:assert/strict';
import test from 'node:test';

import {
  RECORDING_EVENTS,
  buildRecordingNotice,
  handleRecordingEvent,
  isRecordingEvent,
} from '../src/server/zoomRecordingNotices.js';

const meeting = {
  id: '6f1d6a3e-0e4e-4a4c-9d0e-3f3d6a5b7c11',
  educator_id: '11111111-1111-4111-8111-111111111111',
  topic: 'Yorùbá greetings',
  learner_name: 'Adé',
  zoom_meeting_id: '81234567890',
  duration_minutes: 30,
  start_at: '2027-01-01T16:00:00.000Z',
};

const payload = {
  id: 81234567890,
  uuid: 'abcd==',
  topic: 'Yorùbá greetings',
  duration: 27,
  start_time: '2027-01-01T16:00:05Z',
  end_time: '2027-01-01T16:27:00Z',
  recording_files: [
    { id: 'file-2', file_type: 'M4A', status: 'completed', file_size: 1000, play_url: 'https://zoom.us/rec/play/audio' },
    { id: 'file-1', file_type: 'MP4', status: 'completed', file_size: 9000, play_url: 'https://zoom.us/rec/play/video', share_url: 'https://zoom.us/rec/share/video' },
  ],
};

function fakeAdmin({ fail = false } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      calls.push({ table });
      return {
        upsert(row, options) {
          calls.push({ row, options });
          return Promise.resolve({ error: fail ? new Error('permission denied') : null });
        },
        // recordActivityEvent writes the activity row through the same client.
        insert(row) {
          calls.push({ activity: row });
          return Promise.resolve({ error: fail ? new Error('permission denied') : null });
        },
        select() { return this; },
        eq() { return this; },
        maybeSingle() { return Promise.resolve({ data: null, error: null }); },
      };
    },
  };
}

test('every recording event Zoom sends is understood', () => {
  for (const event of ['recording.started', 'recording.completed', 'recording.transcript_completed', 'recording.deleted']) {
    assert.equal(isRecordingEvent(event), true, event);
  }
  assert.equal(isRecordingEvent('meeting.started'), false);
  assert.deepEqual([...RECORDING_EVENTS].sort(), RECORDING_EVENTS.slice().sort());
});

test('a notice keeps one row per meeting, event and recording', () => {
  const notice = buildRecordingNotice({ event: 'recording.completed', object: payload, meeting });
  assert.equal(notice.meetingId, meeting.id);
  assert.equal(notice.zoomMeetingId, '81234567890');
  assert.equal(notice.recordingId, 'file-1', 'the video file is the recording a person opens');
  assert.equal(notice.fileType, 'MP4');
  assert.equal(notice.fileSize, 9000);
  assert.equal(notice.shareUrl, 'https://zoom.us/rec/share/video', 'the share link is the one an admin can open');
  assert.equal(notice.playUrl, 'https://zoom.us/rec/play/video');
  assert.equal(notice.durationMinutes, 27);
  assert.equal(notice.learnerName, 'Adé');
  assert.equal(notice.completedAt, '2027-01-01T16:27:00Z');
});

test('a started notice carries no completion time and survives an empty payload', () => {
  const started = buildRecordingNotice({ event: 'recording.started', object: { id: 81234567890 }, meeting });
  assert.equal(started.completedAt, null);
  assert.equal(started.recordingId, null);
  assert.equal(started.topic, 'Yorùbá greetings', 'the lesson topic names the notice when Zoom sends none');
  const empty = buildRecordingNotice({ event: 'recording.deleted', object: {}, meeting: {} });
  assert.equal(empty.meetingId, null);
  assert.equal(empty.zoomMeetingId, '');
});

test('a started or finished recording is saved, recorded and emailed once', async () => {
  const admin = fakeAdmin();
  const emails = [];
  const sent = [];
  const notice = await handleRecordingEvent({
    admin,
    meeting,
    event: 'recording.completed',
    object: payload,
    req: { headers: {} },
    env: {},
    send: async (payloadAndNotice) => { sent.push(payloadAndNotice); return { sent: true }; },
    record: async (...args) => { emails.push(args); },
  });
  assert.equal(notice.event, 'recording.completed');
  const upsert = admin.calls.find((call) => call.row);
  assert.equal(upsert.row.event, 'recording.completed');
  assert.equal(upsert.row.meeting_id, meeting.id);
  assert.equal(upsert.options.onConflict, 'zoom_meeting_id,event,recording_id');
  assert.equal(upsert.options.ignoreDuplicates, true, 'a replayed delivery does not double the notice');
  assert.equal(sent.length, 1, 'safeguarding is told');
  assert.equal(sent[0].notice.event, 'recording.completed');
  const activity = admin.calls.find((call) => call.activity);
  assert.equal(activity.activity.event_type, 'tutoring.recording_completed', 'the console sees the recording');
  assert.equal(activity.activity.dedupe_key, `zoom-recording.completed:${meeting.id}`);
});

test('a pause or a delete is stored without an email', async () => {
  const admin = fakeAdmin();
  const sent = [];
  await handleRecordingEvent({
    admin,
    meeting,
    event: 'recording.paused',
    object: payload,
    req: { headers: {} },
    env: {},
    send: async (payloadAndNotice) => { sent.push(payloadAndNotice); return { sent: true }; },
  });
  assert.equal(sent.length, 0);
  assert.ok(admin.calls.some((call) => call.row?.event === 'recording.paused'));
});

test('a database that refuses the notice never breaks the webhook', async () => {
  const admin = fakeAdmin({ fail: true });
  const sent = [];
  const notice = await handleRecordingEvent({
    admin,
    meeting,
    event: 'recording.started',
    object: payload,
    req: { headers: {} },
    env: {},
    send: async (payloadAndNotice) => { sent.push(payloadAndNotice); return { sent: true }; },
  });
  assert.equal(notice.event, 'recording.started');
  assert.equal(sent.length, 1, 'the email still goes out');
});
