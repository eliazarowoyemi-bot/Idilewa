export const DEFAULT_MEETING_DURATION_MINUTES = 30;

export function meetingDurationMinutes(meeting) {
  const value = Number(meeting?.durationMinutes ?? meeting?.duration_minutes);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_MEETING_DURATION_MINUTES;
}

/** The moment a meeting is over: its scheduled end, or an earlier recorded end. */
export function meetingEndTime(meeting) {
  const rawStart = meeting?.startAt ?? meeting?.start_at;
  const start = typeof rawStart === 'string' ? Date.parse(rawStart) : NaN;
  if (!Number.isFinite(start)) return null;
  const scheduledEnd = start + meetingDurationMinutes(meeting) * 60 * 1000;
  const rawEnded = meeting?.endedAt ?? meeting?.ended_at;
  const ended = typeof rawEnded === 'string' && rawEnded ? Date.parse(rawEnded) : NaN;
  return Number.isFinite(ended) ? Math.min(scheduledEnd, ended) : scheduledEnd;
}

/** A meeting stays on a family dashboard only until its own time has elapsed. */
export function isMeetingVisible(meeting, now = Date.now()) {
  if (!meeting) return false;
  const end = meetingEndTime(meeting);
  return end === null || end > now;
}
