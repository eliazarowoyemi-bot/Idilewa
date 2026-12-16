import {
  GuardianConsentError,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { buildLearnerAnalytics } from './dashboardData.js';
import { lessonRoomUrl } from './lessonRoom.js';

const TUTOR_ROLES = new Set(['educator', 'tutor']);

function mapMeeting(meeting) {
  return {
    id: meeting.id,
    zoomMeetingId: meeting.zoom_meeting_id,
    topic: meeting.topic,
    details: meeting.details,
    learnerName: meeting.learner_name,
    joinUrl: meeting.join_url,
    roomUrl: lessonRoomUrl(meeting.id),
    password: meeting.meeting_password,
    startAt: meeting.start_at,
    durationMinutes: meeting.duration_minutes,
    createdAt: meeting.created_at,
    startedAt: meeting.started_at,
    endedAt: meeting.ended_at,
    notified: Boolean(meeting.start_notified_at),
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const { admin, profile } = await requireAuthenticatedProfile(req, ['child']);

    const [
      { data: meetingRows, error: meetingError },
      { data: connectionRows, error: connectionError },
      { data: progressRows, error: progressError },
      { data: codeRows, error: codeError },
      { data: voiceRows, error: voiceError },
      { data: guardianRow, error: guardianError },
    ] = await Promise.all([
      admin
        .from('educator_zoom_meetings')
        .select('id,zoom_meeting_id,join_url,meeting_password,start_at,duration_minutes,topic,details,learner_name,created_at,started_at,ended_at,start_notified_at,end_notified_at')
        .eq('child_id', profile.id)
        .order('start_at', { ascending: false })
        .limit(25),
      admin
        .from('educator_connection_requests')
        .select('id,educator_id,status,created_at,decided_at')
        .eq('child_id', profile.id)
        .in('status', ['pending', 'approved', 'declined', 'withdrawn', 'expired'])
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('progress')
        .select('user_id,lesson_type,lesson_id,completed_at')
        .eq('user_id', profile.id)
        .order('completed_at', { ascending: false })
        .limit(500),
      admin
        .from('code_submissions')
        .select('user_id,created_at')
        .eq('user_id', profile.id)
        .limit(500),
      admin
        .from('voice_submissions')
        .select('user_id,audio_score,created_at')
        .eq('user_id', profile.id)
        .limit(500),
      profile.parent_consent_request_id
        ? admin
          .from('guardian_access_requests')
          .select('id,parent_email,learner_alias,status')
          .eq('id', profile.parent_consent_request_id)
          .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (meetingError || connectionError || progressError || codeError || voiceError || guardianError) {
      throw new GuardianConsentError(503, 'Your learning dashboard could not be loaded.');
    }

    const connections = connectionRows || [];
    const educatorIds = [...new Set(connections.map((row) => row.educator_id).filter(Boolean))];
    let educators = [];
    if (educatorIds.length) {
      const { data, error } = await admin
        .from('profiles')
        .select('id,name,bio,teaching_focus,teaching_language,role')
        .in('id', educatorIds);
      if (error) throw new GuardianConsentError(503, 'Your tutors could not be loaded.');
      educators = (data || []).filter((educator) => TUTOR_ROLES.has(educator.role));
    }

    const educatorById = new Map(educators.map((educator) => [educator.id, educator]));
    const tutors = connections
      .filter((row) => row.status === 'approved' && educatorById.has(row.educator_id))
      .map((row) => {
        const educator = educatorById.get(row.educator_id);
        return {
          connectionId: row.id,
          id: educator.id,
          name: educator.name || 'Tutor',
          bio: educator.bio || '',
          teachingFocus: educator.teaching_focus || '',
          teachingLanguage: educator.teaching_language || '',
          connectedAt: row.decided_at || row.created_at,
        };
      });

    const requests = connections
      .filter((row) => educatorById.has(row.educator_id))
      .map((row) => ({
        id: row.id,
        tutor: educatorById.get(row.educator_id).name || 'Tutor',
        status: row.status,
        requestedAt: row.created_at,
        decidedAt: row.decided_at || null,
      }));

    const analytics = buildLearnerAnalytics({
      learners: [profile],
      progress: progressRows || [],
      codeSubmissions: codeRows || [],
      voiceSubmissions: voiceRows || [],
    })[0];

    return sendApiJson(res, 200, {
      learner: {
        id: profile.id,
        name: profile.name || 'Learner',
        email: profile.email || '',
        points: analytics.points,
        streak: analytics.streak,
        joinedAt: analytics.joinedAt,
        guardianManaged: Boolean(guardianRow?.parent_email),
        guardianAlias: guardianRow?.learner_alias || '',
      },
      tutors,
      requests,
      progress: {
        completedLessons: analytics.completedLessons,
        codingSessions: analytics.codingSessions,
        voicePractices: analytics.voicePractices,
        averageVoiceScore: analytics.averageVoiceScore,
        recentActivity: analytics.recentActivity,
        weeklyActivity: analytics.weeklyActivity,
      },
      zoomMeetings: (meetingRows || []).map(mapMeeting),
    });
  } catch (error) {
    return sendApiFailure(res, error, 'dashboard/child');
  }
}
