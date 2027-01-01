import { createClient } from '@supabase/supabase-js';
import { sendApiJson } from './authenticatedRequest.js';
import { isZoomSdkConfigured, zoomAutoRecording } from './zoomSdk.js';
import { observerLinkConfigured } from './zoomObserver.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SITE_ORIGIN = 'https://idilewa.com';

// The one address a family opens. It stays on Idilewa and opens Zoom from here.
export function lessonRoomUrl(meetingId) {
  const id = typeof meetingId === 'string' ? meetingId.trim() : '';
  if (!UUID_PATTERN.test(id)) return '';
  return `${SITE_ORIGIN}/lesson-room?room=${encodeURIComponent(id)}`;
}

/**
 * A room link is public, so the host check has to come from a real session token.
 * No token, an expired token or a different tutor all answer "not the host".
 */
/**
 * The tutor who created the lesson owns the screen. A lesson booked through the
 * family flow records the same tutor on lesson_bookings, so both places count:
 * one missing column should not strip the tutor of the only way to present.
 */
async function hostIdsFor(admin, meeting) {
  const ids = new Set();
  const owner = typeof meeting?.educator_id === 'string' ? meeting.educator_id.trim() : '';
  if (owner) ids.add(owner);
  if (meeting?.id) {
    try {
      const { data } = await admin
        .from('lesson_bookings')
        .select('educator_id')
        .eq('meeting_id', meeting.id)
        .limit(5);
      // One meeting can be shared by several booking rows, so read them all
      // instead of failing on a multi-row answer and losing the booking owner.
      for (const row of Array.isArray(data) ? data : []) {
        const booked = typeof row?.educator_id === 'string' ? row.educator_id.trim() : '';
        if (booked) ids.add(booked);
      }
    } catch {
      // The meeting owner above is still enough to answer.
    }
  }
  return ids;
}

/**
 * The signed-in caller, proved by a real session token. No token, an expired
 * token and an anonymous visitor all answer ''. The id stays on the server.
 */
async function callerUserId(req, admin) {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  const match = typeof header === 'string' ? header.match(/^Bearer ([A-Za-z0-9._~-]+)$/) : null;
  if (!match) return '';
  try {
    const { data, error } = await admin.auth.getUser(match[1]);
    if (error) return '';
    return data?.user?.id || '';
  } catch {
    return '';
  }
}

async function callerIsHost(admin, userId, meeting) {
  if (!userId) return false;
  const hosts = meeting instanceof Set ? meeting : await hostIdsFor(admin, meeting);
  if (!hosts.size) return false;
  return hosts.has(userId);
}

/**
 * Whether the caller is a tutor account at all. It lets the room show a tutor
 * the share control and the reason it cannot share yet, without ever handing
 * out the meeting owner's id.
 */
async function callerRole(admin, userId) {
  if (!userId) return '';
  try {
    const { data, error } = await admin
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle();
    if (error) return '';
    return typeof data?.role === 'string' ? data.role : '';
  } catch {
    return '';
  }
}

async function callerIsTutor(admin, userId) {
  return ['educator', 'tutor'].includes(await callerRole(admin, userId));
}

/** A child or adult learner account, so the room labels their share control. */
async function callerIsLearner(admin, userId) {
  return ['child', 'adult'].includes(await callerRole(admin, userId));
}

function getAdminClient() {
  const supabaseUrl = process.env.SUPABASE_URL
    || process.env.SUPABASE_PUBLIC_URL
    || process.env.NEXT_PUBLIC_SUPABASE_URL
    || process.env.VITE_SUPABASE_PROJECT_URL
    || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SECRET_KEY
    || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return null;
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// Public read of one lesson room. The room id is a random UUID, so it works as
// the share key. No email address or host link leaves this endpoint.
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  const room = typeof req.query?.room === 'string' ? req.query.room.trim() : '';
  if (!UUID_PATTERN.test(room)) {
    return sendApiJson(res, 400, { error: 'Choose a valid lesson room.' });
  }

  const admin = getAdminClient();
  if (!admin) {
    return sendApiJson(res, 503, { error: 'The lesson room is not available right now.' });
  }

  const { data: meeting, error } = await admin
    .from('educator_zoom_meetings')
    .select('id,topic,details,learner_name,start_at,duration_minutes,join_url,meeting_password,started_at,ended_at,educator_id')
    .eq('id', room)
    .maybeSingle();

  if (error) {
    console.error('[lesson-room] The lesson room could not be loaded.', error);
    return sendApiJson(res, 503, { error: 'The lesson room could not be loaded.' });
  }
  if (!meeting) {
    return sendApiJson(res, 404, { error: 'This lesson room was not found.' });
  }

  // Who created the lesson decides who owns the screen, so the caller's identity
  // is checked here rather than trusted from the browser. The tutor's id never
  // leaves this endpoint: only the answer comes back.
  const userId = await callerUserId(req, admin);
  const isHost = await callerIsHost(admin, userId, meeting);
  const isTutor = await callerIsTutor(admin, userId);
  const isLearner = await callerIsLearner(admin, userId);

  // The room never hands out an external meeting link or passcode: the lesson
  // itself happens inside idilewa.com, in the embedded Zoom meeting.
  return sendApiJson(res, 200, {
    room: {
      isHost,
      isTutor,
      isLearner,
      zoom: {
        enabled: Boolean(meeting.zoom_meeting_id) && isZoomSdkConfigured(),
        autoRecording: zoomAutoRecording() === 'cloud',
        observers: observerLinkConfigured(),
      },
      id: meeting.id,
      topic: meeting.topic,
      details: meeting.details,
      learnerName: meeting.learner_name,
      startAt: meeting.start_at,
      durationMinutes: meeting.duration_minutes,
      startedAt: meeting.started_at,
      endedAt: meeting.ended_at,
    },
  });
}
