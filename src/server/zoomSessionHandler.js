import {
  GuardianConsentError,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { createGuardianAdmin } from './guardianConsent.js';
import {
  buildZoomMeetingSignature,
  isZoomSdkConfigured,
  readZoomSdkCredentials,
  zoomAutoRecording,
  zoomMeetingNumber,
  zoomSdkVersion,
  zoomSignatureRole,
} from './zoomSdk.js';
import { verifyObserverToken } from './zoomObserver.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LESSON_ROLES = ['child', 'adult', 'parent', 'educator', 'tutor'];
const LEARNER_ROLES = new Set(['child', 'adult']);
const TUTOR_ROLES = new Set(['educator', 'tutor']);
const MEETING_COLUMNS = 'id,educator_id,child_id,topic,learner_name,start_at,duration_minutes,zoom_meeting_id,meeting_password,parent_email,child_email,started_at,ended_at';

function emailList(value) {
  return String(value ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

function displayName(value, fallback) {
  const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return (name || fallback).slice(0, 60);
}

/**
 * Who may open a lesson, decided on the server from the signed-in profile.
 *
 * The host is the tutor who owns the meeting. A learner joins when the row names
 * them, or when the lesson was created before their sign-in existed and their
 * own address is one of the invited learners. A parent joins on the address the
 * invitation was sent to. Every other account, including an unrelated tutor, is
 * refused: a room id is unguessable, but knowing it is not consent to sit in on
 * a child's lesson.
 */
export function resolveLessonAccess({
  meeting,
  userId = '',
  role = '',
  email = '',
  hostIds = [],
} = {}) {
  const accountId = typeof userId === 'string' ? userId.trim() : '';
  const hosts = new Set((Array.isArray(hostIds) ? hostIds : [hostIds])
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean));
  if (accountId && hosts.has(accountId)) return 'host';

  if (!accountId) return 'denied';
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const learnerId = typeof meeting?.child_id === 'string' ? meeting.child_id.trim() : '';
  const learners = emailList(meeting?.child_email);
  const guardians = emailList(meeting?.parent_email);

  if (LEARNER_ROLES.has(role)) {
    if (learnerId && learnerId === accountId) return 'participant';
    // A lesson for a parent-managed child has no learner sign-in to name, so the
    // invitation itself is the proof: only that child's mailbox holds it.
    if (!learnerId && learners.includes(address)) return 'participant';
    // A row with no learner and no invited address names nobody, so it proves
    // nothing. Knowing a room id is not consent to sit in a child's lesson.
    return 'denied';
  }

  if (role === 'parent') {
    if (guardians.includes(address)) return 'participant';
    return 'denied';
  }

  if (TUTOR_ROLES.has(role)) return 'denied';
  return 'denied';
}

/**
 * The participants list label. A child joins as their own name followed by the
 * platform, so a tutor looking at a tile always knows which lesson room they are
 * in; an adult learner is left with their own name.
 */
export const CHILD_ROOM_SUFFIX = ' · Idilewa Technologies';

export function zoomUserName({ access, observer, label, profileName, learnerName, child = false }) {
  if (observer) return displayName(label, 'Safeguarding team');
  if (access === 'host') return displayName(profileName, 'Tutor');
  const name = displayName(profileName, displayName(learnerName, 'Learner'));
  if (!child) return name;
  return `${name.slice(0, 60 - CHILD_ROOM_SUFFIX.length)}${CHILD_ROOM_SUFFIX}`;
}

/**
 * Everything the browser needs to join, and nothing it does not: no host link,
 * no join link, no tutor id, no meeting-lesson mapping beyond this room.
 */
export function buildZoomSession({ meeting, access, observer = false, label = '', profile = {}, now = Date.now() } = {}) {
  const credentials = readZoomSdkCredentials();
  if (!credentials) throw new GuardianConsentError(503, 'The lesson room is not set up yet.');
  const number = zoomMeetingNumber(meeting?.zoom_meeting_id);
  if (!number) throw new GuardianConsentError(409, 'This lesson has no meeting number. Ask your tutor to create the lesson again.');

  const role = access === 'host' ? zoomSignatureRole({ isHost: true }) : zoomSignatureRole();
  const signature = buildZoomMeetingSignature({
    sdkKey: credentials.sdkKey,
    sdkSecret: credentials.sdkSecret,
    meetingNumber: number,
    role,
    now,
  });

  return {
    sdkKey: credentials.sdkKey,
    signature,
    meetingNumber: number,
    password: typeof meeting.meeting_password === 'string' ? meeting.meeting_password : '',
    userName: zoomUserName({
      access,
      observer,
      label,
      profileName: profile?.name,
      learnerName: meeting?.learner_name,
      child: profile?.role === 'child',
    }),
    userEmail: typeof profile?.email === 'string' ? profile.email : '',
    role,
    // An observer watches and listens. The client keeps their camera off and
    // their microphone muted, and offers no control that could change that.
    observer: Boolean(observer),
    autoRecord: zoomAutoRecording() === 'cloud',
    sdkVersion: zoomSdkVersion(),
    room: {
      id: meeting.id,
      topic: typeof meeting.topic === 'string' ? meeting.topic : '',
      learnerName: typeof meeting.learner_name === 'string' ? meeting.learner_name : '',
      startAt: meeting.start_at || null,
      durationMinutes: meeting.duration_minutes ?? null,
      isHost: access === 'host',
    },
  };
}

async function hostIdsFor(admin, meeting) {
  const ids = new Set();
  if (typeof meeting?.educator_id === 'string' && meeting.educator_id.trim()) {
    ids.add(meeting.educator_id.trim());
  }
  if (meeting?.id) {
    try {
      const { data } = await admin
        .from('lesson_bookings')
        .select('educator_id')
        .eq('meeting_id', meeting.id)
        .limit(5);
      for (const row of Array.isArray(data) ? data : []) {
        if (typeof row?.educator_id === 'string' && row.educator_id.trim()) ids.add(row.educator_id.trim());
      }
    } catch {
      // The meeting owner is still a correct host answer.
    }
  }
  return [...ids];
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

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  const room = String(queryValue(req, 'room') || '').trim();
  if (!UUID_PATTERN.test(room)) return sendApiJson(res, 400, { error: 'Choose a valid lesson room.' });

  try {
    const admin = createGuardianAdmin();
    const { data: meeting, error } = await admin
      .from('educator_zoom_meetings')
      .select(MEETING_COLUMNS)
      .eq('id', room)
      .maybeSingle();
    if (error) {
      console.error('[zoom/session] The lesson could not be loaded.', error);
      throw new GuardianConsentError(503, 'The lesson room could not be opened.');
    }
    if (!meeting) throw new GuardianConsentError(404, 'This lesson room was not found.');
    if (meeting.ended_at) throw new GuardianConsentError(409, 'This lesson has ended. Ask your tutor for a new lesson room.');
    if (!isZoomSdkConfigured()) {
      console.error('[zoom/session] ZOOM_MEETING_SDK_KEY or ZOOM_MEETING_SDK_SECRET is missing.');
      throw new GuardianConsentError(503, 'The lesson room is not set up yet. Please contact support.');
    }

    // The admin console watches through a signed link, because it is a separate
    // deployment with its own sign-in and no learner profile here.
    const watch = String(queryValue(req, 'watch') || '').trim();
    if (watch) {
      const claims = verifyObserverToken(watch, { room });
      if (!claims) throw new GuardianConsentError(403, 'This monitoring link is not valid any more. Open the lesson from the admin console.');
      return sendApiJson(res, 200, {
        session: buildZoomSession({ meeting, access: 'observer', observer: true, label: claims.label }),
      });
    }

    const { profile } = await requireAuthenticatedProfile(req, LESSON_ROLES, { requireAal2: false });
    const hostIds = await hostIdsFor(admin, meeting);
    const access = resolveLessonAccess({
      meeting,
      userId: profile.id,
      role: profile.role,
      email: profile.email,
      hostIds,
    });
    if (access !== 'host' && access !== 'participant') {
      throw new GuardianConsentError(403, 'This lesson room belongs to another family. Ask your tutor to invite you.');
    }

    return sendApiJson(res, 200, {
      session: buildZoomSession({ meeting, access, profile }),
    });
  } catch (error) {
    return sendApiFailure(res, error, '[zoom/session]');
  }
}
