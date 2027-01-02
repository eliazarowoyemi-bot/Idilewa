import assert from 'node:assert/strict';
import test from 'node:test';

import { buildZoomSession, resolveLessonAccess, zoomUserName } from '../src/server/zoomSessionHandler.js';
import { verifyZoomMeetingSignature } from '../src/server/zoomSdk.js';

const tutorId = '11111111-1111-4111-8111-111111111111';
const learnerId = '22222222-2222-4222-8222-222222222222';
const strangerId = '33333333-3333-4333-8333-333333333333';

const meeting = {
  id: '6f1d6a3e-0e4e-4a4c-9d0e-3f3d6a5b7c11',
  educator_id: tutorId,
  child_id: learnerId,
  topic: 'Yorùbá greetings',
  learner_name: 'Adé',
  start_at: '2027-01-01T16:00:00.000Z',
  duration_minutes: 30,
  zoom_meeting_id: '81234567890',
  meeting_password: 'p4ss',
  parent_email: 'parent@example.com',
  child_email: 'ade@example.com',
  started_at: null,
  ended_at: null,
};

test('the tutor who owns the meeting hosts it', () => {
  assert.equal(resolveLessonAccess({ meeting, userId: tutorId, role: 'educator', hostIds: [tutorId] }), 'host');
  assert.equal(resolveLessonAccess({ meeting, userId: tutorId, role: 'tutor', hostIds: [tutorId, strangerId] }), 'host');
  // A tutor who does not own this lesson is not a participant in a child's class.
  assert.equal(resolveLessonAccess({ meeting, userId: strangerId, role: 'educator', hostIds: [tutorId] }), 'denied');
});

test('the invited learner joins, and nobody else does', () => {
  assert.equal(resolveLessonAccess({ meeting, userId: learnerId, role: 'child', hostIds: [tutorId] }), 'participant');
  assert.equal(resolveLessonAccess({
    meeting, userId: strangerId, role: 'child', email: 'someone@example.com', hostIds: [tutorId],
  }), 'denied', 'another learner with the link is refused');
  assert.equal(resolveLessonAccess({ meeting, userId: strangerId, role: 'adult', hostIds: [tutorId] }), 'denied');
});

test('a parent joins on the address the invitation went to', () => {
  assert.equal(resolveLessonAccess({
    meeting, userId: strangerId, role: 'parent', email: 'Parent@Example.com', hostIds: [tutorId],
  }), 'participant', 'the invitation address is matched, not the account id');
  assert.equal(resolveLessonAccess({
    meeting, userId: strangerId, role: 'parent', email: 'other@example.com', hostIds: [tutorId],
  }), 'denied');
});

test('a lesson for a parent-managed child trusts the invited mailbox', () => {
  const unlinked = { ...meeting, child_id: null };
  assert.equal(resolveLessonAccess({ meeting: unlinked, userId: learnerId, role: 'child', email: 'ade@example.com', hostIds: [tutorId] }), 'participant');
  assert.equal(resolveLessonAccess({ meeting: unlinked, userId: learnerId, role: 'child', email: 'nope@example.com', hostIds: [tutorId] }), 'denied');
});

test('a row that names nobody proves nothing', () => {
  const bare = { ...meeting, child_id: null, child_email: null, parent_email: null };
  assert.equal(
    resolveLessonAccess({ meeting: bare, userId: strangerId, role: 'child', hostIds: [] }),
    'denied',
    'an empty invite is not an open room',
  );
  assert.equal(resolveLessonAccess({ meeting, userId: '', role: '', hostIds: [tutorId] }), 'denied', 'no session is not a role');
});

test('the session hands the browser a signature and nothing else', () => {
  process.env.ZOOM_MEETING_SDK_KEY = 'test-meeting-sdk-key';
  process.env.ZOOM_MEETING_SDK_SECRET = 'test-meeting-sdk-secret';
  try {
    const session = buildZoomSession({
      meeting,
      access: 'host',
      profile: { id: tutorId, name: 'Tutor Debọla', email: 'tutor@example.com' },
      now: 1_800_000_000_000,
    });
    assert.equal(session.role, 1);
    assert.equal(session.sdkKey, 'test-meeting-sdk-key');
    assert.equal(session.meetingNumber, '81234567890');
    assert.equal(session.password, 'p4ss');
    assert.equal(session.userName, 'Tutor Debọla');
    assert.equal(session.observer, false);
    assert.equal(session.autoRecord, true);
    assert.equal(session.room.isHost, true);
    const payload = verifyZoomMeetingSignature(session.signature, 'test-meeting-sdk-secret');
    assert.equal(payload.role, 1);
    assert.equal(payload.mn, '81234567890');

    const serialised = JSON.stringify(session);
    for (const forbidden of ['start_url', 'join_url', 'zoom_meeting_id', 'educator_id', 'parent@example.com', 'test-meeting-sdk-secret']) {
      assert.equal(serialised.includes(forbidden), false, `${forbidden} must not reach the browser`);
    }
  } finally {
    delete process.env.ZOOM_MEETING_SDK_KEY;
    delete process.env.ZOOM_MEETING_SDK_SECRET;
  }
});

test('a learner joins as a participant and an observer never hosts', () => {
  process.env.ZOOM_MEETING_SDK_KEY = 'test-meeting-sdk-key';
  process.env.ZOOM_MEETING_SDK_SECRET = 'test-meeting-sdk-secret';
  try {
    const learner = buildZoomSession({ meeting, access: 'participant', profile: { id: learnerId, name: 'Adé' } });
    assert.equal(learner.role, 0);
    assert.equal(learner.observer, false);
    assert.equal(learner.room.isHost, false);

    const observer = buildZoomSession({
      meeting, access: 'observer', observer: true, label: 'Safeguarding team', profile: {},
    });
    assert.equal(observer.role, 0);
    assert.equal(observer.observer, true);
    assert.equal(observer.userName, 'Safeguarding team');
    assert.equal(observer.userEmail, '');
  } finally {
    delete process.env.ZOOM_MEETING_SDK_KEY;
    delete process.env.ZOOM_MEETING_SDK_SECRET;
  }
});

test('a lesson with no meeting number, or no SDK key, is refused with a sentence', () => {
  process.env.ZOOM_MEETING_SDK_KEY = 'test-meeting-sdk-key';
  process.env.ZOOM_MEETING_SDK_SECRET = 'test-meeting-sdk-secret';
  try {
    assert.throws(
      () => buildZoomSession({ meeting: { ...meeting, zoom_meeting_id: null }, access: 'host' }),
      (error) => error.statusCode === 409 && /meeting number/i.test(error.message),
    );
  } finally {
    delete process.env.ZOOM_MEETING_SDK_KEY;
    delete process.env.ZOOM_MEETING_SDK_SECRET;
  }
  assert.throws(
    () => buildZoomSession({ meeting, access: 'host' }),
    (error) => error.statusCode === 503,
  );
});

test('a participant is labelled with their own name, never somebody else', () => {
  assert.equal(zoomUserName({ access: 'host', profileName: 'Tutor', learnerName: 'Adé' }), 'Tutor');
  assert.equal(zoomUserName({ access: 'participant', profileName: 'Adé', learnerName: 'Adé' }), 'Adé');
  assert.equal(zoomUserName({ access: 'participant', profileName: '', learnerName: 'Adé' }), 'Adé');
  assert.equal(zoomUserName({ access: 'observer', observer: true, label: '' }), 'Safeguarding team');
  assert.equal(zoomUserName({ access: 'participant', profileName: 'x'.repeat(200) }).length, 60);
  // A child is introduced with the platform beside their name.
  assert.equal(zoomUserName({ access: 'participant', profileName: 'Adé', child: true }), 'Adé · Idilewa Technologies');
  assert.equal(zoomUserName({ access: 'participant', profileName: '', learnerName: 'Adé', child: true }), 'Adé · Idilewa Technologies');
  assert.equal(zoomUserName({ access: 'participant', profileName: 'x'.repeat(200), child: true }).length, 60, 'the suffix never pushes past the cap');
  assert.match(zoomUserName({ access: 'participant', profileName: 'x'.repeat(200), child: true }), /Idilewa Technologies$/);
});
