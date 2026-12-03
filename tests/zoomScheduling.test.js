import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatTutorSessionTime,
  getAvailableTutorSlots,
  toZoomLocalStartTime,
  validateTutorSlotStartAt,
} from '../src/server/zoomScheduling.js';

const fixedNow = new Date('2026-12-04T10:00:00.000Z');

test('available slots follow Lagos weekday and weekend hours with 24-hour notice', () => {
  const slots = getAvailableTutorSlots({ now: fixedNow });

  assert.equal(slots[0], '2026-12-05T10:00:00.000Z');
  assert.ok(slots.includes('2026-12-07T13:00:00.000Z'));
  assert.ok(!slots.includes('2026-12-07T12:00:00.000Z'));
  assert.ok(!slots.includes('2026-12-05T08:00:00.000Z'));
});

test('available slot listing omits reservations and validates only canonical offered slots', () => {
  const unavailable = '2026-12-05T10:00:00.000Z';
  const slots = getAvailableTutorSlots({ now: fixedNow, unavailable: [unavailable] });

  assert.ok(!slots.includes(unavailable));
  assert.equal(validateTutorSlotStartAt('2026-12-07T13:00:00.000Z', { now: fixedNow }), '2026-12-07T13:00:00.000Z');
  assert.throws(
    () => validateTutorSlotStartAt('2026-12-07T12:00:00.000Z', { now: fixedNow }),
    /unavailable/,
  );
  assert.throws(
    () => validateTutorSlotStartAt('2026-12-05T10:00:00Z', { now: fixedNow }),
    /unavailable/,
  );
});

test('Zoom receives Lagos wall time while confirmation times are explicitly Lagos-localized', () => {
  const startAt = '2026-12-12T13:00:00.000Z';

  assert.equal(toZoomLocalStartTime(startAt), '2026-12-12T14:00:00');
  assert.match(formatTutorSessionTime(startAt), /14:00/);
});
