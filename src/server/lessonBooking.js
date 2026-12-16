/**
 * Stage 9: booking a lesson.
 *
 * A child's booking is created as `pending_guardian` and only moves to
 * `pending_tutor` after a guardian approves it. An adult's booking goes to
 * `pending_tutor` immediately. The tutor confirms or declines either way.
 */

export const DURATIONS = [30, 45, 60, 90];
export const LEAD_TIME_MS = 60 * 60 * 1000;
export const HORIZON_DAYS = 90;
export const BOOKING_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;

const SLOT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const clean = (value) => (typeof value === 'string' ? value.trim() : '');

/** Children wait for a guardian; adults go straight to the tutor. */
export function bookingStatusFor(category) {
  return category === 'child' ? 'pending_guardian' : 'pending_tutor';
}

export function normalizeBooking(input = {}, now = new Date()) {
  const errors = {};
  const subject = clean(input.subject).slice(0, 60);
  const objective = clean(input.objective).slice(0, 140);
  const startsAtRaw = clean(input.startsAt);
  const durationMinutes = Number(input.durationMinutes);

  if (subject.length < 2) errors.subject = 'Say which subject this lesson is for.';

  const startsAt = SLOT_PATTERN.test(startsAtRaw) ? new Date(startsAtRaw) : null;
  if (!startsAt || Number.isNaN(startsAt.getTime())) {
    errors.startsAt = 'Choose a date and time for the lesson.';
  } else {
    const delta = startsAt.getTime() - now.getTime();
    if (delta < LEAD_TIME_MS) errors.startsAt = 'Pick a time at least an hour from now.';
    else if (delta > HORIZON_DAYS * 24 * 60 * 60 * 1000) errors.startsAt = 'Bookings open up to 90 days ahead.';
  }

  if (!DURATIONS.includes(durationMinutes)) errors.durationMinutes = 'Choose 30, 45, 60 or 90 minutes.';

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: {
      subject,
      objective,
      startsAt: startsAt ? startsAt.toISOString() : '',
      durationMinutes,
    },
  };
}

/** Statuses a learner is allowed to see, newest first. */
export const VISIBLE_STATUSES = ['pending_guardian', 'pending_tutor', 'confirmed', 'declined', 'cancelled', 'completed'];

export function mapBooking(row, tutorsById = new Map()) {
  const tutor = tutorsById.get(row.educator_id);
  return {
    id: row.id,
    tutorId: row.educator_id,
    tutorName: tutor?.name || 'Your tutor',
    subject: row.subject || '',
    objective: row.objective || '',
    startsAt: row.starts_at,
    durationMinutes: row.duration_minutes,
    status: row.status,
    decidedAt: row.decided_at || null,
    createdAt: row.created_at,
    needsGuardian: row.status === 'pending_guardian',
  };
}

/** True when the failure means the migration has not been applied yet. */
export function isMissingTable(error) {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || /does not exist|schema cache/i.test(error.message || '');
}

/**
 * Stage 10: a classroom invitation is authorised per meeting.
 * An adult's invitation is authorised the moment the tutor sends it. A child's
 * invitation is authorised only once a guardian approves the booking row that
 * points at that meeting.
 */
export function meetingAuthorisation({ category, meetingId, bookingsByMeetingId = new Map() }) {
  if (category !== 'child') return { authorised: true, authorisationStatus: 'not_required' };
  const booking = bookingsByMeetingId.get(meetingId);
  if (!booking) return { authorised: false, authorisationStatus: 'pending_guardian' };
  if (booking.status === 'confirmed') return { authorised: true, authorisationStatus: 'approved' };
  if (booking.status === 'declined' || booking.status === 'cancelled') {
    return { authorised: false, authorisationStatus: booking.status };
  }
  return { authorised: false, authorisationStatus: booking.status };
}
