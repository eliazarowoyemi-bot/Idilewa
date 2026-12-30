import { countRows, selectRows } from './supabase.js';

const RANGE_DAYS = new Set([1, 7, 30, 90]);
const TUTORING_EVENTS = [
  'tutoring.connection_requested',
  'tutoring.connection_approved',
  'tutoring.lesson_created',
  'tutoring.lesson_started',
  'tutoring.lesson_ended',
  'tutoring.feedback_submitted',
];

export function normalizeTutoringDays(value) {
  const days = Number(value);
  return RANGE_DAYS.has(days) ? days : 7;
}

export function tutoringSince(days, now = new Date()) {
  return new Date(now.getTime() - normalizeTutoringDays(days) * 24 * 60 * 60 * 1000).toISOString();
}

export function meetingState(row, now = new Date()) {
  if (!row) return 'unknown';
  if (row.ended_at) return 'ended';
  if (row.started_at) return 'live';
  return new Date(row.start_at) > now ? 'scheduled' : 'waiting';
}

export function personRef(row) {
  if (!row) return null;
  return { id: row.id, name: row.name || 'Unnamed person', role: row.role || '' };
}

function learnerName(meeting, profile) {
  return profile?.name || meeting.learner_name || 'Learner';
}

export async function getTutoringOverview({ days = 7 } = {}) {
  const safeDays = normalizeTutoringDays(days);
  const since = tutoringSince(safeDays);
  const now = new Date().toISOString();
  const sinceQuery = encodeURIComponent(since);
  const nowQuery = encodeURIComponent(now);

  const [
    upcomingLessons,
    completedLessons,
    liveLessons,
    tutors,
    pendingConnections,
    confirmedBookings,
    feedbackRecords,
    confirmedZoomSessions,
    upcomingRows,
    recentMeetingRows,
    bookingRows,
    connectionRows,
    teachingRows,
    activityRows,
  ] = await Promise.all([
    countRows('educator_zoom_meetings', `start_at=gte.${nowQuery}&ended_at=is.null`),
    countRows('educator_zoom_meetings', `ended_at=not.is.null&ended_at=gte.${sinceQuery}`),
    countRows('educator_zoom_meetings', `started_at=not.is.null&ended_at=is.null`),
    countRows('profiles', 'role=eq.educator'),
    countRows('educator_connection_requests', 'status=eq.pending'),
    countRows('lesson_bookings', `status=eq.confirmed&starts_at=gte.${nowQuery}`),
    countRows('lesson_feedback', `created_at=gte.${sinceQuery}`),
    countRows('zoom_sessions', `status=eq.confirmed&start_at=gte.${sinceQuery}`),
    selectRows('educator_zoom_meetings', `select=id,educator_id,child_id,topic,learner_name,start_at,duration_minutes,started_at,ended_at,created_at&start_at=gte.${nowQuery}&ended_at=is.null&order=start_at.asc&limit=20`),
    selectRows('educator_zoom_meetings', `select=id,educator_id,child_id,topic,learner_name,start_at,duration_minutes,started_at,ended_at,created_at&started_at=not.is.null&start_at=gte.${sinceQuery}&order=start_at.desc&limit=20`),
    selectRows('lesson_bookings', `select=id,learner_id,educator_id,subject,starts_at,duration_minutes,status,created_at&created_at=gte.${sinceQuery}&order=starts_at.desc&limit=20`),
    selectRows('educator_connection_requests', `select=id,educator_id,child_id,status,created_at,decided_at&created_at=gte.${sinceQuery}&order=created_at.desc&limit=20`),
    selectRows('tutor_teaching_requests', `select=id,educator_id,child_id,decision,created_at,decided_at&decided_at=gte.${sinceQuery}&order=decided_at.desc&limit=20`),
    selectRows('activity_events', `select=id,occurred_at,event_type,actor_role,route,source,metadata&event_type=in.(${TUTORING_EVENTS.join(',')})&occurred_at=gte.${sinceQuery}&order=occurred_at.desc&limit=30`),
  ]);

  const profileIds = [...new Set([
    ...(upcomingRows || []).flatMap((row) => [row.educator_id, row.child_id]),
    ...(recentMeetingRows || []).flatMap((row) => [row.educator_id, row.child_id]),
    ...(bookingRows || []).flatMap((row) => [row.learner_id, row.educator_id]),
    ...(connectionRows || []).flatMap((row) => [row.educator_id, row.child_id]),
    ...(teachingRows || []).flatMap((row) => [row.educator_id, row.child_id]),
  ].filter(Boolean))];
  const profiles = profileIds.length
    ? await selectRows('profiles', `select=id,name,role,points,streak&id=in.(${profileIds.map(encodeURIComponent).join(',')})`)
    : [];
  const profileById = new Map((profiles || []).map((row) => [row.id, row]));

  const meetingView = (row) => ({
    id: row.id,
    topic: row.topic,
    tutor: personRef(profileById.get(row.educator_id)),
    learner: personRef(profileById.get(row.child_id)),
    learnerName: learnerName(row, profileById.get(row.child_id)),
    startAt: row.start_at,
    durationMinutes: row.duration_minutes,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    state: meetingState(row),
    createdAt: row.created_at,
  });

  return {
    range: { days: safeDays, since },
    stats: {
      upcomingLessons,
      completedLessons,
      liveLessons,
      tutors,
      pendingConnections,
      confirmedBookings,
      feedbackRecords,
      confirmedZoomSessions,
    },
    upcoming: (upcomingRows || []).map(meetingView),
    recentMeetings: (recentMeetingRows || []).map(meetingView),
    bookings: (bookingRows || []).map((row) => ({
      id: row.id,
      subject: row.subject,
      tutor: personRef(profileById.get(row.educator_id)),
      learner: personRef(profileById.get(row.learner_id)),
      startsAt: row.starts_at,
      durationMinutes: row.duration_minutes,
      status: row.status,
      createdAt: row.created_at,
    })),
    connections: (connectionRows || []).map((row) => ({
      id: row.id,
      tutor: personRef(profileById.get(row.educator_id)),
      learner: personRef(profileById.get(row.child_id)),
      status: row.status,
      createdAt: row.created_at,
      decidedAt: row.decided_at,
    })),
    teachingRequests: (teachingRows || []).map((row) => ({
      id: row.id,
      tutor: personRef(profileById.get(row.educator_id)),
      learner: personRef(profileById.get(row.child_id)),
      decision: row.decision,
      createdAt: row.created_at,
      decidedAt: row.decided_at,
    })),
    activity: activityRows || [],
  };
}
