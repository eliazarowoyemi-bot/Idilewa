import assert from 'node:assert/strict';
import test from 'node:test';
import { isMeetingVisible, meetingEndTime } from '../src/meetingSchedule.js';

test('a meeting stays visible for its full duration, not a fixed 45-minute cutoff', () => {
  const meeting = { startAt: '2026-12-30T10:00:00.000Z', durationMinutes: 60 };
  assert.equal(meetingEndTime(meeting), Date.parse('2026-12-30T11:00:00.000Z'));
  assert.equal(isMeetingVisible(meeting, Date.parse('2026-12-30T10:59:59.000Z')), true);
  assert.equal(isMeetingVisible(meeting, Date.parse('2026-12-30T11:00:00.000Z')), false);
});

test('a meeting disappears as soon as its recorded end time has passed', () => {
  const meeting = {
    startAt: '2026-12-30T10:00:00.000Z',
    durationMinutes: 60,
    endedAt: '2026-12-30T10:20:00.000Z',
  };
  assert.equal(meetingEndTime(meeting), Date.parse('2026-12-30T10:20:00.000Z'));
  assert.equal(isMeetingVisible(meeting, Date.parse('2026-12-30T10:19:59.000Z')), true);
  assert.equal(isMeetingVisible(meeting, Date.parse('2026-12-30T10:20:00.000Z')), false);
});

test('meeting helpers accept database row fields and default the duration', () => {
  const meeting = { start_at: '2026-12-30T10:00:00.000Z', duration_minutes: null };
  assert.equal(meetingEndTime(meeting), Date.parse('2026-12-30T10:30:00.000Z'));
  assert.equal(isMeetingVisible({ startAt: 'not a date' }, Date.now()), true);
  assert.equal(isMeetingVisible(null), false);
});
