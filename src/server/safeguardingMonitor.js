import { createHash } from 'node:crypto';
import { GuardianConsentError, readJsonBody, sendApiFailure, sendApiJson } from './authenticatedRequest.js';
import { requireSafeguardingAdmin } from './safeguardingAccess.js';
import { observerLinkConfigured, observerRoomUrl } from './zoomObserver.js';
import { isZoomSdkConfigured, readZoomSdkCredentials } from './zoomSdk.js';

const PUBLIC_ORIGIN = 'https://idilewa.com';
const RANGE_DAYS = new Set([1, 7, 30, 90]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// A lesson can run long, so it stays watchable for a while after its scheduled
// start and until Zoom says it ended.
const MONITOR_WINDOW_HOURS = 6;

const LESSON_COLUMNS = 'id,educator_id,child_id,topic,learner_name,start_at,duration_minutes,started_at,ended_at,admin_notified_at';
const NOTICE_COLUMNS = 'id,meeting_id,event,topic,learner_name,duration_minutes,started_at,completed_at,created_at,file_type,play_url,share_url';

export function normalizeSafeguardingDays(value) {
  const days = Number(value);
  return RANGE_DAYS.has(days) ? days : 7;
}

export function safeguardingSince(days, now = new Date()) {
  return new Date(now.getTime() - normalizeSafeguardingDays(days) * 24 * 60 * 60 * 1000).toISOString();
}

export function lessonState(row, now = new Date()) {
  if (!row) return 'unknown';
  if (row.ended_at) return 'ended';
  if (row.started_at) return 'live';
  return new Date(row.start_at) > now ? 'scheduled' : 'waiting';
}

/** A lesson that ended is history; only a running or imminent one takes a live link. */
export function isWatchable(row, now = new Date()) {
  if (!row || row.ended_at) return false;
  const start = new Date(row.start_at).getTime();
  if (!Number.isFinite(start)) return true;
  return start >= now.getTime() - MONITOR_WINDOW_HOURS * 60 * 60 * 1000;
}

export function sdkKeyReusesServerClientId(env = process.env) {
  const clientId = typeof env?.ZOOM_CLIENT_ID === 'string' ? env.ZOOM_CLIENT_ID.trim() : '';
  const credentials = readZoomSdkCredentials(env);
  return Boolean(clientId && credentials && credentials.sdkKey === clientId);
}

function personRef(row) {
  if (!row) return null;
  return { id: row.id, name: row.name || 'Unnamed person', role: row.role || '' };
}

/**
 * A lesson as safeguarding sees it: who teaches, who learns, when, whether the
 * team was told, and the two links they may need. Never a join link, a meeting
 * password or a family email.
 */
export function safeguardingLessonView(row, profileById, { now = new Date(), env = process.env } = {}) {
  const state = lessonState(row, now);
  const lesson = row.child_id ? profileById.get(row.child_id) : null;
  return {
    id: row.id,
    topic: row.topic || 'Idilewa lesson',
    tutor: personRef(profileById.get(row.educator_id)),
    learner: personRef(lesson),
    learnerName: lesson?.name || row.learner_name || 'Learner',
    startAt: row.start_at,
    durationMinutes: row.duration_minutes,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    adminNotifiedAt: row.admin_notified_at || null,
    state,
    watchable: state !== 'ended',
    // The link the family already received, for a guardian who lost the email.
    familyUrl: `${PUBLIC_ORIGIN}/lesson-room?room=${encodeURIComponent(row.id)}`,
    observerUrl: state === 'ended' ? '' : observerRoomUrl(row.id, { env, label: 'Safeguarding team' }),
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

export async function getSafeguardingOverview(admin, { days = 7, now = new Date(), env = process.env } = {}) {
  const rangeDays = normalizeSafeguardingDays(days);
  const since = safeguardingSince(rangeDays, now);
  const windowStart = new Date(now.getTime() - MONITOR_WINDOW_HOURS * 60 * 60 * 1000).toISOString();

  const lessonsQuery = admin
    .from('educator_zoom_meetings')
    .select(LESSON_COLUMNS)
    .gte('start_at', windowStart)
    .order('start_at', { ascending: true })
    .limit(50);
  const noticesQuery = admin
    .from('lesson_recording_notices')
    .select(NOTICE_COLUMNS)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(50);

  const [lessonResult, noticeResult] = await Promise.all([lessonsQuery, noticesQuery]);
  if (lessonResult.error) throw new GuardianConsentError(503, 'The lessons could not be read.');

  const rows = Array.isArray(lessonResult.data) ? lessonResult.data : [];
  const profileIds = [...new Set(rows.flatMap((row) => [row.educator_id, row.child_id]).filter(Boolean))];
  let profileById = new Map();
  if (profileIds.length) {
    const { data: profiles } = await admin.from('profiles').select('id,name,role').in('id', profileIds);
    profileById = new Map((Array.isArray(profiles) ? profiles : []).map((row) => [row.id, row]));
  }

  const lessons = rows
    .filter((row) => isWatchable(row, now))
    .map((row) => safeguardingLessonView(row, profileById, { now, env }));

  return {
    range: { days: rangeDays, since },
    generatedAt: now.toISOString(),
    observersConfigured: observerLinkConfigured(env),
    meetingRoomConfigured: isZoomSdkConfigured(env),
    // The Server-to-Server OAuth client creates meetings; the Meeting SDK app
    // joins them. They are two different apps, and their secrets are not
    // interchangeable. Catching the copy-paste here is cheaper than a room that
    // only fails once a child is waiting in it.
    sdkKeyReusesServerClientId: sdkKeyReusesServerClientId(env),
    live: lessons.filter((lesson) => lesson.state === 'live' || lesson.state === 'waiting'),
    upcoming: lessons.filter((lesson) => lesson.state === 'scheduled'),
    recordings: (Array.isArray(noticeResult.data) ? noticeResult.data : []).map(recordingNoticeView),
  };
}

/** One fresh link, minted when the team presses watch on a particular lesson. */
export async function createWatchLink(admin, meetingId, { env = process.env, now = new Date() } = {}) {
  const id = typeof meetingId === 'string' ? meetingId.trim().toLowerCase() : '';
  if (!UUID_PATTERN.test(id)) throw new GuardianConsentError(400, 'Choose a lesson to watch.');

  const { data: row, error } = await admin
    .from('educator_zoom_meetings')
    .select('id,topic,learner_name,start_at,ended_at')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new GuardianConsentError(503, 'That lesson could not be read.');
  if (!row) throw new GuardianConsentError(404, 'That lesson was not found.');
  if (row.ended_at) throw new GuardianConsentError(409, 'That lesson has ended.');

  const url = observerRoomUrl(row.id, { env, label: 'Safeguarding team', now: now.getTime() });
  if (!url) {
    throw new GuardianConsentError(503, 'Watching is not set up yet. Add ZOOM_OBSERVER_SECRET to the deployment.');
  }
  return {
    url,
    topic: row.topic || 'Idilewa lesson',
    learnerName: row.learner_name || 'Learner',
    startAt: row.start_at,
  };
}

/**
 * Who watched which child's lesson is safeguarding evidence, so it is written
 * down. A failed write is logged and swallowed: it must never block the watch.
 */
export async function recordSafeguardingAudit(admin, req, viewer, action, { resourceType = 'lesson', resourceId = null, reason = null } = {}) {
  try {
    const forwarded = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
    const { error } = await admin.from('admin_audit_log').insert({
      admin_user_id: viewer.id,
      admin_email: viewer.email || 'unknown',
      action,
      resource_type: resourceType,
      resource_id: resourceId ? String(resourceId) : null,
      reason,
      ip_hash: createHash('sha256').update(`${forwarded}|${process.env.ADMIN_AUDIT_SALT || ''}`).digest('hex'),
      user_agent: String(req.headers?.['user-agent'] || '').slice(0, 400),
    });
    if (error) throw error;
    return true;
  } catch (error) {
    console.warn('[safeguarding] The audit row could not be written.', { message: error?.message });
    return false;
  }
}

function queryValue(req, key) {
  const value = req.query?.[key];
  if (Array.isArray(value)) return value[0] ?? '';
  if (typeof value === 'string') return value;
  try {
    return new URL(req.url || '/', 'https://idilewa.local').searchParams.get(key) ?? '';
  } catch {
    return '';
  }
}

export default async function safeguardingHandler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const { admin, viewer } = await requireSafeguardingAdmin(req);

    if (req.method === 'GET') {
      const overview = await getSafeguardingOverview(admin, { days: queryValue(req, 'days') });
      void recordSafeguardingAudit(admin, req, viewer, 'safeguarding.overview_viewed', { resourceType: 'safeguarding' });
      return sendApiJson(res, 200, { ...overview, viewer });
    }

    const body = readJsonBody(req);
    const link = await createWatchLink(admin, body?.meetingId);
    void recordSafeguardingAudit(admin, req, viewer, 'safeguarding.lesson_watched', {
      resourceId: String(body?.meetingId || ''),
      reason: 'Observer link minted from the safeguarding desk.',
    });
    return sendApiJson(res, 200, link);
  } catch (error) {
    return sendApiFailure(res, error, '[safeguarding]');
  }
}
