import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { meetingAuthorisation } from '../src/server/lessonBooking.js';

const dashboard = await readFile(new URL('../src/server/dashboardChild.js', import.meta.url), 'utf8');
const educator = await readFile(new URL('../src/server/dashboardEducator.js', import.meta.url), 'utf8');
const decision = await readFile(new URL('../src/server/guardianConnectionDecision.js', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../src/learnerWorkspace.js', import.meta.url), 'utf8');

test('stage 10: an adult invitation is authorised the moment the tutor sends it', () => {
  assert.deepEqual(
    meetingAuthorisation({ category: 'adult', meetingId: 'm1' }),
    { authorised: true, authorisationStatus: 'not_required' },
  );
});

test('stage 10: a child invitation stays locked until a guardian approves it', () => {
  const byMeeting = new Map([
    ['approved', { status: 'confirmed' }],
    ['declined', { status: 'declined' }],
    ['waiting', { status: 'pending_guardian' }],
  ]);
  assert.deepEqual(
    meetingAuthorisation({ category: 'child', meetingId: 'none', bookingsByMeetingId: byMeeting }),
    { authorised: false, authorisationStatus: 'pending_guardian' },
  );
  assert.deepEqual(
    meetingAuthorisation({ category: 'child', meetingId: 'waiting', bookingsByMeetingId: byMeeting }),
    { authorised: false, authorisationStatus: 'pending_guardian' },
  );
  assert.deepEqual(
    meetingAuthorisation({ category: 'child', meetingId: 'approved', bookingsByMeetingId: byMeeting }),
    { authorised: true, authorisationStatus: 'approved' },
  );
  assert.deepEqual(
    meetingAuthorisation({ category: 'child', meetingId: 'declined', bookingsByMeetingId: byMeeting }),
    { authorised: false, authorisationStatus: 'declined' },
  );
});

test('stage 10: the dashboard authorises each meeting on the server', () => {
  assert.match(dashboard, /meetingAuthorisation\(\{ category, meetingId: meeting\.id, bookingsByMeetingId \}\)/);
  assert.match(dashboard, /bookingRows\.filter\(\(row\) => row\.meeting_id\)/);
  assert.match(dashboard, /decided_at,created_at,meeting_id'/);
});

test('stage 10: the tutor invitation asks the guardian before the child can join', () => {
  assert.match(educator, /requestGuardianMeetingAuthorisation\(admin, \{/);
  assert.match(educator, /learner\?\.role !== 'child'/);
  assert.match(educator, /meeting_id: invitation\.meetingId/);
  assert.match(educator, /The join button stays locked until you approve this invitation/);
});

test('stage 10: guardian approval authorises the meeting outright', () => {
  assert.match(decision, /status: request\.meeting_id \? 'confirmed' : 'pending_tutor'/);
  assert.match(decision, /meetingInvitation: Boolean\(request\.meeting_id\)/);
});

test('stage 10: the learner cannot join without authorisation', () => {
  assert.match(workspace, /if \(meeting\.authorised === false\) return false;/);
  assert.match(workspace, /Your guardian has been asked to authorise this classroom invitation/);
  assert.match(workspace, /Your guardian declined this classroom invitation/);
});
