import {
  GuardianConsentError,
  readJsonBody,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { buildLearnerAnalytics } from './dashboardData.js';
import { createZoomMeeting } from './zoom.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    try {
      const { admin, profile } = await requireAuthenticatedProfile(req, ['educator', 'tutor'], { requireAal2: false });
    const now = new Date().toISOString();
    const { error: expiryError } = await admin
      .from('educator_connection_requests')
      .update({ status: 'expired', decided_at: now })
      .eq('educator_id', profile.id)
      .eq('status', 'pending')
      .lte('expires_at', now);
    if (expiryError) throw new GuardianConsentError(503, 'Your learner connection status could not be updated.');

    const { data: connections, error: connectionError } = await admin
      .from('educator_connection_requests')
      .select('id,child_id,guardian_request_id,status,created_at')
      .eq('educator_id', profile.id)
      .in('status', ['pending', 'approved', 'declined', 'withdrawn', 'expired'])
      .order('created_at', { ascending: false })
      .limit(200);
    if (connectionError) throw new GuardianConsentError(503, 'Your learner connections could not be loaded.');

    const requestIds = [...new Set((connections || []).map((item) => item.guardian_request_id))];
    let guardianRequests = [];
    if (requestIds.length) {
      const { data, error } = await admin
        .from('guardian_access_requests')
        .select('id,learner_alias,status,claimed_by')
        .in('id', requestIds);
      if (error) throw new GuardianConsentError(503, 'Connection consent details could not be loaded.');
      guardianRequests = data || [];
    }
    const guardianById = new Map(guardianRequests.map((request) => [request.id, request]));
    const validConnections = (connections || []).filter((connection) => {
      const guardian = guardianById.get(connection.guardian_request_id);
      return guardian?.status === 'used' && guardian.claimed_by === connection.child_id;
    });
    const approved = validConnections.filter((item) => item.status === 'approved');
    const childIds = [...new Set(approved.map((item) => item.child_id))];
    let learnerProfiles = [];
    let progress = [];
    let codeSubmissions = [];
    let voiceSubmissions = [];
    if (childIds.length) {
      const { data: profiles, error: profilesError } = await admin.from('profiles')
        .select('id,name,role,points,streak,created_at,parent_consent_request_id')
        .in('id', childIds)
        .eq('role', 'child');
      if (profilesError) throw new GuardianConsentError(503, 'Learner accounts could not be checked.');
      const validProfiles = (profiles || []).filter((learner) =>
        approved.some((connection) => connection.child_id === learner.id
          && connection.guardian_request_id === learner.parent_consent_request_id));
      const authorizedChildIds = validProfiles.map((learner) => learner.id);
      if (authorizedChildIds.length) {
        const [
          { data: progressRows, error: progressError },
          { data: codeRows, error: codeError },
          { data: voiceRows, error: voiceError },
        ] = await Promise.all([
          admin.from('progress')
            .select('user_id,lesson_type,lesson_id,completed_at')
            .in('user_id', authorizedChildIds)
            .order('completed_at', { ascending: false })
            .limit(2_000),
          admin.from('code_submissions')
            .select('user_id,created_at')
            .in('user_id', authorizedChildIds)
            .limit(2_000),
          admin.from('voice_submissions')
            .select('user_id,audio_score,created_at')
            .in('user_id', authorizedChildIds)
            .limit(2_000),
        ]);
        if (progressError || codeError || voiceError) {
          throw new GuardianConsentError(503, 'Learner analytics could not be loaded.');
        }
        progress = progressRows || [];
        codeSubmissions = codeRows || [];
        voiceSubmissions = voiceRows || [];
      }
      learnerProfiles = validProfiles;
    }

    const { data: teachingRequestRows, error: teachingRequestError } = await admin
      .from('tutor_teaching_requests')
      .select('id,connection_request_id,decision,zoom_meeting_id,join_url,start_url,meeting_password,decided_at,created_at')
      .eq('educator_id', profile.id)
      .order('decided_at', { ascending: false })
      .limit(200);
    if (teachingRequestError) throw new GuardianConsentError(503, 'Teaching requests could not be loaded.');
    const teachingRequests = teachingRequestRows || [];
    const teachingByConnection = new Map(teachingRequests.map((item) => [item.connection_request_id, item]));

    const learnerNames = new Map(guardianRequests.map((request) => [request.claimed_by, request.learner_alias]));
    const analytics = buildLearnerAnalytics({
      learners: learnerProfiles,
      progress,
      codeSubmissions,
      voiceSubmissions,
    }).map((learner) => ({ ...learner, name: learnerNames.get(learner.id) || 'Learner' }));
    const learnerById = new Map(analytics.map((learner) => [learner.id, learner]));

    return sendApiJson(res, 200, {
      educator: { name: profile.name || 'Educator' },
      learners: analytics,
      requests: validConnections.map((connection) => {
        const teaching = teachingByConnection.get(connection.id);
        return {
          id: connection.id,
          learner: learnerNames.get(connection.child_id) || 'Learner',
          status: connection.status,
          requestedAt: connection.created_at,
          teachingDecision: teaching?.decision || null,
          teachingRequestId: teaching?.id || null,
          ...(teaching?.join_url ? {
            zoomMeeting: {
              id: teaching.zoom_meeting_id,
              join_url: teaching.join_url,
              start_url: teaching.start_url,
              password: teaching.meeting_password,
            },
          } : {}),
          ...(connection.status === 'approved' ? {
            completedLessons: learnerById.get(connection.child_id)?.completedLessons || 0,
            codingSessions: learnerById.get(connection.child_id)?.codingSessions || 0,
            voicePractices: learnerById.get(connection.child_id)?.voicePractices || 0,
            averageVoiceScore: learnerById.get(connection.child_id)?.averageVoiceScore ?? null,
          } : {}),
        };
      }),
      teachingRequests: teachingRequests.map((item) => ({
        id: item.id,
        connectionRequestId: item.connection_request_id,
        decision: item.decision,
        decidedAt: item.decided_at,
        ...(item.join_url ? {
          zoomMeeting: {
            id: item.zoom_meeting_id,
            join_url: item.join_url,
            start_url: item.start_url,
            password: item.meeting_password,
          },
        } : {}),
      })),
    });
  } catch (error) {
    return sendApiFailure(res, error, 'dashboard/educator');
  }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const { admin, profile } = await requireAuthenticatedProfile(req, ['educator', 'tutor']);
    const body = readJsonBody(req);
    const action = typeof body.action === 'string' ? body.action.trim() : '';
    const decideActions = new Set([
      'decide-teaching-request', 'decide-teaching', 'teaching-decision',
      'accept-teaching-request', 'reject-teaching-request',
      'accept-request', 'reject-request', 'decide-connection',
      'decide-educator-connection', 'decide-request',
    ]);
    const zoomActions = new Set([
      'create-zoom-meeting', 'create-zoom', 'start-zoom-meeting',
      'schedule-zoom-meeting', 'zoom-meeting', 'create-meeting',
    ]);

    const normalizeDecision = (value) => {
      if (value === true) return 'approved';
      if (value === false) return 'declined';
      const text = String(value || '').trim().toLowerCase();
      if (['accept', 'accepted', 'approve', 'approved', 'yes', 'true'].includes(text)) return 'approved';
      if (['reject', 'rejected', 'decline', 'declined', 'no', 'false'].includes(text)) return 'declined';
      return '';
    };

    if (decideActions.has(action) || action.startsWith('accept-') || action.startsWith('reject-')) {
      let decision = normalizeDecision(body.decision);
      if (!decision) {
        if (action.startsWith('accept-')) decision = 'approved';
        else if (action.startsWith('reject-')) decision = 'declined';
      }
      if (!decision) throw new GuardianConsentError(400, 'Choose whether to accept or reject this teaching request.');
      const requestId = typeof (body.requestId || body.teachingRequestId || body.connectionRequestId || body.id) === 'string'
        ? String(body.requestId || body.teachingRequestId || body.connectionRequestId || body.id).trim() : '';
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
        throw new GuardianConsentError(400, 'Choose a valid teaching request.');
      }
      const { data: connection, error: connectionError } = await admin
        .from('educator_connection_requests')
        .select('id,child_id,educator_id,status')
        .eq('id', requestId)
        .eq('educator_id', profile.id)
        .maybeSingle();
      if (connectionError) throw new GuardianConsentError(503, 'The teaching request could not be checked.');
      if (!connection) throw new GuardianConsentError(404, 'That teaching request was not found.');
      // Tutor decisions do not change the guardian-approved connection status.
      // Family consent remains the only path that grants learner data access.

      const { data: existingTeaching, error: existingError } = await admin
        .from('tutor_teaching_requests')
        .select('id')
        .eq('connection_request_id', requestId)
        .maybeSingle();
      if (existingError) throw new GuardianConsentError(503, 'The teaching request could not be checked.');
      if (existingTeaching) throw new GuardianConsentError(409, 'This teaching request has already been decided.');

      let zoomMeeting = null;
      if (decision === 'approved') {
        try {
          const startAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
          zoomMeeting = await createZoomMeeting({ startAt, durationMinutes: 30, topic: 'Idilewa Teaching Session' });
        } catch (zoomError) {
          console.error('[dashboard/educator] Zoom meeting creation failed after teaching request acceptance.');
        }
      }

      const { data: teachingRecord, error: insertError } = await admin
        .from('tutor_teaching_requests')
        .insert({
          educator_id: profile.id,
          connection_request_id: requestId,
          child_id: connection.child_id,
          decision: decision === 'approved' ? 'accepted' : 'rejected',
          zoom_meeting_id: zoomMeeting?.id || null,
          join_url: zoomMeeting?.join_url || null,
          start_url: zoomMeeting?.start_url || null,
          meeting_password: zoomMeeting?.password || null,
          decided_at: new Date().toISOString(),
        })
        .select('id')
        .single();
      if (insertError) throw new GuardianConsentError(503, 'The teaching decision could not be saved.');

      return sendApiJson(res, 200, {
        message: decision === 'approved'
          ? 'Teaching request accepted.'
          : 'Teaching request rejected.',
        request: { id: connection.id, status: connection.status },
        teachingRequestId: teachingRecord?.id || null,
        ...(zoomMeeting ? { zoomMeeting } : {}),
      });
    }

    if (zoomActions.has(action) || action.includes('zoom')) {
      const startAtRaw = body.startAt || body.startTime || body.start || body.scheduledAt;
      const startAt = startAtRaw ? new Date(startAtRaw) : new Date(Date.now() + 5 * 60 * 1000);
      if (!Number.isFinite(startAt.getTime())) throw new GuardianConsentError(400, 'Choose a valid meeting start time.');
      const durationMinutes = Number(body.durationMinutes || body.duration || 30);
      const topic = typeof body.topic === 'string' && body.topic.trim()
        ? body.topic.trim().slice(0, 120) : 'Idilewa Teaching Session';
      const details = typeof body.details === 'string' ? body.details.trim().slice(0, 800) : '';
      if (!details) throw new GuardianConsentError(400, 'Describe what you will teach in this session.');
      if (!Number.isInteger(durationMinutes) || ![15, 30, 45, 60].includes(durationMinutes)) {
        throw new GuardianConsentError(400, 'Choose a lesson length of 15, 30, 45 or 60 minutes.');
      }
      if (startAt.getTime() < Date.now() - 60_000) {
        throw new GuardianConsentError(400, 'Choose a start time in the future.');
      }
      const learner = typeof body.learner === 'string' ? body.learner.trim().slice(0, 60) : '';
      const zoomMeeting = await createZoomMeeting({
        startAt: startAt.toISOString(),
        durationMinutes,
        topic: learner ? `${topic} · ${learner}` : topic,
        agenda: details,
      });
      return sendApiJson(res, 200, { zoomMeeting });
    }

    throw new GuardianConsentError(400, 'Choose a supported educator action.');
  } catch (error) {
    return sendApiFailure(res, error, 'dashboard/educator');
  }
}
