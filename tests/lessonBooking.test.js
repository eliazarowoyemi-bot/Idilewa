import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  bookingStatusFor,
  DURATIONS,
  isMissingTable,
  mapBooking,
  normalizeBooking,
  VISIBLE_STATUSES,
} from '../src/server/lessonBooking.js';

const dashboard = await readFile(new URL('../src/server/dashboardChild.js', import.meta.url), 'utf8');
const decision = await readFile(new URL('../src/server/guardianConnectionDecision.js', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../src/learnerWorkspace.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261218120000_lesson_bookings.sql', import.meta.url), 'utf8');

const NOW = new Date('2026-12-20T09:00:00.000Z');
const inTwoHours = '2026-12-20T11:00:00.000Z';

test('stage 9: a valid booking normalises to what the database expects', () => {
  const result = normalizeBooking({
    subject: '  Yorùbá conversation  ',
    objective: ' Practise tones. ',
    startsAt: inTwoHours,
    durationMinutes: '45',
  }, NOW);
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    subject: 'Yorùbá conversation',
    objective: 'Practise tones.',
    startsAt: '2026-12-20T11:00:00.000Z',
    durationMinutes: 45,
  });
});

test('stage 9: the form is rejected with every problem named at once', () => {
  const result = normalizeBooking({ subject: '', startsAt: 'tomorrow-ish', durationMinutes: 17 }, NOW);
  assert.equal(result.ok, false);
  assert.deepEqual(Object.keys(result.errors).sort(), ['durationMinutes', 'startsAt', 'subject']);
});

test('stage 9: past times, too-distant dates and odd durations are refused', () => {
  const past = normalizeBooking({ subject: 'Igbo', startsAt: '2026-12-20T08:00:00.000Z', durationMinutes: 45 }, NOW);
  assert.match(past.errors.startsAt, /at least an hour from now/);

  const tooFar = normalizeBooking({ subject: 'Igbo', startsAt: '2027-06-01T10:00:00.000Z', durationMinutes: 45 }, NOW);
  assert.match(tooFar.errors.startsAt, /90 days/);

  for (const duration of DURATIONS) {
    const ok = normalizeBooking({ subject: 'Igbo', startsAt: inTwoHours, durationMinutes: duration }, NOW);
    assert.equal(ok.ok, true, `${duration} minutes should be allowed`);
  }
  const odd = normalizeBooking({ subject: 'Igbo', startsAt: inTwoHours, durationMinutes: 50 }, NOW);
  assert.match(odd.errors.durationMinutes, /30, 45, 60 or 90/);
});

test('stage 9: children are pending_guardian, adults pending_tutor', () => {
  assert.equal(bookingStatusFor('child'), 'pending_guardian');
  assert.equal(bookingStatusFor('adult'), 'pending_tutor');
});

test('stage 9: bookings are mapped with the tutor name and a guardian flag', () => {
  const tutors = new Map([['tutor-1', { id: 'tutor-1', name: 'Adéọlá' }]]);
  const booking = mapBooking({
    id: 'b1',
    educator_id: 'tutor-1',
    subject: 'Yorùbá',
    objective: '',
    starts_at: inTwoHours,
    duration_minutes: 45,
    status: 'pending_guardian',
    decided_at: null,
    created_at: '2026-12-20T09:00:00.000Z',
  }, tutors);
  assert.equal(booking.tutorName, 'Adéọlá');
  assert.equal(booking.needsGuardian, true);
  assert.equal(mapBooking({ ...booking, educator_id: 'x', status: 'confirmed' }, tutors).needsGuardian, false);
  assert.equal(mapBooking({ educator_id: 'x', status: 'confirmed' }).tutorName, 'Your tutor');
  assert.ok(VISIBLE_STATUSES.includes('pending_tutor'));
});

test('a missing table is detected so booking degrades instead of breaking', () => {
  assert.equal(isMissingTable({ code: '42P01' }), true);
  assert.equal(isMissingTable({ code: 'PGRST205' }), true);
  assert.equal(isMissingTable({ message: 'relation "lesson_bookings" does not exist' }), true);
  assert.equal(isMissingTable({ code: '23505', message: 'duplicate key' }), false);
  assert.equal(isMissingTable(null), false);
});

test('the booking endpoint only accepts approved tutors', () => {
  assert.match(dashboard, /body\.action === 'book-lesson'/);
  assert.match(dashboard, /\.eq\('status', 'approved'\)/);
  assert.match(dashboard, /You can book lessons with approved tutors only\./);
  assert.match(dashboard, /isMissingTable\(insertError\)/);
});

test('a child booking emails the guardian; an adult booking does not', () => {
  assert.match(dashboard, /const guardianEmail = category === 'child' \? await guardianEmailFor\(admin, profile\) : ''/);
  assert.match(dashboard, /asked to book a lesson/);
  assert.match(dashboard, /No tutor sees this booking until you approve it\./);
  assert.match(dashboard, /A parent or guardian must link your account before you can book a lesson\./);
});

test('the guardian link decides a booking without touching connection requests', () => {
  assert.match(decision, /from\('lesson_bookings'\)/);
  assert.match(decision, /kind: 'booking'/);
  assert.match(decision, /status: request\.meeting_id \? 'confirmed' : 'pending_tutor'/);
  assert.match(decision, /\.eq\('status', 'pending_guardian'\)/);
  assert.match(decision, /This booking has already been decided\./);
});

test('the migration carries the guardian gate and the double-booking guard', () => {
  assert.match(migration, /status IN \('pending_guardian', 'pending_tutor', 'confirmed'/);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS lesson_bookings_open_slot_idx/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /REVOKE ALL ON public\.lesson_bookings FROM anon, authenticated/);
});

test('the workspace offers the booking form and explains a switched-off state', () => {
  assert.match(workspace, /id: 'book', label: 'Book A Lesson'/);
  assert.match(workspace, /'book-lesson'/);
  assert.match(workspace, /bookingAvailable === false/);
  assert.match(workspace, /Waiting For Your Guardian/);
});
