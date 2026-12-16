import {
  GuardianConsentError,
  readJsonBody,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { lessonRoomUrl } from './lessonRoom.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const { admin, profile } = await requireAuthenticatedProfile(req, ['child']);
    const { data: meetingRows, error } = await admin
      .from('educator_zoom_meetings')
      .select('id,zoom_meeting_id,join_url,start_url,meeting_password,start_at,duration_minutes,topic,details,learner_name,created_at,started_at,ended_at,start_notified_at,end_notified_at')
      .eq('child_id', profile.id)
      .order('start_at', { ascending: false })
      .limit(25);
    if (error) throw new GuardianConsentError(503, 'Your Zoom lessons could not be loaded.');

    const zoomMeetings = (meetingRows || []).map((meeting) => ({
      id: meeting.id,
      zoomMeetingId: meeting.zoom_meeting_id,
      topic: meeting.topic,
      details: meeting.details,
      learnerName: meeting.learner_name,
      joinUrl: meeting.join_url,
      roomUrl: lessonRoomUrl(meeting.id),
      startUrl: meeting.start_url,
      password: meeting.meeting_password,
      startAt: meeting.start_at,
      durationMinutes: meeting.duration_minutes,
      createdAt: meeting.created_at,
      startedAt: meeting.started_at,
      endedAt: meeting.ended_at,
      notified: Boolean(meeting.start_notified_at),
    }));

    return sendApiJson(res, 200, { zoomMeetings });
  } catch (error) {
    return sendApiFailure(res, error, 'dashboard/child');
  }
}
