import { selectRows } from './supabase.js';
import { observerRoomUrl, observerSecret } from './zoomObserver.js';

const PUBLIC_ORIGIN = 'https://idilewa.com';
const RANGE_DAYS = new Set([1, 7, 30, 90]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// A lesson can run long, so a meeting stays monitorable for a while after its
// scheduled start and until Zoom says it ended.
const MONITOR_WINDOW_HOURS = 6;

export function normalizeMonitorDays(value) {
  const days = Number(value);
  return RANGE_DAYS.has(days) ? days : 7;
}

export function monitorSince(days, now = new Date()) {
  return new Date(now.getTime() - normalizeMonitorDays(days) * 24 * 60 * 60 * 1000).toISOString();
}

export function lessonState(row, now = new Date()) {
  if (!row) return 'unknown';
  if (row.ended_at) return 'ended';
  if (row.started_at) return 'live';
  return new Date(row.start_at) > now ? 'scheduled' : 'waiting';
}

/** Only a lesson still running or about to start is worth a live observer link. */
export function isMonitorable(row, now = new Date()) {
  if (!row || row.ended_at) return false;
  const start = new Date(row.start_at).getTime();
  if (!Number.isFinite(start)) return true;
  return start >= now.getTime() - MONITOR_WINDOW_HOURS * 60 * 60 * 1000;
}

function personRef(row) {
  if (!row) return null;
  return { id: row.id, name: row.name || 'Unnamed person', role: row.role || '' };
}

/**
 * The record of a lesson, as safeguarding sees it: who teaches, who learns, when,
 * and whether the cloud recording has landed. No join link, no meeting password,
 * no family email.
 */
export function monitorLessonView(row, profileById, { now = new Date(), secret = process.env.ZOOM_OBSERVER_SECRET } = {}) {
  const state = lessonState(row, now);
  const url = state === 'ended' ? '' : observerRoomUrl(row.id, { label: 'Safeguarding team', secret });
  return {
    id: row.id,
    topic: row.topic || 'Idilewa lesson',
    tutor: personRef(profileById.get(row.educator_id)),
    learner: personRef(profileById.get(row.child_id)),
    learnerName: profileById.get(row.child_id)?.name || row.learner_name || 'Learner',
    startAt: row.start_at,
    durationMinutes: row.duration_minutes,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    // Whether the safeguarding email left the server when the lesson was made.
    adminNotifiedAt: row.admin_notified_at || null,
    state,
    monitorable: state !== 'ended',
    // The link the family already received, for a guardian who lost the email.
    familyUrl: `${PUBLIC_ORIGIN}/lesson-room?room=${encodeURIComponent(row.id)}`,
    observerUrl: url,
  };
}

export function recordingNoticeView(row) {
  return {
    id: row.id,
    event: row.event,
    topic: row.topic || 'Idilewa lesson',
    learnerName: row.learner_name || 'Learner',
    durationMinutes: row.duration_minutes,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    fileType: row.file_type,
    playUrl: row.play_url || '',
    shareUrl: row.share_url || '',
    meetingId: row.meeting_id,
  };
}

export async function getMonitorOverview({ days = 7 } = {}) {
  const safeDays = normalizeMonitorDays(days);
  const since = monitorSince(safeDays);
  const now = new Date();
  const nowIso = now.toISOString();
  const windowStart = new Date(now.getTime() - MONITOR_WINDOW_HOURS * 60 * 60 * 1000).toISOString();

  const [lessonRows, noticeRows] = await Promise.all([
    selectRows(
      'educator_zoom_meetings',
      `select=id,educator_id,child_id,topic,learner_name,start_at,duration_minutes,started_at,ended_at,admin_notified_at&start_at=gte.${encodeURIComponent(windowStart)}&order=start_at.asc&limit=50`,
    ),
    selectRows(
      'lesson_recording_notices',
      `select=id,meeting_id,event,topic,learner_name,duration_minutes,started_at,completed_at,created_at,file_type,play_url,share_url&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=50`,
    ).catch(() => []),
  ]);

  const rows = Array.isArray(lessonRows) ? lessonRows : [];
  const profileIds = [...new Set(rows.flatMap((row) => [row.educator_id, row.child_id]).filter(Boolean))];
  const profiles = profileIds.length
    ? await selectRows('profiles', `select=id,name,role&id=in.(${profileIds.map(encodeURIComponent).join(',')})`)
    : [];
  const profileById = new Map((profiles || []).map((row) => [row.id, row]));
  const lessons = rows
    .filter((row) => isMonitorable(row, now))
    .map((row) => monitorLessonView(row, profileById, { now }));

  return {
    range: { days: safeDays, since },
    generatedAt: nowIso,
    observersConfigured: Boolean(observerSecret()),
    live: lessons.filter((lesson) => lesson.state === 'live' || lesson.state === 'waiting'),
    upcoming: lessons.filter((lesson) => lesson.state === 'scheduled'),
    recordings: (Array.isArray(noticeRows) ? noticeRows : []).map(recordingNoticeView),
  };
}

/** A single fresh link, minted when an admin presses Monitor. */
export async function monitorLink(meetingId) {
  const id = typeof meetingId === 'string' ? meetingId.trim().toLowerCase() : '';
  if (!UUID_PATTERN.test(id)) {
    const error = new Error('Choose a lesson to monitor.');
    error.statusCode = 400;
    throw error;
  }
  const rows = await selectRows(
    'educator_zoom_meetings',
    `select=id,topic,learner_name,start_at,ended_at&id=eq.${encodeURIComponent(id)}&limit=1`,
  );
  const row = rows?.[0];
  if (!row) {
    const error = new Error('That lesson was not found.');
    error.statusCode = 404;
    throw error;
  }
  if (row.ended_at) {
    const error = new Error('That lesson has ended.');
    error.statusCode = 409;
    throw error;
  }
  const url = observerRoomUrl(row.id, { label: 'Safeguarding team' });
  if (!url) {
    const error = new Error('Monitoring is not configured yet. Add ZOOM_OBSERVER_SECRET to both deployments.');
    error.statusCode = 503;
    throw error;
  }
  return { url, topic: row.topic || 'Idilewa lesson', learnerName: row.learner_name || 'Learner', startAt: row.start_at };
}
