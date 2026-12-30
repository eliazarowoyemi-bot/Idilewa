import { randomBytes, randomUUID } from 'node:crypto';
import {
  GuardianConsentError,
  readJsonBody,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { buildLearnerAnalytics } from './dashboardData.js';
import { assertChildProfileActive } from './childAccess.js';
import { recordActivityEvent, recordRecentSignIn } from './activityEvents.js';
import { avatarUrlFor, signProfileAvatars } from './profileDirectory.js';
import { verificationStatusMap } from './verificationStore.js';
import {
  enforceGuardianRateLimit,
  escapeEmailHtml,
  getProductionOrigin,
  hashGuardianValue,
  normalizeEmail,
  sendGuardianEmail,
} from './guardianConsent.js';
import { lessonRoomUrl } from './lessonRoom.js';
import { isMeetingVisible } from '../meetingSchedule.js';
import { sendBrevoEmail } from './brevoEmail.js';
import {
  bookingStatusFor,
  isMissingTable,
  mapBooking,
  meetingAuthorisation,
  normalizeBooking,
  VISIBLE_STATUSES,
} from './lessonBooking.js';
import { mapFeedback } from './lessonFeedback.js';
import {
  mapMessage,
  MESSAGE_TEMPLATES,
  messageStatusFor,
  normalizeMessage,
} from './tutorMessages.js';
import {
  canSwitchTo,
  categoryForRole,
  describeProfile,
  normalizeLearnerProfile,
  permissionsFor,
} from './learnerProfile.js';

const TUTOR_ROLES = new Set(['educator', 'tutor']);
const OPEN_STATUSES = ['pending_guardian', 'pending', 'approved'];
const REQUEST_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TUTOR_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function tutorWorkspaceUrl() {
  try {
    return `${getProductionOrigin()}/educator-portal.html`;
  } catch (_) {
    return '/educator-portal.html';
  }
}

// The tutor is told at once, both by email and on their own dashboard. The
// dashboard notification is the pending connection row this request creates.
async function notifyTutorOfLearnerRequest(educator, profile, message, guardianPending) {
  const email = typeof educator?.email === 'string' ? educator.email.trim().toLowerCase() : '';
  if (!email || !TUTOR_EMAIL_PATTERN.test(email)) {
    console.error('[dashboard/child] Tutor request email skipped: the tutor has no valid email on file.');
    return false;
  }
  const learnerName = profile.name || 'A learner';
  const tutorName = educator.name || 'Tutor';
  const focus = educator.teaching_focus ? ` for ${educator.teaching_focus}` : '';
  const dashboardUrl = tutorWorkspaceUrl();
  const noteText = message ? ` Their note: ${message}` : '';
  const approvalText = guardianPending
    ? ' Their parent or guardian must approve the request before lesson details can be shared.'
    : '';
  try {
    await sendBrevoEmail({
      to: email,
      subject: `${learnerName} sent you a tutor request on Idilewa`,
      text: `${learnerName} asked to connect with you${focus} on Idilewa.${noteText}${approvalText} Open your tutor dashboard to review the request: ${dashboardUrl}`,
      html: `<!doctype html><html lang="en"><meta charset="utf-8"><title>Idilewa tutor request</title><body style="margin:0;background:#f3f6f1;color:#20372b;font:16px/1.6 'Nunito',sans-serif"><main style="max-width:600px;margin:32px auto;background:#fff;padding:32px;border:1px solid #e4ebe2;border-radius:18px"><p style="color:#28734d;font-weight:bold;letter-spacing:1px">IDÍLẸ́WÀ · TUTOR REQUEST</p><h1 style="color:#173f32;font-size:24px">You have a new tutor request</h1><p><strong>${escapeEmailHtml(learnerName)}</strong> asked to connect with you${focus ? ` for <strong>${escapeEmailHtml(educator.teaching_focus)}</strong>` : ''} on Idilewa.</p>${message ? `<p style="background:#f4f8f4;border-radius:12px;padding:12px 14px">“${escapeEmailHtml(message)}”</p>` : ''}${guardianPending ? '<p>Their parent or guardian must approve the request before lesson details can be shared.</p>' : ''}<p><a href="${escapeEmailHtml(dashboardUrl)}" style="display:inline-block;background:#087744;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:bold">Open your tutor dashboard</a></p><p style="font-size:13px;color:#718076">A notification is also waiting in your tutor dashboard.</p><p style="font-size:13px;color:#718076">With care,<br><strong>The Idilewa team</strong></p></main></body></html>`,
    });
    return true;
  } catch (error) {
    console.error(`[dashboard/child] Tutor request email to ${tutorName} could not be sent.`, error);
    return false;
  }
}

async function requestTutor(admin, profile, res, body) {
  const educatorId = typeof body.educatorId === 'string' ? body.educatorId.trim() : '';
  if (!UUID_PATTERN.test(educatorId)) {
    throw new GuardianConsentError(400, 'Choose a tutor from the directory.');
  }
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 500) : '';

  await enforceGuardianRateLimit(admin, normalizeEmail(profile.email || profile.id), 'learner_tutor_request', 5, 900);

  const { data: educator, error: educatorError } = await admin
    .from('profiles')
    .select('id,name,role,email,teaching_focus,tutor_directory_listed')
    .eq('id', educatorId)
    .maybeSingle();
  if (educatorError) throw new GuardianConsentError(503, 'That tutor could not be checked.');
  if (!educator || !TUTOR_ROLES.has(educator.role) || educator.tutor_directory_listed !== true) {
    throw new GuardianConsentError(404, 'That tutor is not available for new requests.');
  }

  const { data: existing, error: existingError } = await admin
    .from('educator_connection_requests')
    .select('id,status')
    .eq('child_id', profile.id)
    .eq('educator_id', educatorId)
    .in('status', OPEN_STATUSES)
    .maybeSingle();
  if (existingError) throw new GuardianConsentError(503, 'Your existing requests could not be checked.');
  if (existing) {
    throw new GuardianConsentError(409, existing.status === 'approved'
      ? 'You are already connected with this tutor.'
      : 'You already have a request open with this tutor.');
  }

  const category = categoryForRole(profile.role);
  if (category === 'adult') {
    const { data: direct, error: directError } = await admin
      .from('educator_connection_requests')
      .insert({
        educator_id: educatorId,
        child_id: profile.id,
        guardian_request_id: null,
        approval_token_hash: null,
        status: 'pending',
        expires_at: new Date(Date.now() + REQUEST_LIFETIME_MS).toISOString(),
        decided_at: null,
        initiated_by: 'learner',
        learner_message: message || null,
        guardian_email: null,
        guardian_token_hash: null,
      })
      .select('id')
      .maybeSingle();
    if (directError) {
      if (directError.code === '23505') {
        throw new GuardianConsentError(409, 'You already have a request open with this tutor.');
      }
      throw new GuardianConsentError(503, 'Your request could not be saved.');
    }
    await notifyTutorOfLearnerRequest(educator, profile, message, false);
    return sendApiJson(res, 201, {
      status: 'pending',
      requestId: direct?.id || null,
      message: `Request sent to ${educator.name || 'your tutor'}. They have been emailed and notified in their tutor dashboard, and can accept or decline it.`,
    });
  }

  const { data: guardian, error: guardianError } = await admin
    .from('guardian_access_requests')
    .select('parent_email')
    .eq('claimed_by', profile.id)
    .eq('status', 'used')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (guardianError) throw new GuardianConsentError(503, 'Your guardian link could not be checked.');
  if (!guardian?.parent_email) {
    throw new GuardianConsentError(409, 'A parent or guardian must approve tutor requests for this account. Ask your guardian to link your account first.');
  }
  const guardianEmail = normalizeEmail(guardian.parent_email);

  const approvalToken = randomBytes(32).toString('hex');
  const { data: created, error: insertError } = await admin
    .from('educator_connection_requests')
    .insert({
      educator_id: educatorId,
      child_id: profile.id,
      guardian_request_id: null,
      approval_token_hash: null,
      status: 'pending_guardian',
      expires_at: new Date(Date.now() + REQUEST_LIFETIME_MS).toISOString(),
      decided_at: null,
      initiated_by: 'learner',
      learner_message: message || null,
      guardian_email: guardianEmail,
      guardian_token_hash: hashGuardianValue(approvalToken),
    })
    .select('id')
    .maybeSingle();
  if (insertError) {
    if (insertError.code === '23505') {
      throw new GuardianConsentError(409, 'You already have a request open with this tutor.');
    }
    throw new GuardianConsentError(503, 'Your request could not be saved.');
  }

  const approvalUrl = `${getProductionOrigin()}/guardian-connection.html?token=${approvalToken}`;
  try {
    await sendGuardianEmail({
      to: guardianEmail,
      subject: `${profile.name || 'Your learner'} asked to connect with ${educator.name || 'a tutor'}`,
      text: `${profile.name || 'Your learner'} asked to connect with ${educator.name || 'a tutor'} on Idilewa.${message ? ` Their note: ${message}` : ''} Approve or decline here: ${approvalUrl} This link expires in 14 days.`,
      html: `<!doctype html><html lang="en"><meta charset="utf-8"><title>Idilewa guardian approval</title><body style="margin:0;background:#f3f6f1;color:#20372b;font:16px/1.6 'Nunito',sans-serif"><main style="max-width:600px;margin:32px auto;background:#fff;padding:32px;border:1px solid #e4ebe2;border-radius:18px"><p style="color:#28734d;font-weight:bold;letter-spacing:1px">IDÍLẸ́WÀ · GUARDIAN APPROVAL</p><h1 style="color:#173f32;font-size:24px">A tutor request needs your decision</h1><p><strong>${escapeEmailHtml(profile.name || 'Your learner')}</strong> asked to connect with <strong>${escapeEmailHtml(educator.name || 'a tutor')}</strong>${educator.teaching_focus ? ` (${escapeEmailHtml(educator.teaching_focus)})` : ''}.</p>${message ? `<p style="background:#f4f8f4;border-radius:12px;padding:12px 14px">“${escapeEmailHtml(message)}”</p>` : ''}<p>No tutor can see this request until you approve it.</p><p><a href="${escapeEmailHtml(approvalUrl)}" style="display:inline-block;background:#087744;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:bold">Review the request</a></p><p style="font-size:13px;color:#718076">This link expires in 14 days. If you did not expect it, you can ignore this email.</p><p style="font-size:13px;color:#718076">With care,<br><strong>The Idilewa team</strong></p></main></body></html>`,
    });
  } catch {
    await admin.from('educator_connection_requests').delete().eq('id', created?.id || '').eq('status', 'pending_guardian');
    throw new GuardianConsentError(503, 'We could not reach your guardian just now. Please try again later.');
  }
  await admin
    .from('educator_connection_requests')
    .update({ guardian_notified_at: new Date().toISOString() })
    .eq('id', created?.id || '');
  await notifyTutorOfLearnerRequest(educator, profile, message, true);

  return sendApiJson(res, 202, {
    message: `Request sent to your guardian. ${educator.name || 'Your tutor'} has also been emailed and notified in their tutor dashboard; they can reply once approved.`,
  });
}

async function guardianEmailFor(admin, profile) {
  const { data, error } = await admin
    .from('guardian_access_requests')
    .select('parent_email')
    .eq('claimed_by', profile.id)
    .eq('status', 'used')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new GuardianConsentError(503, 'Your guardian link could not be checked.');
  return normalizeEmail(data?.parent_email || '');
}

async function bookLesson(admin, profile, res, body) {
  const category = categoryForRole(profile.role);
  if (!category) throw new GuardianConsentError(403, 'Only learner accounts can book lessons.');

  const normalized = normalizeBooking(body.booking || body);
  if (!normalized.ok) {
    return sendApiJson(res, 422, { error: 'That booking needs a few changes.', fields: normalized.errors });
  }

  const educatorId = typeof body.educatorId === 'string' ? body.educatorId.trim() : '';
  if (!UUID_PATTERN.test(educatorId)) throw new GuardianConsentError(400, 'Choose one of your approved tutors.');

  const { data: connection, error: connectionError } = await admin
    .from('educator_connection_requests')
    .select('id,status')
    .eq('child_id', profile.id)
    .eq('educator_id', educatorId)
    .eq('status', 'approved')
    .maybeSingle();
  if (connectionError) throw new GuardianConsentError(503, 'Your tutors could not be checked.');
  if (!connection) throw new GuardianConsentError(403, 'You can book lessons with approved tutors only.');

  await enforceGuardianRateLimit(admin, normalizeEmail(profile.email || profile.id), 'lesson_booking', 10, 900);

  const status = bookingStatusFor(category);
  const guardianEmail = category === 'child' ? await guardianEmailFor(admin, profile) : '';
  if (category === 'child' && !guardianEmail) {
    throw new GuardianConsentError(409, 'A parent or guardian must link your account before you can book a lesson.');
  }

  const approvalToken = category === 'child' ? randomBytes(32).toString('hex') : null;
  const { data: created, error: insertError } = await admin
    .from('lesson_bookings')
    .insert({
      learner_id: profile.id,
      educator_id: educatorId,
      connection_request_id: connection.id,
      subject: normalized.value.subject,
      objective: normalized.value.objective || null,
      starts_at: normalized.value.startsAt,
      duration_minutes: normalized.value.durationMinutes,
      status,
      guardian_email: guardianEmail || null,
      guardian_token_hash: approvalToken ? hashGuardianValue(approvalToken) : null,
      decided_at: null,
      decided_by: null,
    })
    .select('id,status,starts_at,duration_minutes')
    .maybeSingle();

  if (insertError) {
    if (isMissingTable(insertError)) {
      throw new GuardianConsentError(503, 'Lesson booking is not switched on yet. Please try again later.');
    }
    if (insertError.code === '23505') {
      throw new GuardianConsentError(409, 'You already have a booking at that time with this tutor.');
    }
    throw new GuardianConsentError(503, 'Your booking could not be saved.');
  }

  if (category === 'child') {
    const approvalUrl = `${getProductionOrigin()}/guardian-connection.html?token=${approvalToken}`;
    try {
      await sendGuardianEmail({
        to: guardianEmail,
        subject: `${profile.name || 'Your learner'} asked to book a lesson`,
        text: `${profile.name || 'Your learner'} asked to book a ${normalized.value.durationMinutes} minute lesson on ${normalized.value.startsAt}.${normalized.value.objective ? ` Objective: ${normalized.value.objective}` : ''} Approve or decline here: ${approvalUrl} This link expires in 14 days.`,
        html: `<!doctype html><html lang="en"><meta charset="utf-8"><title>Idilewa lesson approval</title><body style="margin:0;background:#f3f6f1;color:#20372b;font:16px/1.6 'Nunito',sans-serif"><main style="max-width:600px;margin:32px auto;background:#fff;padding:32px;border:1px solid #e4ebe2;border-radius:18px"><p style="color:#28734d;font-weight:bold;letter-spacing:1px">IDÍLẸ́WÀ · LESSON APPROVAL</p><h1 style="color:#173f32;font-size:24px">A lesson booking needs your decision</h1><p><strong>${escapeEmailHtml(profile.name || 'Your learner')}</strong> asked to book a ${normalized.value.durationMinutes} minute <strong>${escapeEmailHtml(normalized.value.subject)}</strong> lesson on ${escapeEmailHtml(normalized.value.startsAt)}.</p>${normalized.value.objective ? `<p style="background:#f4f8f4;border-radius:12px;padding:12px 14px">“${escapeEmailHtml(normalized.value.objective)}”</p>` : ''}<p>No tutor sees this booking until you approve it.</p><p><a href="${escapeEmailHtml(approvalUrl)}" style="display:inline-block;background:#087744;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:bold">Review the booking</a></p><p style="font-size:13px;color:#718076">This link expires in 14 days. If you did not expect it, you can ignore this email.</p><p style="font-size:13px;color:#718076">With care,<br><strong>The Idilewa team</strong></p></main></body></html>`,
      });
    } catch {
      await admin.from('lesson_bookings').delete().eq('id', created?.id || '');
      throw new GuardianConsentError(503, 'We could not reach your guardian just now. Please try again later.');
    }
    await admin
      .from('lesson_bookings')
      .update({ guardian_notified_at: new Date().toISOString() })
      .eq('id', created?.id || '');
    return sendApiJson(res, 202, {
      booking: { id: created?.id, status: 'pending_guardian' },
      message: 'Sent to your guardian. The tutor sees the booking once your guardian approves it.',
    });
  }

  return sendApiJson(res, 201, {
    booking: { id: created?.id, status: 'pending_tutor' },
    message: 'Booking sent to your tutor. They confirm or decline it, then it appears under My Lessons.',
  });
}

async function sendMessage(admin, profile, res, body) {
  const category = categoryForRole(profile.role);
  if (!category) throw new GuardianConsentError(403, 'Only learner accounts can message tutors.');

  const normalized = normalizeMessage(body.message || body);
  if (!normalized.ok) {
    return sendApiJson(res, 422, { error: 'That message needs a few changes.', fields: normalized.errors });
  }

  const educatorId = typeof body.educatorId === 'string' ? body.educatorId.trim() : '';
  if (!UUID_PATTERN.test(educatorId)) throw new GuardianConsentError(400, 'Choose one of your approved tutors.');

  const { data: connection, error: connectionError } = await admin
    .from('educator_connection_requests')
    .select('id,status')
    .eq('child_id', profile.id)
    .eq('educator_id', educatorId)
    .eq('status', 'approved')
    .maybeSingle();
  if (connectionError) throw new GuardianConsentError(503, 'Your tutors could not be checked.');
  if (!connection) throw new GuardianConsentError(403, 'You can message approved tutors only.');

  await enforceGuardianRateLimit(admin, normalizeEmail(profile.email || profile.id), 'tutor_message', 20, 900);

  const status = messageStatusFor(category);
  const guardianEmail = category === 'child' ? await guardianEmailFor(admin, profile) : '';
  if (category === 'child' && !guardianEmail) {
    throw new GuardianConsentError(409, 'A parent or guardian must link your account before you can message a tutor.');
  }

  const approvalToken = category === 'child' ? randomBytes(32).toString('hex') : null;
  const { data: created, error: insertError } = await admin
    .from('tutor_messages')
    .insert({
      learner_id: profile.id,
      educator_id: educatorId,
      connection_request_id: connection.id,
      topic: normalized.value.topic,
      body: normalized.value.body,
      status,
      guardian_email: guardianEmail || null,
      guardian_token_hash: approvalToken ? hashGuardianValue(approvalToken) : null,
    })
    .select('id,status')
    .maybeSingle();

  if (insertError) {
    if (isMissingTable(insertError)) {
      throw new GuardianConsentError(503, 'Tutor messaging is not switched on yet. Please try again later.');
    }
    throw new GuardianConsentError(503, 'Your message could not be sent.');
  }

  if (category === 'child') {
    const approvalUrl = `${getProductionOrigin()}/guardian-connection.html?token=${approvalToken}`;
    try {
      await sendGuardianEmail({
        to: guardianEmail,
        subject: `${profile.name || 'Your learner'} wrote a message to a tutor`,
        text: `${profile.name || 'Your learner'} wrote this to a tutor: "${normalized.value.body}" Approve or decline here: ${approvalUrl} This link expires in 14 days.`,
        html: `<!doctype html><html lang="en"><meta charset="utf-8"><title>Idilewa message approval</title><body style="margin:0;background:#f3f6f1;color:#20372b;font:16px/1.6 'Nunito',sans-serif"><main style="max-width:600px;margin:32px auto;background:#fff;padding:32px;border:1px solid #e4ebe2;border-radius:18px"><p style="color:#28734d;font-weight:bold;letter-spacing:1px">IDÍLẸ́WÀ · MESSAGE APPROVAL</p><h1 style="color:#173f32;font-size:24px">A message needs your decision</h1><p><strong>${escapeEmailHtml(profile.name || 'Your learner')}</strong> wrote a message about <strong>${escapeEmailHtml(normalized.value.topic)}</strong>.</p><p style="background:#f4f8f4;border-radius:12px;padding:12px 14px">“${escapeEmailHtml(normalized.value.body)}”</p><p>Your tutor cannot read this until you approve it.</p><p><a href="${escapeEmailHtml(approvalUrl)}" style="display:inline-block;background:#087744;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:bold">Review the message</a></p><p style="font-size:13px;color:#718076">This link expires in 14 days. If you did not expect it, you can ignore this email.</p><p style="font-size:13px;color:#718076">With care,<br><strong>The Idilewa team</strong></p></main></body></html>`,
      });
    } catch {
      await admin.from('tutor_messages').delete().eq('id', created?.id || '');
      throw new GuardianConsentError(503, 'We could not reach your guardian just now. Please try again later.');
    }
    await admin
      .from('tutor_messages')
      .update({ guardian_notified_at: new Date().toISOString() })
      .eq('id', created?.id || '');
    return sendApiJson(res, 202, {
      message: { id: created?.id, status: 'pending_guardian' },
      notice: 'Sent to your guardian. Your tutor reads it once your guardian approves it.',
    });
  }

  return sendApiJson(res, 201, {
    message: { id: created?.id, status: 'sent' },
    notice: 'Message sent to your tutor.',
  });
}

async function findParentProfile(admin, guardianEmail) {
  if (!guardianEmail) return null;
  try {
    const { data } = await admin
      .from('profiles')
      .select('id,name,email,avatar_url,profile_avatar_path,role')
      .ilike('email', guardianEmail)
      .eq('role', 'parent')
      .limit(1)
      .maybeSingle();
    return data && data.role === 'parent' ? data : null;
  } catch {
    return null;
  }
}

async function readFamilyChat(admin, profile, parentProfile) {
  let messages = [];
  let available = true;
  try {
    const sentQuery = admin
      .from('tutor_messages')
      .select('id,body,created_at')
      .eq('learner_id', profile.id)
      .is('connection_request_id', null)
      .eq('topic', 'other')
      .order('created_at', { ascending: true })
      .limit(50);
    if (parentProfile) sentQuery.eq('educator_id', parentProfile.id);
    const queries = [sentQuery];
    if (parentProfile) {
      queries.push(admin
        .from('tutor_messages')
        .select('id,body,created_at')
        .eq('learner_id', parentProfile.id)
        .eq('educator_id', profile.id)
        .is('connection_request_id', null)
        .eq('topic', 'other')
        .order('created_at', { ascending: true })
        .limit(50));
    }
    const results = await Promise.all(queries);
    if (results.some((result) => result.error)) {
      available = false;
    } else {
      const sentRows = results[0]?.data || [];
      const receivedRows = results[1]?.data || [];
      messages = [
        ...sentRows.map((row) => ({ id: row.id, from: 'me', body: row.body, createdAt: row.created_at })),
        ...receivedRows.map((row) => ({ id: row.id, from: 'guardian', body: row.body, createdAt: row.created_at })),
      ].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    }
  } catch {
    available = false;
  }
  return { available, messages };
}

async function sendFamilyMessage(admin, profile, res, body) {
  const text = typeof body.body === 'string'
    ? body.body.trim()
    : typeof body.message === 'string' ? body.message.trim() : '';
  if (!text || text.length > 500) {
    throw new GuardianConsentError(422, 'Write a short message between 1 and 500 characters.');
  }
  const guardianEmail = await guardianEmailFor(admin, profile);
  if (!guardianEmail) {
    throw new GuardianConsentError(409, 'A parent or guardian must be linked before you can chat.');
  }
  await enforceGuardianRateLimit(admin, normalizeEmail(profile.email || profile.id), 'family_message', 30, 900);
  const parentProfile = await findParentProfile(admin, guardianEmail);
  if (!parentProfile) {
    throw new GuardianConsentError(409, 'Your parent’s account could not be found. Ask your guardian to check it.');
  }
  const { data: created, error } = await admin
    .from('tutor_messages')
    .insert({
      learner_id: profile.id,
      educator_id: parentProfile.id,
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
    if (isMissingTable(error)) {
      throw new GuardianConsentError(503, 'Family chat is not switched on yet. Please try again later.');
    }
    throw new GuardianConsentError(503, 'Your message could not be sent.');
  }
  return sendApiJson(res, 201, {
    message: {
      id: created?.id || null,
      from: 'me',
      body: created?.body || text,
      createdAt: created?.created_at || new Date().toISOString(),
    },
    notice: 'Message sent to your parent.',
  });
}

async function requestAccountDeletion(admin, profile, res) {
  const category = categoryForRole(profile.role);
  if (category !== 'child') {
    throw new GuardianConsentError(400, 'Use the account deletion page for an adult account.');
  }
  const guardianEmail = await guardianEmailFor(admin, profile);
  if (!guardianEmail) {
    throw new GuardianConsentError(409, 'A parent or guardian must be linked to delete this account. Contact Idilewa support.');
  }
  await enforceGuardianRateLimit(admin, normalizeEmail(profile.email || profile.id), 'account_deletion_request', 3, 3600);
  const metadata = await readLearnerMetadata(admin, profile.id);
  const requestedAt = new Date().toISOString();
  try {
    await sendGuardianEmail({
      to: guardianEmail,
      subject: `${profile.name || 'Your learner'} asked to delete their Idilewa account`,
      text: `${profile.name || 'Your learner'} asked for their Idilewa account to be deleted. Open your family dashboard to delete or withdraw this child profile, or contact Idilewa support if you need help.`,
      html: `<!doctype html><html lang="en"><meta charset="utf-8"><title>Idilewa account deletion request</title><body style="margin:0;background:#f3f6f1;color:#20372b;font:16px/1.6 'Nunito',sans-serif"><main style="max-width:600px;margin:32px auto;background:#fff;padding:32px;border:1px solid #e4ebe2;border-radius:18px"><p style="color:#28734d;font-weight:bold;letter-spacing:1px">IDÍLẸ́WÀ · ACCOUNT DELETION REQUEST</p><h1 style="color:#173f32;font-size:24px">Your learner asked to delete their account</h1><p><strong>${escapeEmailHtml(profile.name || 'Your learner')}</strong> asked for their Idilewa account to be deleted.</p><p>No child account is deleted without a parent or guardian. Open your family dashboard to delete or withdraw this child profile, or contact Idilewa support if you need help.</p><p style="font-size:13px;color:#718076">With care,<br><strong>The Idilewa team</strong></p></main></body></html>`,
    });
  } catch {
    throw new GuardianConsentError(503, 'We could not reach your guardian just now. Please try again later.');
  }
  const { error } = await admin.auth.admin.updateUserById(profile.id, {
    user_metadata: { ...metadata, accountDeletionRequestedAt: requestedAt },
  });
  if (error) throw new GuardianConsentError(503, 'Your request could not be saved. Please try again later.');
  return sendApiJson(res, 202, {
    requestedAt,
    message: 'Your request was sent to your parent or guardian. They can delete the profile from the family dashboard.',
  });
}

const DEFAULT_LEARNER_PREFERENCES = {
  lessonReminders: true,
  tutorMessages: true,
  parentMessages: true,
  weeklySummary: false,
};

function normalizeLearnerPreferences(value) {
  const source = value && typeof value === 'object' ? value : {};
  const result = {};
  for (const key of Object.keys(DEFAULT_LEARNER_PREFERENCES)) {
    result[key] = typeof source[key] === 'boolean' ? source[key] : DEFAULT_LEARNER_PREFERENCES[key];
  }
  return result;
}

async function saveLearnerPreferences(admin, profile, res, body) {
  const preferences = normalizeLearnerPreferences(body.preferences || body);
  const metadata = await readLearnerMetadata(admin, profile.id);
  const { error } = await admin.auth.admin.updateUserById(profile.id, {
    user_metadata: { ...metadata, learnerPreferences: preferences },
  });
  if (error) throw new GuardianConsentError(503, 'Your preferences could not be saved.');
  return sendApiJson(res, 200, {
    preferences,
    message: 'Your preferences were saved to your account.',
  });
}

async function readLearnerMetadata(admin, userId) {
  try {
    const { data } = await admin.auth.admin.getUserById(userId);
    return data?.user?.user_metadata || {};
  } catch {
    return {};
  }
}

const LEARNER_AVATAR_BUCKET = 'tutor-profile-media';
const LEARNER_AVATAR_TYPES = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/jpg': 'jpg' };
const LEARNER_AVATAR_MAX_BYTES = 2 * 1024 * 1024;

function learnerAvatarPathPattern(userId) {
  const safeId = String(userId || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${safeId}/avatar/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.](webp|jpg)$`, 'i');
}

// The browser uploads the prepared headshot straight to a short-lived signed
// link, so the photo never passes through the small JSON request body.
async function createLearnerAvatarUploadUrl(admin, profile, res, body) {
  const contentType = typeof body.contentType === 'string' ? body.contentType.trim().toLowerCase() : '';
  const extension = LEARNER_AVATAR_TYPES[contentType];
  if (!extension) throw new GuardianConsentError(400, 'Choose a JPG, PNG or WebP headshot.');
  const size = Number(body.size);
  if (!Number.isFinite(size) || size < 1 || size > LEARNER_AVATAR_MAX_BYTES) {
    throw new GuardianConsentError(400, 'Choose a headshot smaller than 2 MB.');
  }
  const path = `${profile.id}/avatar/${randomUUID()}.${extension}`;
  const { data, error } = await admin.storage
    .from(LEARNER_AVATAR_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data?.token) {
    throw new GuardianConsentError(503, 'The photo upload link could not be created. Try again in a moment.');
  }
  return sendApiJson(res, 200, {
    path: data.path || path,
    token: data.token,
    bucket: LEARNER_AVATAR_BUCKET,
  });
}

async function saveLearnerAvatar(admin, profile, res, body) {
  const path = typeof body.path === 'string' ? body.path.trim() : '';
  if (!learnerAvatarPathPattern(profile.id).test(path)) {
    throw new GuardianConsentError(400, 'That photo could not be saved. Try again.');
  }
  const previousPath = typeof profile.profile_avatar_path === 'string' ? profile.profile_avatar_path : '';
  const { data, error } = await admin
    .from('profiles')
    .update({ profile_avatar_path: path })
    .eq('id', profile.id)
    .select('id,profile_avatar_path,avatar_url')
    .maybeSingle();
  if (error) throw new GuardianConsentError(503, 'Your photo could not be saved. Try again.');
  if (!data) throw new GuardianConsentError(403, 'Only the signed-in learner can change this photo.');
  if (previousPath && previousPath !== path && learnerAvatarPathPattern(profile.id).test(previousPath)) {
    try {
      await admin.storage.from(LEARNER_AVATAR_BUCKET).remove([previousPath]);
    } catch {
      // The new photo is saved even if the old file cannot be removed.
    }
  }
  const signed = await signProfileAvatars(admin, [data]);
  return sendApiJson(res, 200, {
    avatarUrl: avatarUrlFor(data, signed) || '',
    message: 'Your headshot is saved.',
  });
}

async function saveLearnerProfile(admin, profile, res, body) {
  const normalized = normalizeLearnerProfile(body.profile || body);
  if (!normalized.ok) {
    return sendApiJson(res, 422, { error: 'A few details are still needed.', fields: normalized.errors });
  }
  const metadata = await readLearnerMetadata(admin, profile.id);
  const { error } = await admin.auth.admin.updateUserById(profile.id, {
    user_metadata: {
      ...metadata,
      learnerProfile: { ...normalized.value, updatedAt: new Date().toISOString() },
    },
  });
  if (error) throw new GuardianConsentError(503, 'Your learning profile could not be saved.');
  return sendApiJson(res, 200, {
    learnerProfile: describeProfile(normalized.value),
    message: 'Your learning profile is saved. Your dashboard now follows it.',
  });
}

async function switchLearnerProfile(admin, profile, res, body) {
  const targetId = typeof body.profileId === 'string' ? body.profileId.trim() : '';
  if (!UUID_PATTERN.test(targetId)) throw new GuardianConsentError(400, 'Choose a learner profile.');
  if (targetId === profile.id) {
    return sendApiJson(res, 200, { activeProfileId: profile.id, switched: false });
  }
  const { data: target, error } = await admin
    .from('profiles')
    .select('id,name,role')
    .eq('id', targetId)
    .maybeSingle();
  if (error) throw new GuardianConsentError(503, 'That learner profile could not be checked.');
  if (!target) throw new GuardianConsentError(404, 'That learner profile is not available.');
  if (!canSwitchTo({ actorRole: profile.role, targetCategory: categoryForRole(target.role), linked: false })) {
    throw new GuardianConsentError(403, 'You are not allowed to open that learner profile.');
  }
  return sendApiJson(res, 200, { activeProfileId: target.id, switched: true });
}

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
    const { admin, user, profile } = await requireAuthenticatedProfile(req, ['child', 'adult']);
    await assertChildProfileActive(admin, user);

    if (req.method === 'GET') {
      await recordRecentSignIn(admin, user, profile, req);
      await recordActivityEvent(admin, {
        actorId: user.id,
        actorRole: profile.role,
        eventType: profile.role === 'adult' ? 'adult.dashboard_view' : 'child.dashboard_view',
        entityType: 'dashboard',
        entityId: profile.id,
        route: '/api/dashboard/child',
        source: 'server',
        metadata: { category: profile.role },
      }, req);
    }

    if (req.method === 'POST') {
      const body = readJsonBody(req);
      if (body.action === 'request-tutor') {
        return await requestTutor(admin, profile, res, body);
      }
      if (body.action === 'book-lesson') {
        return await bookLesson(admin, profile, res, body);
      }
      if (body.action === 'send-message') {
        return await sendMessage(admin, profile, res, body);
      }
      if (body.action === 'save-profile') {
        return await saveLearnerProfile(admin, profile, res, body);
      }
      if (body.action === 'switch-profile') {
        return await switchLearnerProfile(admin, profile, res, body);
      }
      if (body.action === 'send-family-message') {
        return await sendFamilyMessage(admin, profile, res, body);
      }
      if (body.action === 'request-account-deletion') {
        return await requestAccountDeletion(admin, profile, res);
      }
      if (body.action === 'save-preferences') {
        return await saveLearnerPreferences(admin, profile, res, body);
      }
      if (body.action === 'avatar-upload-url') {
        return await createLearnerAvatarUploadUrl(admin, profile, res, body);
      }
      if (body.action === 'save-avatar') {
        return await saveLearnerAvatar(admin, profile, res, body);
      }
      throw new GuardianConsentError(400, 'Unknown action.');
    }

    // Everything here needs only the signed-in learner, so every query runs in
    // one parallel round instead of several round trips in a row. The profile
    // active check runs alongside them and is awaited before any data is sent.
    const activeCheck = assertChildProfileActive(admin, user);
    const [
      { data: meetingRows, error: meetingError },
      { data: connectionRows, error: connectionError },
      { data: progressRows, error: progressError },
      { data: codeRows, error: codeError },
      { data: voiceRows, error: voiceError },
      { data: guardianRow, error: guardianError },
      { data: directoryRows, error: directoryError },
      bookingResult,
      feedbackResult,
      messageResult,
    ] = await Promise.all([
      admin
        .from('educator_zoom_meetings')
        .select('id,zoom_meeting_id,join_url,meeting_password,start_at,duration_minutes,topic,details,learner_name,created_at,started_at,ended_at,start_notified_at,end_notified_at')
        .eq('child_id', profile.id)
        .order('start_at', { ascending: false })
        .limit(25),
      admin
        .from('educator_connection_requests')
        .select('id,educator_id,status,created_at,decided_at,initiated_by,learner_message')
        .eq('child_id', profile.id)
        .in('status', ['pending_guardian', 'pending', 'approved', 'declined', 'withdrawn', 'expired'])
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
      admin
        .from('profiles')
        .select('id,name,bio,teaching_focus,teaching_language,profile_avatar_path,avatar_url,tutor_directory_listed')
        .in('role', ['educator', 'tutor'])
        .eq('tutor_directory_listed', true)
        .neq('id', profile.id)
        .order('name', { ascending: true })
        .limit(200),
      admin
        .from('lesson_bookings')
        .select('id,educator_id,subject,objective,starts_at,duration_minutes,status,decided_at,created_at,meeting_id')
        .eq('learner_id', profile.id)
        .in('status', VISIBLE_STATUSES)
        .order('starts_at', { ascending: false })
        .limit(50),
      admin
        .from('lesson_feedback')
        .select('id,meeting_id,educator_id,attendance,summary,next_steps,homework_title,homework_body,homework_due,created_at')
        .eq('learner_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('tutor_messages')
        .select('id,educator_id,topic,body,status,created_at')
        .eq('learner_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    await activeCheck;
    if (meetingError || connectionError || progressError || codeError || voiceError || guardianError || directoryError) {
      throw new GuardianConsentError(503, 'Your learning dashboard could not be loaded.');
    }
    // The authenticated user record already carries the stored metadata, so a
    // second admin user lookup is not needed.
    const metadata = user.user_metadata || {};

    let bookingRows = [];
    let bookingAvailable = true;
    if (bookingResult.error) {
      if (!isMissingTable(bookingResult.error)) throw new GuardianConsentError(503, 'Your bookings could not be loaded.');
      bookingAvailable = false;
    } else {
      bookingRows = bookingResult.data || [];
    }

    let feedbackRows = [];
    let feedbackAvailable = true;
    if (feedbackResult.error) {
      if (!isMissingTable(feedbackResult.error)) throw new GuardianConsentError(503, 'Your lesson feedback could not be loaded.');
      feedbackAvailable = false;
    } else {
      feedbackRows = feedbackResult.data || [];
    }

    let messageRows = [];
    let messagesAvailable = true;
    if (messageResult.error) {
      if (!isMissingTable(messageResult.error)) throw new GuardianConsentError(503, 'Your messages could not be loaded.');
      messagesAvailable = false;
    } else {
      messageRows = messageResult.data || [];
    }

    const connections = connectionRows || [];
    const educatorIds = [...new Set(connections.map((row) => row.educator_id).filter(Boolean))];
    const guardianManaged = Boolean(guardianRow?.parent_email);
    const guardianEmail = guardianManaged ? normalizeEmail(guardianRow.parent_email || '') : '';
    const tutorIdsForStatus = [...new Set([
      ...educatorIds,
      ...(directoryRows || []).map((tutor) => tutor.id),
    ].filter(Boolean))];
    const [educatorResult, parentProfile, verification] = await Promise.all([
      educatorIds.length
        ? admin
          .from('profiles')
          .select('id,name,bio,teaching_focus,teaching_language,profile_avatar_path,avatar_url,role')
          .in('id', educatorIds)
        : Promise.resolve({ data: [], error: null }),
      findParentProfile(admin, guardianEmail),
      // Badge checks read one small private file per tutor. A short cache keeps
      // repeated dashboard loads fast; recording a verification change clears it.
      verificationStatusMap(admin, tutorIdsForStatus, { cacheMs: 60_000 }),
    ]);
    if (educatorResult.error) throw new GuardianConsentError(503, 'Your tutors could not be loaded.');
    const educators = (educatorResult.data || []).filter((educator) => TUTOR_ROLES.has(educator.role));
    const [familyChat, signedAvatars] = await Promise.all([
      readFamilyChat(admin, profile, parentProfile),
      signProfileAvatars(admin, [profile, ...educators, ...(directoryRows || []), ...(parentProfile ? [parentProfile] : [])]),
    ]);
    const educatorById = new Map(educators.map((educator) => [educator.id, educator]));
    const bookings = bookingRows.map((row) => mapBooking(row, educatorById));
    const messages = messageRows.map((row) => mapMessage(row, educatorById));
    const feedback = feedbackRows.map((row) => ({
      ...mapFeedback(row),
      tutorName: educatorById.get(row.educator_id)?.name || 'Your tutor',
    }));
    const homework = feedback.filter((row) => row.hasHomework);
    const bookingsByMeetingId = new Map(
      bookingRows.filter((row) => row.meeting_id).map((row) => [row.meeting_id, row]),
    );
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
          avatarUrl: avatarUrlFor(educator, signedAvatars),
          connectedAt: row.decided_at || row.created_at,
        };
      });

    const requests = connections
      .filter((row) => educatorById.has(row.educator_id))
      .map((row) => ({
        id: row.id,
        tutorId: row.educator_id,
        tutor: educatorById.get(row.educator_id).name || 'Tutor',
        status: row.status,
        requestedAt: row.created_at,
        decidedAt: row.decided_at || null,
        initiatedBy: row.initiated_by || '',
        message: row.learner_message || '',
      }));

    const connectedIds = new Set(
      connections.filter((row) => OPEN_STATUSES.includes(row.status)).map((row) => row.educator_id),
    );
    const directory = (directoryRows || [])
      .filter((tutor) => !connectedIds.has(tutor.id))
      .map((tutor) => ({
        id: tutor.id,
        name: tutor.name || 'Tutor',
        bio: tutor.bio || '',
        teachingFocus: tutor.teaching_focus || '',
        teachingLanguage: tutor.teaching_language || '',
        avatarUrl: avatarUrlFor(tutor, signedAvatars),
      }));

    const withBadge = (tutor) => ({
      ...tutor,
      registered: true,
      verified: verification.get(tutor.id)?.verified === true,
      badged: verification.get(tutor.id)?.badged === true,
    });
    // Badged tutors lead the child directory, then verified tutors, then every
    // other registered tutor in name order.
    const tutorOrder = (a, b) => Number(Boolean(b.badged)) - Number(Boolean(a.badged))
      || Number(Boolean(b.verified)) - Number(Boolean(a.verified))
      || String(a.name || '').localeCompare(String(b.name || ''));


    const category = categoryForRole(profile.role) || 'child';
    const learnerProfile = describeProfile(metadata.learnerProfile);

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
        avatarUrl: avatarUrlFor(profile, signedAvatars) || '',
        points: analytics.points,
        streak: analytics.streak,
        joinedAt: analytics.joinedAt,
        guardianManaged,
        guardianAlias: guardianRow?.learner_alias || '',
        accountDeletionRequestedAt: metadata?.accountDeletionRequestedAt || null,
        category,
      },
      guardian: {
        linked: guardianManaged,
        name: parentProfile?.name || (guardianManaged ? 'Your parent or guardian' : ''),
        email: guardianEmail,
        avatarUrl: parentProfile ? avatarUrlFor(parentProfile, signedAvatars) : '',
      },
      familyChat,
      category,
      permissions: permissionsFor(category),
      learnerProfile,
      preferences: normalizeLearnerPreferences(metadata.learnerPreferences),
      bookings,
      bookingAvailable,
      messages,
      messagesAvailable,
      feedback,
      homework,
      feedbackAvailable,
      messageTemplates: MESSAGE_TEMPLATES,
      switchable: [{ id: profile.id, name: profile.name || 'Learner', category }],
      tutors: tutors.map(withBadge).sort(tutorOrder),
      requests,
      directory: directory.map(withBadge).sort(tutorOrder),
      progress: {
        completedLessons: analytics.completedLessons,
        codingSessions: analytics.codingSessions,
        voicePractices: analytics.voicePractices,
        averageVoiceScore: analytics.averageVoiceScore,
        recentActivity: analytics.recentActivity,
        weeklyActivity: analytics.weeklyActivity,
      },
      zoomMeetings: (meetingRows || [])
        .filter((meeting) => isMeetingVisible({
          startAt: meeting?.start_at,
          durationMinutes: meeting?.duration_minutes,
          endedAt: meeting?.ended_at,
        }))
        .map((meeting) => ({
        ...mapMeeting(meeting),
        ...meetingAuthorisation({ category, meetingId: meeting.id, bookingsByMeetingId }),
      })),
    });
  } catch (error) {
    return sendApiFailure(res, error, 'dashboard/child');
  }
}
