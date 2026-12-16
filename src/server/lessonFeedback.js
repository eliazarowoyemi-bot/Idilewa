/**
 * Stage 12: the tutor records attendance, feedback and homework after a lesson.
 * One record per meeting, so a tutor can correct a mistake without duplicates.
 */
import { isMissingTable } from './lessonBooking.js';

export { isMissingTable };

export const ATTENDANCE = ['attended', 'late', 'missed'];

const clean = (value) => (typeof value === 'string' ? value.trim() : '');

export function normalizeFeedback(input = {}) {
  const errors = {};
  const attendance = clean(input.attendance).toLowerCase() || 'attended';
  const summary = clean(input.summary).slice(0, 1000);
  const nextSteps = clean(input.nextSteps).slice(0, 1000);
  const homeworkTitle = clean(input.homeworkTitle).slice(0, 120);
  const homeworkBody = clean(input.homeworkBody).slice(0, 1000);
  const dueRaw = clean(input.homeworkDue);

  if (!ATTENDANCE.includes(attendance)) errors.attendance = 'Choose attended, late or missed.';
  if (summary.length < 2) errors.summary = 'Write a short note about how the lesson went.';
  if (homeworkTitle && !homeworkBody) errors.homeworkBody = 'Describe the homework your learner should do.';

  let homeworkDue = null;
  if (dueRaw) {
    const parsed = new Date(`${dueRaw}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) errors.homeworkDue = 'Choose a valid due date.';
    else homeworkDue = dueRaw;
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: {
      attendance,
      summary,
      nextSteps,
      homeworkTitle,
      homeworkBody,
      homeworkDue,
    },
  };
}

export function mapFeedback(row) {
  return {
    id: row.id,
    meetingId: row.meeting_id,
    attendance: row.attendance,
    summary: row.summary,
    nextSteps: row.next_steps || '',
    homeworkTitle: row.homework_title || '',
    homeworkBody: row.homework_body || '',
    homeworkDue: row.homework_due || null,
    createdAt: row.created_at,
    hasHomework: Boolean(row.homework_body),
  };
}
