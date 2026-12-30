import {
  GuardianConsentError,
  readJsonBody,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import {
  createAccessCode,
  enforceGuardianRateLimit,
  escapeEmailHtml,
  hashGuardianValue,
  normalizeEmail,
  sendGuardianEmail,
} from './guardianConsent.js';
import { buildLearnerAnalytics, mergeParentChildren } from './dashboardData.js';
import { avatarUrlFor, listRegisteredTutors, signProfileAvatars } from './profileDirectory.js';
import { verificationStatusMap } from './verificationStore.js';
import { lessonRoomUrl } from './lessonRoom.js';
import { isMeetingVisible } from '../meetingSchedule.js';
import { emailMatchPatterns } from './lessonAudience.js';
import { createChildLoginCodeEmail } from './welcomeEmail.js';
import { recordActivityEvent, recordRecentSignIn } from './activityEvents.js';

async function approveGuardianRequest(admin, profile, res, body) {
  const requestId = typeof body.guardianRequestId === 'string' ? body.guardianRequestId.trim() : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    throw new GuardianConsentError(400, 'Choose a valid child account request.');
  }
  if (body.authority !== true || body.accountConsent !== true || body.privacyReviewed !== true) {
    throw new GuardianConsentError(400, 'Confirm each required guardian approval before continuing.');
  }

  const parentEmail = normalizeEmail(profile.email);
  await enforceGuardianRateLimit(admin, parentEmail, 'approve_ip', 5, 900);

  const { data: request, error: requestError } = await admin
    .from('guardian_access_requests')
    .select('id,child_email,learner_alias,tutor_id,approval_token_hash,status,code_sent_at')
    .eq('id', requestId)
    .eq('parent_email', parentEmail)
    .gt('request_expires_at', new Date().toISOString())
    .maybeSingle();
  if (requestError) throw new GuardianConsentError(503, 'The child account request could not be checked.');
  if (!request || (request.status !== 'pending' && !(request.status === 'approved' && !request.code_sent_at))) {
    throw new GuardianConsentError(404, 'This child account request is expired or has already been completed.');
  }

  const accessCode = createAccessCode();
  const { data, error: issueError } = await admin.rpc('issue_guardian_access_code', {
    p_token_hash: request.approval_token_hash,
    p_code_hash: hashGuardianValue(accessCode),
    p_code_lifetime_seconds: 900,
    p_tutor_approved: request.tutor_id ? body.tutorConsent === true : false,
  });
  if (issueError) throw new GuardianConsentError(503, 'The approval could not be saved. Please try again.');
  const issued = Array.isArray(data) ? data[0] : data;
  if (!issued?.id || !issued.child_email) {
    throw new GuardianConsentError(409, 'This child account request is expired or has already been completed.');
  }

  await sendGuardianEmail({
    to: issued.child_email,
    subject: 'Your Idilewa one-time sign-up code',
    text: `Your parent or guardian approved your Idilewa account request. Your one-time code is ${accessCode}. Enter it during child account sign-up within 15 minutes. Do not share it with anyone else.`,
    html: `<p>Your parent or guardian approved your Idilewa account request.</p><p>Your one-time sign-up code:</p><p style="font-size:28px;font-weight:700;letter-spacing:5px">${accessCode}</p><p>Enter it during child account sign-up within 15 minutes. Do not share it with anyone else.</p>`,
  });
  try {
    await sendGuardianEmail({
      to: parentEmail,
      ...createChildLoginCodeEmail({ parentName: profile.name, loginCode: accessCode }),
    });
  } catch {
    console.error('[dashboard/parent] Child code was sent, but the parent passcode notification could not be delivered.');
  }
  const { data: sent, error: sentError } = await admin.rpc('mark_guardian_access_code_sent', {
    p_request_id: issued.id,
  });
  if (sentError || sent !== true) {
    console.error('[dashboard/parent] Approval email sent but delivery status could not be confirmed.');
    throw new GuardianConsentError(503, 'The code email was sent, but its status could not be confirmed. Please contact support before requesting another code.');
  }

  return sendApiJson(res, 200, {
    message: `Approval confirmed. A one-time sign-up code was emailed to ${issued.child_email} and your parent account.`,
  });
}

/**
 * The guardian's `children` row and the learner's sign-in only know about each
 * other through the sign-in's metadata, so a dashboard that shows both needs
 * this link to put them on one card.
 */
async function childIdByLearnerId(admin, learnerIds) {
  if (!learnerIds.length || typeof admin?.auth?.admin?.getUserById !== 'function') return new Map();
  const pairs = await Promise.all(learnerIds.map(async (learnerId) => {
    try {
      const { data, error } = await admin.auth.admin.getUserById(learnerId);
      if (error) return null;
      const childId = data?.user?.user_metadata?.child_id;
      return typeof childId === 'string' && childId ? [learnerId, childId] : null;
    } catch {
      return null;
    }
  }));
  return new Map(pairs.filter(Boolean));
}

async function readFamilyChat(admin, parentId, childIds) {
  if (!childIds.length) return [];
  try {
    const [sent, received] = await Promise.all([
      admin
        .from('tutor_messages')
        .select('id,learner_id,educator_id,body,created_at')
        .eq('educator_id', parentId)
        .in('learner_id', childIds)
        .is('connection_request_id', null)
        .eq('topic', 'other')
        .order('created_at', { ascending: true })
        .limit(200),
      admin
        .from('tutor_messages')
        .select('id,learner_id,educator_id,body,created_at')
        .eq('learner_id', parentId)
        .in('educator_id', childIds)
        .is('connection_request_id', null)
        .eq('topic', 'other')
        .order('created_at', { ascending: true })
        .limit(200),
    ]);
    if (sent.error || received.error) return [];
    const byChild = new Map();
    const add = (childId, entry) => {
      if (!childId) return;
      if (!byChild.has(childId)) byChild.set(childId, []);
      byChild.get(childId).push(entry);
    };
    for (const row of sent.data || []) {
      add(row.learner_id, { id: row.id, from: 'child', body: row.body, createdAt: row.created_at });
    }
    for (const row of received.data || []) {
      add(row.educator_id, { id: row.id, from: 'parent', body: row.body, createdAt: row.created_at });
    }
    return [...byChild.entries()].map(([childId, messages]) => ({
      childId,
      messages: messages.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))),
    }));
  } catch {
    return [];
  }
}

async function replyFamilyMessage(admin, profile, res, body) {
  const childId = typeof body.childId === 'string' ? body.childId.trim() : '';
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (!/^[0-9a-f-]{36}$/i.test(childId)) {
    throw new GuardianConsentError(400, 'Choose a child profile.');
  }
  if (!text || text.length > 500) {
    throw new GuardianConsentError(422, 'Write a short message between 1 and 500 characters.');
  }
  const parentEmail = normalizeEmail(profile.email);
  const { data: link, error: linkError } = await admin
    .from('guardian_access_requests')
    .select('id')
    .eq('parent_email', parentEmail)
    .eq('status', 'used')
    .eq('claimed_by', childId)
    .limit(1)
    .maybeSingle();
  if (linkError) throw new GuardianConsentError(503, 'Your family link could not be checked.');
  if (!link) throw new GuardianConsentError(404, 'That child profile is not linked to your family account.');
  await enforceGuardianRateLimit(admin, parentEmail, 'family_reply', 30, 900);
  const { data: created, error } = await admin
    .from('tutor_messages')
    .insert({
      learner_id: profile.id,
      educator_id: childId,
      connection_request_id: null,
      topic: 'other',
      body: text,
      status: 'sent',
      guardian_email: null,
      guardian_token_hash: null,
    })
    .select('id,body,created_at')
    .maybeSingle();
  if (error) {
    throw new GuardianConsentError(503, 'Your message could not be sent.');
  }
  return sendApiJson(res, 201, {
    message: {
      id: created?.id || null,
      from: 'parent',
      body: created?.body || text,
      createdAt: created?.created_at || new Date().toISOString(),
    },
    notice: 'Message sent to your learner.',
  });
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const { admin, user, profile } = await requireAuthenticatedProfile(req, ['parent']);
    if (req.method === 'POST') {
      const body = readJsonBody(req);
      if (body.action === 'approve-guardian-request') {
        return await approveGuardianRequest(admin, profile, res, body);
      }
      if (body.action === 'reply-family-message') {
        return await replyFamilyMessage(admin, profile, res, body);
      }
      const requestId = typeof body.connectionRequestId === 'string' ? body.connectionRequestId.trim() : '';
      if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
        throw new GuardianConsentError(400, 'Choose a valid educator connection.');
      }
      const { data: familyLinks, error: familyError } = await admin
        .from('guardian_access_requests')
        .select('id,claimed_by')
        .eq('parent_email', profile.email.toLowerCase())
        .eq('status', 'used')
        .not('claimed_by', 'is', null)
        .limit(100);
      if (familyError) throw new GuardianConsentError(503, 'Your family links could not be checked.');
      const familyChildIds = [...new Set((familyLinks || []).map((link) => link.claimed_by).filter(Boolean))];
      const familyRequestIds = new Set((familyLinks || []).map((link) => link.id));
      if (!familyChildIds.length) throw new GuardianConsentError(404, 'That approved educator connection was not found.');

      const { data: connection, error: connectionError } = await admin
        .from('educator_connection_requests')
        .select('id,child_id,guardian_request_id,educator_id')
        .eq('id', requestId)
        .eq('status', 'approved')
        .in('child_id', familyChildIds)
        .maybeSingle();
      if (connectionError) throw new GuardianConsentError(503, 'The educator connection could not be checked.');
      if (!connection || !familyRequestIds.has(connection.guardian_request_id)) {
        throw new GuardianConsentError(404, 'That approved educator connection was not found.');
      }

      const { data: educator, error: educatorError } = await admin
        .from('profiles')
        .select('name,email,role')
        .eq('id', connection.educator_id)
        .eq('role', 'educator')
        .maybeSingle();
      if (educatorError || !educator) {
        throw new GuardianConsentError(503, 'The educator notification could not be prepared.');
      }

      const { data: updated, error: updateError } = await admin
        .from('educator_connection_requests')
        .update({ status: 'withdrawn', decided_at: new Date().toISOString() })
        .eq('id', connection.id)
        .eq('status', 'approved')
        .select('id')
        .maybeSingle();
      if (updateError) throw new GuardianConsentError(503, 'Your consent withdrawal could not be saved.');
      if (!updated) throw new GuardianConsentError(409, 'This educator connection is no longer active.');
      let message = 'Consent withdrawn. The educator can no longer access this learner’s dashboard data.';
      try {
        await sendGuardianEmail({
          to: normalizeEmail(educator.email),
          subject: 'A family withdrew an Idilewa learner connection',
          text: 'A parent or guardian withdrew consent for this learner connection. The learner’s progress is no longer available in your educator dashboard.',
          html: `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Idilewa consent update</title><body style="margin:0;background:#f3f6f1;color:#20372b;font:16px/1.6 'Nunito',sans-serif"><main style="max-width:600px;margin:32px auto;background:white;padding:32px;border:1px solid #e4ebe2;border-radius:18px"><p style="color:#28734d;font-weight:bold;letter-spacing:1px">IDÍLẸ́WÀ · CONSENT UPDATE</p><h1 style="color:#173f32">Connection ended</h1><p>A parent or guardian withdrew consent for a learner connection. The learner’s progress is no longer available in your educator dashboard.</p><p style="font-size:13px;color:#718076">With care,<br><strong>The Idilewa team</strong></p></main></body></html>`,
        });
      } catch {
        console.error('[dashboard/parent] Consent withdrawn but educator notification failed.');
        message += ' The change is saved, but we could not email the educator.';
      }
      return sendApiJson(res, 200, { message });
    }

    await recordRecentSignIn(admin, user, profile, req);
    await recordActivityEvent(admin, {
      actorId: profile.id,
      actorRole: 'parent',
      eventType: 'parent.dashboard_view',
      entityType: 'dashboard',
      entityId: profile.id,
      route: '/api/dashboard/parent',
      source: 'server',
      metadata: { category: 'parent' },
    }, req);

    const parentEmail = normalizeEmail(profile.email);
    const now = new Date().toISOString();
    const [
      { data: guardianRequests, error: requestError },
      { data: approvalRequests, error: approvalError },
    ] = await Promise.all([
      admin
      .from('guardian_access_requests')
      .select('id,learner_alias,claimed_by,created_at')
      .eq('parent_email', parentEmail)
      .eq('status', 'used')
      .not('claimed_by', 'is', null)
      .order('created_at', { ascending: false })
      .limit(100),
      admin
        .from('guardian_access_requests')
        .select('id,child_email,learner_alias,tutor_id,status,code_sent_at,created_at,request_expires_at')
        .eq('parent_email', parentEmail)
        .or('status.eq.pending,and(status.eq.approved,code_sent_at.is.null)')
        .gt('request_expires_at', now)
        .order('created_at', { ascending: false })
        .limit(25),
    ]);
    if (requestError) throw new GuardianConsentError(503, 'Family links could not be loaded.');
    if (approvalError) throw new GuardianConsentError(503, 'Child account approval requests could not be loaded.');
    const guardianApprovals = (approvalRequests || []).map((request) => ({
      id: request.id,
      childEmail: request.child_email,
      learnerAlias: request.learner_alias,
      tutorRequested: Boolean(request.tutor_id),
      retry: request.status === 'approved',
      requestedAt: request.created_at,
      expiresAt: request.request_expires_at,
    }));

    const childIds = [...new Set((guardianRequests || []).map((row) => row.claimed_by).filter(Boolean))];
    const familyChat = await readFamilyChat(admin, profile.id, childIds);
    const { data: managedProfiles, error: managedProfilesError } = await admin.from('children')
      .select('id,name,age_group,preferred_languages,learning_interests,status,created_at')
      .eq('parent_user_id', profile.id)
      .in('status', ['pending_consent', 'active', 'withdrawn'])
      .order('created_at', { ascending: false })
      .limit(8);
    if (managedProfilesError) throw new GuardianConsentError(503, 'Parent-managed child profiles could not be loaded.');
    const [
      { data: subscriptions, error: subscriptionError },
      { data: payments, error: paymentError },
    ] = await Promise.all([
      admin.from('subscriptions')
        .select('id,plan,billing_period,status,current_period_start,current_period_end,cancel_at_period_end,created_at')
        .eq('parent_user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(10),
      admin.from('payments')
        .select('id,plan,billing_period,amount_minor_units,currency,status,receipt_status,paid_at,created_at')
        .eq('parent_user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(25),
    ]);
    if (subscriptionError || paymentError) {
      throw new GuardianConsentError(503, 'Subscription and payment history could not be loaded.');
    }
    const billing = { subscriptions: subscriptions || [], payments: payments || [] };
    const managedChildren = (managedProfiles || []).map((child) => ({
      id: child.id,
      name: child.name,
      ageGroup: child.age_group,
      preferredLanguages: child.preferred_languages || [],
      learningInterests: child.learning_interests || [],
      profileStatus: child.status,
      managedProfile: true,
      points: 0,
      streak: 0,
      completedLessons: 0,
      codingSessions: 0,
      voicePractices: 0,
      averageVoiceScore: null,
    }));
    let zoomMeetings = [];
    if (childIds.length) {
      const meetingColumns = 'id,child_id,zoom_meeting_id,join_url,start_url,meeting_password,start_at,duration_minutes,topic,details,learner_name,parent_email,child_email,created_at,started_at,ended_at,start_notified_at,end_notified_at';
      const { data: meetingRows } = await admin
        .from('educator_zoom_meetings')
        .select(meetingColumns)
        .in('child_id', childIds)
        .order('start_at', { ascending: false })
        .limit(25);
      // One meeting can be shared by several children, so a family also sees the
      // lessons their learner was invited to by address.
      const { data: childProfiles } = await admin
        .from('profiles')
        .select('id,email')
        .in('id', childIds);
      const childEmails = [...new Set((childProfiles || [])
        .map((child) => String(child.email || '').trim().toLowerCase())
        .filter(Boolean))];
      const merged = Array.isArray(meetingRows) ? [...meetingRows] : [];
      if (childEmails.length) {
        // child_email holds a comma-separated list, so match whole entries only:
        // a plain substring match would hand one family another family's lesson.
        const { data: sharedRows } = await admin
          .from('educator_zoom_meetings')
          .select(meetingColumns)
          .or(emailMatchPatterns(childEmails).join(','))
          .order('start_at', { ascending: false })
          .limit(25);
        const seen = new Set(merged.map((meeting) => meeting.id));
        for (const row of sharedRows || []) {
          if (!seen.has(row.id)) {
            seen.add(row.id);
            merged.push(row);
          }
        }
        merged.sort((a, b) => new Date(b.start_at).getTime() - new Date(a.start_at).getTime());
      }
      zoomMeetings = merged
        .filter((meeting) => isMeetingVisible({
          startAt: meeting?.start_at,
          durationMinutes: meeting?.duration_minutes,
          endedAt: meeting?.ended_at,
        }))
        .map((meeting) => ({
        id: meeting.id,
        childId: meeting.child_id,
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
    }
    if (!childIds.length) {
      return sendApiJson(res, 200, {
        children: managedChildren,
        connectionRequests: [],
        guardianApprovals,
        billing,
        zoomMeetings,
        tutors: [],
        tutorDirectory: await listRegisteredTutors(admin, { excludeId: profile.id }),
        familyChat: [],
      });
    }

    const { error: expiryError } = await admin
      .from('educator_connection_requests')
      .update({ status: 'expired', decided_at: now })
      .in('child_id', childIds)
      .eq('status', 'pending')
      .lte('expires_at', now);
    if (expiryError) throw new GuardianConsentError(503, 'Family consent request status could not be updated.');

    const [
      { data: profiles, error: profilesError },
      { data: progress, error: progressError },
      { data: codeSubmissions, error: codeError },
      { data: voiceSubmissions, error: voiceError },
      { data: connectionRequests, error: connectionsError },
    ] = await Promise.all([
      admin.from('profiles')
        .select('id,name,role,points,streak,created_at,parent_consent_request_id')
        .in('id', childIds)
        .eq('role', 'child'),
      admin.from('progress')
        .select('user_id,lesson_type,lesson_id,completed_at')
        .in('user_id', childIds)
        .order('completed_at', { ascending: false })
        .limit(2_000),
      admin.from('code_submissions')
        .select('user_id,created_at')
        .in('user_id', childIds)
        .limit(2_000),
      admin.from('voice_submissions')
        .select('user_id,audio_score,created_at')
        .in('user_id', childIds)
        .limit(2_000),
      admin.from('educator_connection_requests')
        .select('id,child_id,educator_id,status,created_at')
        .in('child_id', childIds)
        .in('status', ['pending', 'approved', 'declined', 'withdrawn', 'expired'])
        .order('created_at', { ascending: false })
        .limit(200),
    ]);
    if (profilesError || progressError || codeError || voiceError || connectionsError) {
      throw new GuardianConsentError(503, 'Family learning analytics could not be loaded.');
    }

    const guardianByChild = new Map(guardianRequests.map((request) => [request.claimed_by, request]));
    const validLearners = (profiles || []).filter((learner) => {
      const guardian = guardianByChild.get(learner.id);
      return guardian && learner.parent_consent_request_id === guardian.id;
    });
    const metrics = buildLearnerAnalytics({
      learners: validLearners,
      progress: progress || [],
      codeSubmissions: codeSubmissions || [],
      voiceSubmissions: voiceSubmissions || [],
    });
    const aliases = new Map(guardianRequests.map((request) => [request.claimed_by, request.learner_alias]));
    const learnerChildren = metrics.map((child) => ({ ...child, name: aliases.get(child.id) || 'Learner' }));
    const childIdByLearner = await childIdByLearnerId(admin, learnerChildren.map((child) => child.id));
    const children = mergeParentChildren({ learners: learnerChildren, managedChildren, childIdByLearner });

    const educatorIds = [...new Set((connectionRequests || []).map((request) => request.educator_id))];
    let educators = [];
    if (educatorIds.length) {
      const { data, error } = await admin
        .from('profiles')
        .select('id,name,role,bio,teaching_focus,teaching_language,profile_avatar_path,avatar_url')
        .in('id', educatorIds);
      if (error) throw new GuardianConsentError(503, 'Consent requests could not be loaded.');
      educators = (data || []).filter((educator) => educator.role === 'educator');
    }
    const educatorNames = new Map(educators.map((educator) => [educator.id, educator.name || 'Educator']));
    const signedAvatars = await signProfileAvatars(admin, educators);
    const childNames = new Map([
      ...learnerChildren.map((child) => [child.id, child.name]),
      ...managedChildren.map((child) => [child.id, child.name]),
    ]);
    const tutors = (connectionRequests || [])
      .filter((request) => request.status === 'approved')
      .map((request) => {
        const educator = educators.find((row) => row.id === request.educator_id);
        if (!educator) return null;
        return {
          connectionId: request.id,
          id: educator.id,
          name: educator.name || 'Tutor',
          bio: educator.bio || '',
          teachingFocus: educator.teaching_focus || '',
          teachingLanguage: educator.teaching_language || '',
          avatarUrl: avatarUrlFor(educator, signedAvatars),
          learner: childNames.get(request.child_id) || '',
          connectedAt: request.decided_at || request.created_at,
        };
      })
      .filter(Boolean);
    const tutorDirectory = await listRegisteredTutors(admin, { excludeId: profile.id });
    const verification = await verificationStatusMap(
      admin,
      [...tutors, ...tutorDirectory].map((tutor) => tutor.id),
    );
    const withBadge = (tutor) => ({
      ...tutor,
      verified: verification.get(tutor.id)?.verified === true,
      badged: verification.get(tutor.id)?.badged === true,
    });
    const safeRequests = (connectionRequests || [])
      .filter((request) => childNames.has(request.child_id))
      .map((request) => ({
        id: request.id,
        learner: childNames.get(request.child_id),
        educator: educatorNames.get(request.educator_id) || 'Educator',
        status: request.status,
        requestedAt: request.created_at,
        tutorAvatarUrl: avatarUrlFor(educators.find((row) => row.id === request.educator_id), signedAvatars),
        tutorFocus: educators.find((row) => row.id === request.educator_id)?.teaching_focus || '',
        tutorBio: educators.find((row) => row.id === request.educator_id)?.bio || '',
      }));

    return sendApiJson(res, 200, {
      children,
      connectionRequests: safeRequests,
      guardianApprovals,
      billing,
      zoomMeetings,
      tutors: tutors.map(withBadge),
      tutorDirectory: tutorDirectory.map(withBadge),
      familyChat,
    });
  } catch (error) {
    return sendApiFailure(res, error, 'dashboard/parent');
  }
}
