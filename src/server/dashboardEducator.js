import {
  GuardianConsentError,
  readJsonBody,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { buildLearnerAnalytics } from './dashboardData.js';
import { avatarUrlFor, signProfileAvatars } from './profileDirectory.js';
import { listRegisteredFamilies } from './familyDirectory.js';
import { createZoomMeeting } from './zoom.js';
import { markAdminNotified, sendAdminLessonInvite } from './zoomAdminNotices.js';
import { recordActivityEvent, recordRecentSignIn } from './activityEvents.js';
import { sendBrevoEmail } from './brevoEmail.js';
import { lessonRoomUrl } from './lessonRoom.js';
import {
  escapeEmailHtml,
  getProductionOrigin,
  hashGuardianValue,
  normalizeEmail,
  sendGuardianEmail,
} from './guardianConsent.js';
import { randomBytes } from 'node:crypto';
import { isMissingTable } from './lessonBooking.js';
import { mapFeedback, normalizeFeedback } from './lessonFeedback.js';
import {
  audienceRecipients,
  listChildDirectory,
  resolveLessonAudience,
  splitEmails,
} from './lessonAudience.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BOOKING_DURATIONS = new Set([30, 45, 60, 90]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// A tutor clears their own dashboard a batch at a time, so the batch stays small
// enough to check and delete in one round trip.
const MAX_LESSON_BATCH = 200;

/**
 * Stage 10. A classroom invitation for a child is not authorised until a
 * guardian approves it, so the invitation writes an authorisation row that
 * points at the meeting and emails the guardian a signed link.
 */
async function requestGuardianMeetingAuthorisations(admin, invitations) {
  const pending = (Array.isArray(invitations) ? invitations : [])
    .map((invitation) => ({
      ...invitation,
      guardianEmail: normalizeEmail(invitation.parentEmail || ''),
    }))
    .filter((invitation) => invitation.meetingId && invitation.learnerId && invitation.guardianEmail);
  if (!pending.length) return [];

  try {
    // One profile lookup for every learner in the audience.
    const learnerIds = [...new Set(pending.map((invitation) => invitation.learnerId))];
    const { data: learners, error } = await admin
      .from('profiles')
      .select('id,role,name')
      .in('id', learnerIds);
    if (error) throw error;
    const learnerById = new Map(
      (learners || [])
        .filter((learner) => learner.role === 'child')
        .map((learner) => [learner.id, learner]),
    );

    const prepared = [];
    for (const invitation of pending) {
      const learner = learnerById.get(invitation.learnerId);
      if (!learner) continue;
      const token = randomBytes(32).toString('hex');
      prepared.push({
        invitation,
        learner,
        token,
        row: {
          learner_id: invitation.learnerId,
          educator_id: invitation.educatorId,
          connection_request_id: null,
          subject: invitation.topic.slice(0, 60),
          objective: invitation.details ? invitation.details.slice(0, 140) : null,
          starts_at: invitation.startsAt,
          // The meeting keeps its own length; the authorisation row only needs a
          // value the booking duration check accepts.
          duration_minutes: BOOKING_DURATIONS.has(invitation.durationMinutes) ? invitation.durationMinutes : 30,
          status: 'pending_guardian',
          guardian_email: invitation.guardianEmail,
          guardian_token_hash: hashGuardianValue(token),
          meeting_id: invitation.meetingId,
        },
      });
    }
    if (!prepared.length) return [];

    // One insert for the whole audience, not one per child.
    const { data: created, error: insertError } = await admin
      .from('lesson_bookings')
      .insert(prepared.map((entry) => entry.row))
      .select('id,learner_id');
    if (insertError) throw insertError;

    const bookingsByLearner = new Map();
    for (const booking of created || []) {
      const list = bookingsByLearner.get(booking.learner_id) || [];
      list.push(booking.id);
      bookingsByLearner.set(booking.learner_id, list);
    }

    const notified = [];
    await Promise.all(prepared.map(async ({ invitation, learner, token }) => {
      const bookingId = bookingsByLearner.get(invitation.learnerId)?.shift();
      if (!bookingId) return;
      try {
        const approvalUrl = `${getProductionOrigin()}/guardian-connection.html?token=${token}`;
        await sendGuardianEmail({
          to: invitation.guardianEmail,
          subject: `${invitation.tutorName || 'A tutor'} invited ${learner.name || 'your learner'} to a live classroom`,
          text: `${invitation.tutorName || 'A tutor'} sent a classroom invitation for ${invitation.topic} on ${invitation.startsAt}.${invitation.details ? ` They will cover: ${invitation.details}` : ''} Approve or decline here: ${approvalUrl} This link expires in 14 days.`,
          html: `<!doctype html><html lang="en"><meta charset="utf-8"><title>Idilewa classroom invitation</title><body style="margin:0;background:#f3f6f1;color:#20372b;font:16px/1.6 'Nunito',sans-serif"><main style="max-width:600px;margin:32px auto;background:#fff;padding:32px;border:1px solid #e4ebe2;border-radius:18px"><p style="color:#28734d;font-weight:bold;letter-spacing:1px">IDÍLẸ́WÀ · CLASSROOM INVITATION</p><h1 style="color:#173f32;font-size:24px">A classroom invitation needs your decision</h1><p><strong>${escapeEmailHtml(invitation.tutorName || 'A tutor')}</strong> invited <strong>${escapeEmailHtml(learner.name || 'your learner')}</strong> to <strong>${escapeEmailHtml(invitation.topic)}</strong> on ${escapeEmailHtml(invitation.startsAt)}.</p>${invitation.details ? `<p style="background:#f4f8f4;border-radius:12px;padding:12px 14px">“${escapeEmailHtml(invitation.details)}”</p>` : ''}<p>The join button stays locked until you approve this invitation.</p><p><a href="${escapeEmailHtml(approvalUrl)}" style="display:inline-block;background:#087744;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:bold">Review the invitation</a></p><p style="font-size:13px;color:#718076">This link expires in 14 days. If you did not expect it, you can ignore this email.</p><p style="font-size:13px;color:#718076">With care,<br><strong>The Idilewa team</strong></p></main></body></html>`,
        });
        notified.push(bookingId);
      } catch (emailError) {
        console.error('[dashboard/educator] Guardian classroom invitation email could not be sent.', emailError);
      }
    }));

    if (notified.length) {
      await admin
        .from('lesson_bookings')
        .update({ guardian_notified_at: new Date().toISOString() })
        .in('id', notified);
    }
    return (created || []).map((booking) => booking.id);
  } catch (error) {
    console.error('[dashboard/educator] Guardian classroom authorisations could not be requested.', error);
    return [];
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    try {
      const { admin, user, profile } = await requireAuthenticatedProfile(req, ['educator', 'tutor'], { requireAal2: false });
      await recordRecentSignIn(admin, user, profile, req);
      await recordActivityEvent(admin, {
        actorId: profile.id,
        actorRole: profile.role,
        eventType: 'tutor.dashboard_view',
        entityType: 'dashboard',
        entityId: profile.id,
        route: '/api/dashboard/educator',
        source: 'server',
        metadata: { category: profile.role },
      }, req);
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
      .select('id,child_id,guardian_request_id,status,initiated_by,learner_message,created_at')
      .eq('educator_id', profile.id)
      .in('status', ['pending_guardian', 'pending', 'approved', 'declined', 'withdrawn', 'expired'])
      .order('created_at', { ascending: false })
      .limit(200);
    if (connectionError) throw new GuardianConsentError(503, 'Your learner connections could not be loaded.');

    const requestIds = [...new Set((connections || []).map((item) => item.guardian_request_id))];
    let guardianRequests = [];
    if (requestIds.length) {
      const { data, error } = await admin
        .from('guardian_access_requests')
        .select('id,learner_alias,status,claimed_by,parent_email')
        .in('id', requestIds);
      if (error) throw new GuardianConsentError(503, 'Connection consent details could not be loaded.');
      guardianRequests = data || [];
    }
    const guardianById = new Map(guardianRequests.map((request) => [request.id, request]));
    // A request the learner sent from their own dashboard has no guardian
    // access row. It reaches the tutor straight away, name-only while pending.
    const allConnections = connections || [];
    const learnerInitiatedIds = [...new Set(allConnections
      .filter((connection) => connection.initiated_by === 'learner')
      .map((connection) => connection.child_id)
      .filter(Boolean))];
    let learnerInitiatedProfiles = [];
    if (learnerInitiatedIds.length) {
      const { data, error } = await admin
        .from('profiles')
        .select('id,name,role')
        .in('id', learnerInitiatedIds);
      if (error) throw new GuardianConsentError(503, 'Learner accounts could not be checked.');
      learnerInitiatedProfiles = Array.isArray(data) ? data : [];
    }
    const validConnections = allConnections.filter((connection) => {
      if (connection.initiated_by === 'learner') return true;
      const guardian = guardianById.get(connection.guardian_request_id);
      return guardian?.status === 'used' && guardian.claimed_by === connection.child_id;
    });
    const approved = validConnections.filter((item) => item.status === 'approved');
    const childIds = [...new Set(approved.map((item) => item.child_id))];
    let learnerProfiles = [];
    let parentProfileByEmail = new Map();
    let approvedGuardianByChild = new Map();
    let progress = [];
    let codeSubmissions = [];
    let voiceSubmissions = [];
    if (childIds.length) {
      const { data: profiles, error: profilesError } = await admin.from('profiles')
        .select('id,name,role,bio,points,streak,created_at,parent_consent_request_id,profile_avatar_path,avatar_url')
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
      const guardianByChild = new Map();
      for (const connection of approved) {
        const guardian = guardianById.get(connection.guardian_request_id);
        const parentEmail = String(guardian?.parent_email || '').trim().toLowerCase();
        if (parentEmail) guardianByChild.set(connection.child_id, { ...guardian, parent_email: parentEmail });
      }
      const parentEmails = [...new Set([...guardianByChild.values()].map((guardian) => guardian.parent_email))];
      if (parentEmails.length) {
        const { data: parents, error: parentsError } = await admin.from('profiles')
          .select('id,name,email,role,bio,profile_avatar_path,avatar_url')
          .in('email', parentEmails)
          .eq('role', 'parent');
        if (parentsError) throw new GuardianConsentError(503, 'Parent profiles could not be loaded.');
        parentProfileByEmail = new Map((parents || []).map((parent) => [String(parent.email || '').trim().toLowerCase(), parent]));
      }
      approvedGuardianByChild = guardianByChild;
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
    for (const learner of learnerInitiatedProfiles) {
      if (learner?.id && !learnerNames.get(learner.id)) {
        learnerNames.set(learner.id, learner.name || 'Learner');
      }
    }
    const learnerBioById = new Map(learnerProfiles.map((learner) => [
      learner.id,
      typeof learner.bio === 'string' ? learner.bio.trim().slice(0, 500) : '',
    ]));
    const signedAvatars = await signProfileAvatars(admin, [
      ...learnerProfiles,
      ...parentProfileByEmail.values(),
    ]);
    const analytics = buildLearnerAnalytics({
      learners: learnerProfiles,
      progress,
      codeSubmissions,
      voiceSubmissions,
    }).map((learner) => {
      const guardian = approvedGuardianByChild.get(learner.id);
      const parent = parentProfileByEmail.get(String(guardian?.parent_email || '').trim().toLowerCase());
      const source = learnerProfiles.find((row) => row.id === learner.id);
      return {
        ...learner,
        name: learnerNames.get(learner.id) || 'Learner',
        bio: learnerBioById.get(learner.id) || '',
        avatarUrl: avatarUrlFor(source, signedAvatars),
        parentName: parent?.name || '',
        parentBio: parent?.bio || '',
        parentAvatarUrl: avatarUrlFor(parent, signedAvatars),
      };
    });
    const learnerById = new Map(analytics.map((learner) => [learner.id, learner]));

    let meetings = [];
    let feedback = [];
    let feedbackAvailable = true;
    {
      const { data: meetingRows } = await admin
        .from('educator_zoom_meetings')
        .select('id,topic,start_at,duration_minutes,learner_name,started_at,ended_at')
        .eq('educator_id', profile.id)
        .order('start_at', { ascending: false })
        .limit(50);
      // A meeting clears off the dashboard 45 minutes after it starts, whether
      // or not anyone joined, so old lessons do not linger in the tutor view.
      const meetingCutoff = Date.now() - 45 * 60 * 1000;
      meetings = (meetingRows || [])
        .filter((meeting) => {
          const start = Date.parse(meeting?.start_at);
          return !Number.isFinite(start) || start > meetingCutoff;
        })
        .map((meeting) => ({
        id: meeting.id,
        topic: meeting.topic,
        startsAt: meeting.start_at,
        durationMinutes: meeting.duration_minutes,
        learnerName: meeting.learner_name || '',
        startedAt: meeting.started_at || null,
        endedAt: meeting.ended_at || null,
        canGiveFeedback: new Date(meeting.start_at).getTime() <= Date.now(),
      }));
      const { data: feedbackRows, error: feedbackError } = await admin
        .from('lesson_feedback')
        .select('id,meeting_id,learner_id,attendance,summary,next_steps,homework_title,homework_body,homework_due,created_at')
        .eq('educator_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (feedbackError) {
        if (!isMissingTable(feedbackError)) throw new GuardianConsentError(503, 'Lesson feedback could not be loaded.');
        feedbackAvailable = false;
      } else {
        feedback = (feedbackRows || []).map(mapFeedback);
      }
    }

    let messages = [];
    let messagesAvailable = true;
    {
      const { data, error } = await admin
        .from('tutor_messages')
        .select('id,learner_id,topic,body,status,created_at')
        .eq('educator_id', profile.id)
        .eq('status', 'sent')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) {
        if (!isMissingTable(error)) throw new GuardianConsentError(503, 'Your messages could not be loaded.');
        messagesAvailable = false;
      } else {
        messages = (data || []).map((row) => ({
          id: row.id,
          learnerId: row.learner_id,
          learner: learnerNames.get(row.learner_id) || learnerById.get(row.learner_id)?.name || 'Learner',
          topic: row.topic,
          body: row.body,
          createdAt: row.created_at,
        }));
      }
    }

    const families = await listRegisteredFamilies(admin);
    // Every child profile on Idilewa, so the tutor can choose who a meeting
    // link goes to. Emails are masked; the addresses stay on the server.
    const children = await listChildDirectory(admin, profile.id);

    return sendApiJson(res, 200, {
      educator: {
        name: profile.name || 'Educator',
        bio: profile.bio || '',
        teachingFocus: profile.teaching_focus || '',
        avatarUrl: avatarUrlFor(profile, await signProfileAvatars(admin, [profile])),
      },
      messages,
      messagesAvailable,
      meetings,
      feedback,
      feedbackAvailable,
      learners: analytics,
      families,
      children,
      notifications: validConnections
        .filter((connection) => connection.status === 'pending' || connection.status === 'pending_guardian')
        .map((connection) => ({
          id: connection.id,
          type: connection.initiated_by === 'learner' ? 'tutor_request' : 'connection_request',
          childId: connection.child_id,
          learner: learnerNames.get(connection.child_id) || 'Learner',
          message: connection.learner_message || '',
          guardianApprovalPending: connection.status === 'pending_guardian',
          createdAt: connection.created_at,
        })),
      requests: validConnections.map((connection) => {
        const teaching = teachingByConnection.get(connection.id);
        return {
          id: connection.id,
          childId: connection.child_id,
          learner: learnerNames.get(connection.child_id) || 'Learner',
          status: connection.status,
          initiatedBy: connection.initiated_by || (connection.guardian_request_id ? 'guardian' : ''),
          learnerMessage: connection.learner_message || '',
          guardianApprovalPending: connection.status === 'pending_guardian',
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
            learnerBio: learnerById.get(connection.child_id)?.bio || '',
            learnerAvatarUrl: learnerById.get(connection.child_id)?.avatarUrl || null,
            parentName: learnerById.get(connection.child_id)?.parentName || '',
            parentBio: learnerById.get(connection.child_id)?.parentBio || '',
            parentAvatarUrl: learnerById.get(connection.child_id)?.parentAvatarUrl || null,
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
    const lessonDeleteActions = new Set(['delete-lessons', 'delete-zoom-meetings', 'clear-zoom-meetings']);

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

      if (zoomMeeting && teachingRecord?.id) {
        await recordActivityEvent(admin, {
          actorId: profile.id,
          actorRole: profile.role,
          eventType: 'tutoring.lesson_created',
          entityType: 'tutor_teaching_request',
          entityId: teachingRecord.id,
          route: '/api/dashboard/educator',
          source: 'server',
          metadata: { durationMinutes: 30, connectionRequested: true },
          dedupeKey: `teaching-request-created:${teachingRecord.id}`,
        }, req);
      }

      return sendApiJson(res, 200, {
        message: decision === 'approved'
          ? 'Teaching request accepted.'
          : 'Teaching request rejected.',
        request: { id: connection.id, status: connection.status },
        teachingRequestId: teachingRecord?.id || null,
        ...(zoomMeeting ? { zoomMeeting } : {}),
      });
    }

    function buildLessonEmail(meeting, recipient, options = {}) {
      const roomUrl = typeof options.roomUrl === 'string' ? options.roomUrl : '';
      const when = new Date(meeting.startAt).toLocaleString('en-GB', {
        weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
      });
      const greeting = recipient.role === 'guardian'
        ? `Hello,`
        : `Hello ${escapeHtml(recipient.name || 'there')},`;
      const who = recipient.role === 'guardian'
        ? `<strong>${escapeHtml(recipient.name || 'Your child')}</strong> has a live lesson booked on Idilewa.`
        : 'Your tutor booked a live lesson for you on Idilewa.';
      const shared = Number(meeting.joinerCount) > 1
        ? `<p><strong>${Number(meeting.joinerCount)} learners</strong> join this one lesson. Everyone meets in the same room.</p>`
        : '';
      const subject = `Your Idilewa lesson: ${meeting.topic}`;
      // The room is the only door. A family sent to a meeting link on another
      // site waits in a lobby that nobody is hosting.
      const joinLine = roomUrl
        ? `<p><strong>Join here:</strong> <a href="${escapeHtml(roomUrl)}">${escapeHtml(roomUrl)}</a></p>`
        : '<p><strong>Join here:</strong> your tutor will send the room link before the lesson.</p>';
      const html = `
        <p>${greeting}</p>
        <p>${who}</p>
        <p><strong>Lesson:</strong> ${escapeHtml(meeting.topic)}</p>
        ${meeting.details ? `<p><strong>What will be taught:</strong> ${escapeHtml(meeting.details)}</p>` : ''}
        <p><strong>When:</strong> ${escapeHtml(when)} (${meeting.durationMinutes} minutes)</p>
        ${shared}
        ${joinLine}
        <p>Open that link at the start time. The lesson happens inside Idilewa: your camera and microphone work in the room, and your tutor is already there waiting for you.</p>
        ${recipient.role === 'guardian'
          ? '<p>You can review this invitation in your family dashboard. The link is also emailed to your child’s own address.</p>'
          : '<p>Your parent or guardian got the same link, so they know about the lesson.</p>'}
        <p style="font-size:13px;color:#718076">With care,<br><strong>The Idilewa team</strong></p>
      `;
      const text = [
        recipient.role === 'guardian' ? 'Hello,' : `Hello ${recipient.name || 'there'},`,
        recipient.role === 'guardian'
          ? `${recipient.name || 'Your child'} has a live lesson booked on Idilewa.`
          : 'Your tutor booked a live lesson for you on Idilewa.',
        `Lesson: ${meeting.topic}`,
        meeting.details ? `What will be taught: ${meeting.details}` : '',
        `When: ${when} (${meeting.durationMinutes} minutes)`,
        Number(meeting.joinerCount) > 1 ? `${Number(meeting.joinerCount)} learners join this one lesson. Everyone meets in the same room.` : '',
        roomUrl ? `Join here: ${roomUrl}` : 'Join here: your tutor will send the room link before the lesson.',
        'Open that link at the start time. The lesson happens inside Idilewa: your camera and microphone work in the room, and your tutor is already there waiting for you.',
      ].filter(Boolean).join('\n');
      return { subject, html, text };
    }

    // Each address gets its own private copy, so no family ever sees another
    // family's inbox in the recipient list.
    async function sendZoomLessonEmails(meeting, recipients, options = {}) {
      const list = Array.isArray(recipients) ? recipients : [];
      if (!list.length) return { sent: false, recipients: [], failed: [] };
      const sentTo = [];
      const failed = [];
      for (const recipient of list) {
        const { subject, html, text } = buildLessonEmail(meeting, recipient, options);
        try {
          await sendBrevoEmail({ to: recipient.email, subject, html, text });
          sentTo.push(recipient.email);
        } catch (error) {
          console.error('[dashboard/educator] Zoom lesson email could not be sent.', error);
          failed.push(recipient.email);
        }
      }
      return { sent: sentTo.length > 0, recipients: sentTo, failed };
    }

    // The tutor also gets a copy, so the meeting is confirmed in their inbox.
    async function sendZoomTutorEmail(meeting, tutorEmail, options = {}) {
      const email = typeof tutorEmail === 'string' ? tutorEmail.trim() : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { sent: false };
      const roomUrl = typeof options.roomUrl === 'string' ? options.roomUrl : '';
      const startUrl = typeof options.startUrl === 'string' && options.startUrl ? options.startUrl : meeting.joinUrl;
      const sentTo = Array.isArray(options.sentTo) ? options.sentTo : [];
      const when = new Date(meeting.startAt).toLocaleString('en-GB', {
        weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
      });
      const subject = `Your Idilewa lesson room is ready: ${meeting.topic}`;
      const html = `
        <p>Hello,</p>
        <p>Your lesson is created. Each invited child got the room link in their own inbox, and their guardian got a copy.</p>
        <p><strong>Lesson:</strong> ${escapeHtml(meeting.topic)}</p>
        <p><strong>When:</strong> ${escapeHtml(when)} (${meeting.durationMinutes} minutes)</p>
        ${meeting.details ? `<p><strong>What you will teach:</strong> ${escapeHtml(meeting.details)}</p>` : ''}
        ${sentTo.length ? `<p><strong>Sent to:</strong> ${escapeHtml(sentTo.join(', '))}</p>` : '<p>Choose an approved learner to send the link to the family.</p>'}
        <p><strong>Status:</strong> Waiting for others to join.</p>
        ${roomUrl ? `<p><strong>Open the lesson room:</strong> <a href="${escapeHtml(roomUrl)}">${escapeHtml(roomUrl)}</a></p>` : ''}
        <p>This is where the lesson happens: your camera and microphone work in the room, and the children you invited join the same one. Start it from your tutor dashboard when the family is ready.</p>
        ${startUrl && startUrl !== roomUrl ? `<p style="font-size:13px;color:#718076"><strong>Zoom backup, only if the room will not open:</strong> <a href="${escapeHtml(startUrl)}">${escapeHtml(startUrl)}</a></p>` : ''}
      `;
      const text = `Your Idilewa lesson room is ready: ${meeting.topic}\nWhen: ${when} (${meeting.durationMinutes} minutes)\n${meeting.details ? `What you will teach: ${meeting.details}\n` : ''}${sentTo.length ? `Sent to: ${sentTo.join(', ')}\n` : ''}Status: Waiting for others to join.\n${roomUrl ? `Open the lesson room: ${roomUrl}\n` : ''}This is where the lesson happens: your camera and microphone work in the room, and the children you invited join the same one. Start it from your tutor dashboard when the family is ready.\n${startUrl && startUrl !== roomUrl ? `Zoom backup, only if the room will not open: ${startUrl}\n` : ''}`;
      try {
        await sendBrevoEmail({ to: email, subject, html, text });
        return { sent: true };
      } catch (error) {
        console.error('[dashboard/educator] Tutor Zoom lesson email could not be sent.', error);
        return { sent: false };
      }
    }

    if (action === 'submit-feedback') {
      const meetingId = typeof body.meetingId === 'string' ? body.meetingId.trim() : '';
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(meetingId)) {
        throw new GuardianConsentError(400, 'Choose the lesson this feedback belongs to.');
      }
      const normalized = normalizeFeedback(body.feedback || body);
      if (!normalized.ok) {
        return sendApiJson(res, 422, { error: 'That feedback needs a few changes.', fields: normalized.errors });
      }
      const { data: meeting, error: meetingError } = await admin
        .from('educator_zoom_meetings')
        .select('id,child_id,start_at')
        .eq('id', meetingId)
        .eq('educator_id', profile.id)
        .maybeSingle();
      if (meetingError) throw new GuardianConsentError(503, 'That lesson could not be checked.');
      if (!meeting) throw new GuardianConsentError(404, 'That lesson is not one of yours.');
      if (new Date(meeting.start_at).getTime() > Date.now()) {
        throw new GuardianConsentError(409, 'Feedback opens once the lesson has started.');
      }
      const { data: saved, error: saveError } = await admin
        .from('lesson_feedback')
        .upsert({
          meeting_id: meetingId,
          learner_id: meeting.child_id,
          educator_id: profile.id,
          attendance: normalized.value.attendance,
          summary: normalized.value.summary,
          next_steps: normalized.value.nextSteps || null,
          homework_title: normalized.value.homeworkTitle || null,
          homework_body: normalized.value.homeworkBody || null,
          homework_due: normalized.value.homeworkDue,
        }, { onConflict: 'meeting_id' })
        .select('id,meeting_id,attendance,summary,next_steps,homework_title,homework_body,homework_due,created_at')
        .maybeSingle();
      if (saveError) {
        if (isMissingTable(saveError)) throw new GuardianConsentError(503, 'Lesson feedback is not switched on yet.');
        throw new GuardianConsentError(503, 'That feedback could not be saved.');
      }
      return sendApiJson(res, 200, {
        feedback: mapFeedback(saved),
        message: normalized.value.homeworkBody
          ? 'Feedback saved. Your learner can see the homework on their dashboard.'
          : 'Feedback saved.',
      });
    }

    // Clearing lessons and resending an invitation carry 'zoom' in their name but
    // are handled further down, so they never create a meeting.
    if (!lessonDeleteActions.has(action) && action !== 'send-zoom-meeting-email'
      && (zoomActions.has(action) || action.includes('zoom'))) {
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
      const requestedIds = [
        ...(Array.isArray(body.childIds) ? body.childIds : []),
        ...(typeof body.childId === 'string' && body.childId.trim() ? [body.childId] : []),
      ].filter((value) => typeof value === 'string');
      const { audience, withoutEmail, unknown } = await resolveLessonAudience(admin, requestedIds, { educatorId: profile.id });
      if (requestedIds.length && !audience.length && !learner) {
        throw new GuardianConsentError(400, 'Choose the child this lesson is for.');
      }
      if (unknown.length && !audience.length && !learner) {
        throw new GuardianConsentError(404, 'That child profile was not found. Refresh the page and choose again.');
      }
      const learnerNames = audience.map((entry) => entry.name).join(', ');
      const learnerName = learnerNames || learner;
      const joinerCount = audience.length || (learner ? 1 : 0);
      const lessonTitle = (learnerName ? `${topic} · ${learnerName}` : topic).slice(0, 200);
      const zoomMeeting = await createZoomMeeting({
        startAt: startAt.toISOString(),
        durationMinutes,
        topic: lessonTitle,
        agenda: details,
      });
      let persistedId = null;
      try {
        const { data: saved, error: saveError } = await admin
          .from('educator_zoom_meetings')
          .insert({
            educator_id: profile.id,
            // The column points at the learner's sign-in, which is what the
            // guardian dashboard filters on. A child without a sign-in yet has
            // no row to link, and the guardian still receives the link.
            child_id: audience[0]?.learnerUserId || null,
            guardian_request_id: null,
            zoom_meeting_id: zoomMeeting.id,
            join_url: zoomMeeting.join_url,
            start_url: zoomMeeting.start_url,
            meeting_password: zoomMeeting.password,
            start_at: startAt.toISOString(),
            duration_minutes: durationMinutes,
            topic: lessonTitle,
            details,
            learner_name: learnerName ? learnerName.slice(0, 120) : null,
            parent_email: [...new Set(audience.map((entry) => entry.guardianEmail).filter(Boolean))].join(', ') || null,
            child_email: [...new Set(audience.map((entry) => entry.email).filter(Boolean))].join(', ') || null,
          })
          .select('id')
          .single();
        if (saveError) throw saveError;
        persistedId = saved?.id || null;
      } catch (saveError) {
        console.error('[dashboard/educator] Zoom meeting was created but could not be saved.', saveError);
      }
      if (!persistedId) {
        // Without the saved row there is no room to open, and the Zoom link is
        // not where the lesson happens, so nothing is emailed.
        throw new GuardianConsentError(503, 'The lesson room could not be saved, so no link was sent. Please try again.');
      }
      await recordActivityEvent(admin, {
        actorId: profile.id,
        actorRole: profile.role,
        eventType: 'tutoring.lesson_created',
        entityType: 'educator_zoom_meeting',
        entityId: persistedId,
        route: '/api/dashboard/educator',
        source: 'server',
        metadata: {
          durationMinutes,
          joinerCount,
          scheduledAt: startAt.toISOString(),
          hasAudience: audience.length > 0,
        },
        dedupeKey: `lesson-created:${persistedId}`,
      }, req);
      // A family the tutor is not connected with yet still gets the signed
      // invitation, so a tutor cannot put a child into a classroom unseen.
      await requestGuardianMeetingAuthorisations(
        admin,
        audience
          .filter((entry) => !entry.connected && entry.guardianEmail)
          .map((entry) => ({
            meetingId: persistedId,
            educatorId: profile.id,
            learnerId: entry.learnerUserId || entry.childId,
            parentEmail: entry.guardianEmail,
            tutorName: profile.name,
            topic: lessonTitle,
            details,
            startsAt: startAt.toISOString(),
            durationMinutes,
          })),
      );
      const roomUrl = persistedId ? lessonRoomUrl(persistedId) : '';
      const emailResult = await sendZoomLessonEmails(
        {
          topic: lessonTitle,
          startAt: startAt.toISOString(),
          durationMinutes,
          details,
          joinUrl: zoomMeeting.join_url,
          password: zoomMeeting.password,
          joinerCount,
        },
        audienceRecipients(audience),
        { roomUrl },
      );
      const tutorEmailResult = await sendZoomTutorEmail(
        { topic: lessonTitle, startAt: startAt.toISOString(), durationMinutes, details, joinUrl: zoomMeeting.join_url, password: zoomMeeting.password },
        profile.email,
        { roomUrl, startUrl: zoomMeeting.start_url, sentTo: emailResult.recipients },
      );
      // Safeguarding receives the same room link, signed for an observer who can
      // watch and listen but has no camera of their own.
      const adminInvite = await sendAdminLessonInvite({
        meeting: {
          id: persistedId,
          topic: lessonTitle,
          learnerName: learnerName || 'Learner',
          startAt: startAt.toISOString(),
          durationMinutes,
        },
        roomUrl,
      });
      await markAdminNotified(admin, persistedId, adminInvite);
      return sendApiJson(res, 200, {
        zoomMeeting,
        meetingId: persistedId,
        roomUrl,
        recipients: emailResult.recipients,
        failedRecipients: emailResult.failed,
        emailSent: emailResult.sent,
        tutorEmailSent: tutorEmailResult.sent,
        adminNotified: adminInvite.sent,
        joinerCount,
        audience: audience.map((entry) => ({ childId: entry.childId, name: entry.name })),
        withoutEmail,
      });
    }

    if (action === 'send-zoom-meeting-email') {
      const meetingId = typeof body.meetingId === 'string' ? body.meetingId.trim() : '';
      const zoomMeetingId = typeof body.zoomMeetingId === 'string' ? body.zoomMeetingId.trim() : '';
      if (!meetingId && !zoomMeetingId) throw new GuardianConsentError(400, 'Choose a saved Zoom meeting.');
      let query = admin.from('educator_zoom_meetings').select('*');
      if (meetingId) query = query.eq('id', meetingId);
      else query = query.eq('zoom_meeting_id', zoomMeetingId);
      const { data: meeting, error } = await query.eq('educator_id', profile.id).maybeSingle();
      if (error) throw new GuardianConsentError(503, 'The saved Zoom meeting could not be loaded.');
      if (!meeting) throw new GuardianConsentError(404, 'That Zoom meeting was not found.');
      const roomUrl = lessonRoomUrl(meeting.id);
      // The addresses are stored one family per child, comma separated, so a
      // resend reaches every child who was invited.
      const recipients = [
        ...splitEmails(meeting.child_email).map((email) => ({
          email,
          name: meeting.learner_name || 'Learner',
          role: 'child',
        })),
        ...splitEmails(meeting.parent_email).map((email) => ({
          email,
          name: meeting.learner_name || 'Your child',
          role: 'guardian',
        })),
      ];
      const unique = [];
      const seen = new Set();
      for (const recipient of recipients) {
        if (seen.has(recipient.email)) continue;
        seen.add(recipient.email);
        unique.push(recipient);
      }
      const emailResult = await sendZoomLessonEmails(
        {
          topic: meeting.topic,
          startAt: meeting.start_at,
          durationMinutes: meeting.duration_minutes,
          details: meeting.details || '',
          joinUrl: meeting.join_url,
          password: meeting.meeting_password,
          joinerCount: splitEmails(meeting.child_email).length,
        },
        unique,
        { roomUrl },
      );
      const tutorEmailResult = await sendZoomTutorEmail(
        { topic: meeting.topic, startAt: meeting.start_at, durationMinutes: meeting.duration_minutes, details: meeting.details || '', joinUrl: meeting.join_url, password: meeting.meeting_password },
        profile.email,
        { roomUrl, startUrl: meeting.start_url, sentTo: emailResult.recipients },
      );
      const adminInvite = await sendAdminLessonInvite({
        meeting: {
          id: meeting.id,
          topic: meeting.topic,
          learnerName: meeting.learner_name || 'Learner',
          startAt: meeting.start_at,
          durationMinutes: meeting.duration_minutes,
        },
        roomUrl,
      });
      await markAdminNotified(admin, meeting.id, adminInvite);
      return sendApiJson(res, 200, {
        sent: emailResult.sent,
        recipients: emailResult.recipients,
        failedRecipients: emailResult.failed,
        roomUrl,
        tutorEmailSent: tutorEmailResult.sent,
        adminNotified: adminInvite.sent,
      });
    }

    if (lessonDeleteActions.has(action)) {
      const requested = Array.isArray(body.meetingIds) ? body.meetingIds : [];
      const ids = [...new Set(requested.map((value) => String(value ?? '').trim().toLowerCase()))]
        .filter((id) => UUID_PATTERN.test(id));
      if (!ids.length) throw new GuardianConsentError(400, 'Choose at least one lesson to delete.');
      if (ids.length > MAX_LESSON_BATCH) {
        throw new GuardianConsentError(400, `Delete up to ${MAX_LESSON_BATCH} lessons at a time.`);
      }
      // Only the tutor's own lessons are ever touched, whatever the page sends.
      const { data: owned, error: findError } = await admin
        .from('educator_zoom_meetings')
        .select('id')
        .in('id', ids)
        .eq('educator_id', profile.id);
      if (findError) throw new GuardianConsentError(503, 'Those lessons could not be checked. Please try again.');
      const ownedIds = (owned || []).map((row) => row.id).filter(Boolean);
      if (!ownedIds.length) throw new GuardianConsentError(404, 'Those lessons were not found on your dashboard.');
      // Feedback rows cascade with the lesson they describe, so nothing is left behind.
      const { error: deleteError } = await admin
        .from('educator_zoom_meetings')
        .delete()
        .in('id', ownedIds)
        .eq('educator_id', profile.id);
      if (deleteError) throw new GuardianConsentError(503, 'Those lessons could not be deleted. Please try again.');
      return sendApiJson(res, 200, {
        deleted: ownedIds.length,
        deletedIds: ownedIds,
        skipped: ids.length - ownedIds.length,
      });
    }

    throw new GuardianConsentError(400, 'Choose a supported educator action.');
  } catch (error) {
    return sendApiFailure(res, error, 'dashboard/educator');
  }
}
