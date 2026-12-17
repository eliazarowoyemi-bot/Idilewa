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

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BOOKING_DURATIONS = new Set([30, 45, 60, 90]);

/**
 * Stage 10. A classroom invitation for a child is not authorised until a
 * guardian approves it, so the invitation writes an authorisation row that
 * points at the meeting and emails the guardian a signed link.
 */
async function requestGuardianMeetingAuthorisation(admin, invitation) {
  if (!invitation.meetingId || !invitation.learnerId) return null;
  const guardianEmail = normalizeEmail(invitation.parentEmail || '');
  if (!guardianEmail) return null;
  try {
    const { data: learner, error } = await admin
      .from('profiles')
      .select('role,name')
      .eq('id', invitation.learnerId)
      .maybeSingle();
    if (error || learner?.role !== 'child') return null;

    const token = randomBytes(32).toString('hex');
    const { data: created, error: insertError } = await admin
      .from('lesson_bookings')
      .insert({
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
        guardian_email: guardianEmail,
        guardian_token_hash: hashGuardianValue(token),
        meeting_id: invitation.meetingId,
      })
      .select('id')
      .maybeSingle();
    if (insertError) throw insertError;

    const approvalUrl = `${getProductionOrigin()}/guardian-connection.html?token=${token}`;
    await sendGuardianEmail({
      to: guardianEmail,
      subject: `${invitation.tutorName || 'A tutor'} invited ${learner.name || 'your learner'} to a live classroom`,
      text: `${invitation.tutorName || 'A tutor'} sent a classroom invitation for ${invitation.topic} on ${invitation.startsAt}.${invitation.details ? ` They will cover: ${invitation.details}` : ''} Approve or decline here: ${approvalUrl} This link expires in 14 days.`,
      html: `<!doctype html><html lang="en"><meta charset="utf-8"><title>Idilewa classroom invitation</title><body style="margin:0;background:#f3f6f1;color:#20372b;font:16px/1.6 Arial,Helvetica,sans-serif"><main style="max-width:600px;margin:32px auto;background:#fff;padding:32px;border:1px solid #e4ebe2;border-radius:18px"><p style="color:#28734d;font-weight:bold;letter-spacing:1px">IDÍLẸ́WÀ · CLASSROOM INVITATION</p><h1 style="color:#173f32;font-size:24px">A classroom invitation needs your decision</h1><p><strong>${escapeEmailHtml(invitation.tutorName || 'A tutor')}</strong> invited <strong>${escapeEmailHtml(learner.name || 'your learner')}</strong> to <strong>${escapeEmailHtml(invitation.topic)}</strong> on ${escapeEmailHtml(invitation.startsAt)}.</p>${invitation.details ? `<p style="background:#f4f8f4;border-radius:12px;padding:12px 14px">“${escapeEmailHtml(invitation.details)}”</p>` : ''}<p>The join button stays locked until you approve this invitation.</p><p><a href="${escapeEmailHtml(approvalUrl)}" style="display:inline-block;background:#087744;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:bold">Review the invitation</a></p><p style="font-size:13px;color:#718076">This link expires in 14 days. If you did not expect it, you can ignore this email.</p><p style="font-size:13px;color:#718076">With care,<br><strong>The Idilewa team</strong></p></main></body></html>`,
    });
    await admin
      .from('lesson_bookings')
      .update({ guardian_notified_at: new Date().toISOString() })
      .eq('id', created?.id || '');
    return created?.id || null;
  } catch (error) {
    console.error('[dashboard/educator] Guardian classroom authorisation could not be requested.', error);
    return null;
  }
}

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
        .select('id,learner_alias,status,claimed_by,parent_email')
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
      meetings = (meetingRows || []).map((meeting) => ({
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
      requests: validConnections.map((connection) => {
        const teaching = teachingByConnection.get(connection.id);
        return {
          id: connection.id,
          childId: connection.child_id,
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

    async function resolveLearnerEmails(childId) {
      if (typeof childId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(childId)) {
        return { childId: null, learnerName: '', parentEmail: '', childEmail: '' };
      }
      const { data: connection } = await admin
        .from('educator_connection_requests')
        .select('id,child_id,guardian_request_id,status')
        .eq('educator_id', profile.id)
        .eq('child_id', childId)
        .eq('status', 'approved')
        .maybeSingle();
      if (!connection) return { childId: null, learnerName: '', parentEmail: '', childEmail: '' };
      let parentEmail = '';
      let childEmail = '';
      let learnerName = '';
      if (connection.guardian_request_id) {
        const { data: guardian } = await admin
          .from('guardian_access_requests')
          .select('learner_alias,parent_email,child_email')
          .eq('id', connection.guardian_request_id)
          .maybeSingle();
        if (guardian) {
          parentEmail = typeof guardian.parent_email === 'string' ? guardian.parent_email.trim() : '';
          childEmail = typeof guardian.child_email === 'string' ? guardian.child_email.trim() : '';
          learnerName = typeof guardian.learner_alias === 'string' ? guardian.learner_alias.trim() : '';
        }
      }
      if (!learnerName) {
        const { data: childProfile } = await admin
          .from('profiles')
          .select('name')
          .eq('id', childId)
          .maybeSingle();
        if (childProfile?.name) learnerName = String(childProfile.name).trim();
      }
      return { childId, learnerName, parentEmail, childEmail };
    }

    async function sendZoomLessonEmails(meeting, recipients, options = {}) {
      const emails = [...new Set([recipients.parentEmail, recipients.childEmail]
        .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')))];
      if (!emails.length) return { sent: false, recipients: [] };
      const roomUrl = typeof options.roomUrl === 'string' ? options.roomUrl : '';
      const joinUrl = roomUrl || meeting.joinUrl;
      const subject = `Your Idilewa Zoom lesson: ${meeting.topic}`;
      const when = new Date(meeting.startAt).toLocaleString('en-GB', {
        weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
      });
      const html = `
        <p>Hello,</p>
        <p>A Zoom lesson has been scheduled on Idilewa.</p>
        <p><strong>Lesson:</strong> ${escapeHtml(meeting.topic)}</p>
        ${recipients.learnerName ? `<p><strong>Learner:</strong> ${escapeHtml(recipients.learnerName)}</p>` : ''}
        <p><strong>When:</strong> ${escapeHtml(when)} (${meeting.durationMinutes} minutes)</p>
        ${meeting.details ? `<p><strong>What will be taught:</strong> ${escapeHtml(meeting.details)}</p>` : ''}
        <p><strong>Lesson room:</strong> <a href="${escapeHtml(joinUrl)}">${escapeHtml(joinUrl)}</a></p>
        ${meeting.password ? `<p><strong>Passcode:</strong> ${escapeHtml(meeting.password)}</p>` : ''}
        <p>Open the lesson room at the start time. The room opens Zoom for the lesson.</p>
        ${roomUrl ? `<p><strong>Direct Zoom link:</strong> <a href="${escapeHtml(meeting.joinUrl)}">${escapeHtml(meeting.joinUrl)}</a></p>` : ''}
      `;
      const text = `Your Idilewa Zoom lesson: ${meeting.topic}\nLearner: ${recipients.learnerName || 'Learner'}\nWhen: ${when} (${meeting.durationMinutes} minutes)\n${meeting.details ? `What will be taught: ${meeting.details}\n` : ''}Lesson room: ${joinUrl}\n${meeting.password ? `Passcode: ${meeting.password}\n` : ''}Open the lesson room at the start time. The room opens Zoom for the lesson.${roomUrl ? `\nDirect Zoom link: ${meeting.joinUrl}` : ''}`;
      try {
        await sendBrevoEmail({ to: emails, subject, html, text });
        return { sent: true, recipients: emails };
      } catch (error) {
        console.error('[dashboard/educator] Zoom lesson email could not be sent.', error);
        return { sent: false, recipients: emails, error: error instanceof Error ? error.message : 'Email could not be sent.' };
      }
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
      const subject = `Your Idilewa Zoom lesson is ready: ${meeting.topic}`;
      const html = `
        <p>Hello,</p>
        <p>Your Zoom lesson is created. The meeting link was sent to the parent and the child.</p>
        <p><strong>Lesson:</strong> ${escapeHtml(meeting.topic)}</p>
        <p><strong>When:</strong> ${escapeHtml(when)} (${meeting.durationMinutes} minutes)</p>
        ${meeting.details ? `<p><strong>What you will teach:</strong> ${escapeHtml(meeting.details)}</p>` : ''}
        ${sentTo.length ? `<p><strong>Sent to:</strong> ${escapeHtml(sentTo.join(', '))}</p>` : '<p>Choose an approved learner to send the link to the family.</p>'}
        <p><strong>Status:</strong> Waiting for others to join.</p>
        <p><strong>Start the lesson as host:</strong> <a href="${escapeHtml(startUrl)}">${escapeHtml(startUrl)}</a></p>
        ${roomUrl ? `<p><strong>Lesson room:</strong> <a href="${escapeHtml(roomUrl)}">${escapeHtml(roomUrl)}</a></p>` : ''}
        ${meeting.password ? `<p><strong>Passcode:</strong> ${escapeHtml(meeting.password)}</p>` : ''}
        <p>Open your tutor dashboard to start the lesson when the family is ready.</p>
      `;
      const text = `Your Idilewa Zoom lesson is ready: ${meeting.topic}\nWhen: ${when} (${meeting.durationMinutes} minutes)\n${meeting.details ? `What you will teach: ${meeting.details}\n` : ''}${sentTo.length ? `Sent to: ${sentTo.join(', ')}\n` : ''}Status: Waiting for others to join.\nStart the lesson as host: ${startUrl}\n${roomUrl ? `Lesson room: ${roomUrl}\n` : ''}${meeting.password ? `Passcode: ${meeting.password}\n` : ''}Open your tutor dashboard to start the lesson when the family is ready.`;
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
      const requestedChildId = typeof body.childId === 'string' ? body.childId.trim() : '';
      const recipients = await resolveLearnerEmails(requestedChildId);
      const learnerName = recipients.learnerName || learner;
      const zoomMeeting = await createZoomMeeting({
        startAt: startAt.toISOString(),
        durationMinutes,
        topic: learnerName ? `${topic} · ${learnerName}` : topic,
        agenda: details,
      });
      let persistedId = null;
      try {
        const { data: saved, error: saveError } = await admin
          .from('educator_zoom_meetings')
          .insert({
            educator_id: profile.id,
            child_id: recipients.childId,
            guardian_request_id: null,
            zoom_meeting_id: zoomMeeting.id,
            join_url: zoomMeeting.join_url,
            start_url: zoomMeeting.start_url,
            meeting_password: zoomMeeting.password,
            start_at: startAt.toISOString(),
            duration_minutes: durationMinutes,
            topic: learnerName ? `${topic} · ${learnerName}` : topic,
            details,
            learner_name: learnerName || null,
            parent_email: recipients.parentEmail || null,
            child_email: recipients.childEmail || null,
          })
          .select('id')
          .single();
        if (saveError) throw saveError;
        persistedId = saved?.id || null;
      } catch (saveError) {
        console.error('[dashboard/educator] Zoom meeting was created but could not be saved.', saveError);
      }
      await requestGuardianMeetingAuthorisation(admin, {
        meetingId: persistedId,
        educatorId: profile.id,
        learnerId: recipients.childId,
        parentEmail: recipients.parentEmail,
        tutorName: profile.name,
        topic: learnerName ? `${topic} · ${learnerName}` : topic,
        details,
        startsAt: startAt.toISOString(),
        durationMinutes,
      });
      const roomUrl = persistedId ? lessonRoomUrl(persistedId) : '';
      const lessonTopic = learnerName ? `${topic} · ${learnerName}` : topic;
      const emailResult = await sendZoomLessonEmails(
        { topic: lessonTopic, startAt: startAt.toISOString(), durationMinutes, details, joinUrl: zoomMeeting.join_url, password: zoomMeeting.password },
        recipients,
        { roomUrl },
      );
      const tutorEmailResult = await sendZoomTutorEmail(
        { topic: lessonTopic, startAt: startAt.toISOString(), durationMinutes, details, joinUrl: zoomMeeting.join_url, password: zoomMeeting.password },
        profile.email,
        { roomUrl, startUrl: zoomMeeting.start_url, sentTo: emailResult.recipients },
      );
      return sendApiJson(res, 200, {
        zoomMeeting,
        meetingId: persistedId,
        roomUrl,
        recipients: emailResult.recipients,
        emailSent: emailResult.sent,
        emailError: emailResult.error,
        tutorEmailSent: tutorEmailResult.sent,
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
      const recipients = { parentEmail: meeting.parent_email || '', childEmail: meeting.child_email || '', learnerName: meeting.learner_name || '' };
      const roomUrl = lessonRoomUrl(meeting.id);
      const emailResult = await sendZoomLessonEmails(
        { topic: meeting.topic, startAt: meeting.start_at, durationMinutes: meeting.duration_minutes, details: meeting.details || '', joinUrl: meeting.join_url, password: meeting.meeting_password },
        recipients,
        { roomUrl },
      );
      const tutorEmailResult = await sendZoomTutorEmail(
        { topic: meeting.topic, startAt: meeting.start_at, durationMinutes: meeting.duration_minutes, details: meeting.details || '', joinUrl: meeting.join_url, password: meeting.meeting_password },
        profile.email,
        { roomUrl, startUrl: meeting.start_url, sentTo: emailResult.recipients },
      );
      return sendApiJson(res, 200, {
        sent: emailResult.sent,
        recipients: emailResult.recipients,
        error: emailResult.error,
        roomUrl,
        tutorEmailSent: tutorEmailResult.sent,
      });
    }

    throw new GuardianConsentError(400, 'Choose a supported educator action.');
  } catch (error) {
    return sendApiFailure(res, error, 'dashboard/educator');
  }
}
