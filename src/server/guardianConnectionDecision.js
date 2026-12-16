import { BOOKING_LIFETIME_MS, isMissingTable } from './lessonBooking.js';
import {
  createGuardianAdmin,
  enforceGuardianRateLimit,
  getClientAddress,
  GuardianConsentError,
  hashGuardianValue,
  readJsonBody,
  sendGuardianJson,
} from './guardianConsent.js';

const TOKEN_PATTERN = /^[0-9a-f]{64}$/i;
const TUTOR_DECISION_MS = 7 * 24 * 60 * 60 * 1000;

function readToken(req, body) {
  const fromBody = typeof body?.token === 'string' ? body.token.trim() : '';
  if (fromBody) return fromBody;
  try {
    return new URL(req.url || '/', 'https://idilewa.local').searchParams.get('token')?.trim() || '';
  } catch {
    return '';
  }
}

async function loadRequest(admin, token) {
  if (!TOKEN_PATTERN.test(token)) {
    throw new GuardianConsentError(400, 'That approval link is not valid.');
  }
  const { data, error } = await admin
    .from('educator_connection_requests')
    .select('id,child_id,educator_id,status,learner_message,expires_at,created_at,guardian_email')
    .eq('guardian_token_hash', hashGuardianValue(token))
    .maybeSingle();
  if (error) throw new GuardianConsentError(503, 'That approval link could not be checked.');
  if (data) return data;

  // The same link format also carries lesson bookings (stage 9).
  const tokenHash = hashGuardianValue(token);
  const { data: booking, error: bookingError } = await admin
    .from('lesson_bookings')
    .select('id,learner_id,educator_id,status,subject,objective,starts_at,duration_minutes,created_at,guardian_email,meeting_id')
    .eq('guardian_token_hash', tokenHash)
    .maybeSingle();
  if (bookingError && !isMissingTable(bookingError)) {
    throw new GuardianConsentError(503, 'That approval link could not be checked.');
  }
  if (booking) {
    return {
      ...booking,
      kind: 'booking',
      expires_at: new Date(new Date(booking.created_at).getTime() + BOOKING_LIFETIME_MS).toISOString(),
      learner_message: booking.objective || '',
    };
  }
  const { data: message, error: messageError } = await admin
    .from('tutor_messages')
    .select('id,learner_id,educator_id,status,topic,body,created_at,guardian_email')
    .eq('guardian_token_hash', tokenHash)
    .maybeSingle();
  if (messageError && !isMissingTable(messageError)) {
    throw new GuardianConsentError(503, 'That approval link could not be checked.');
  }
  if (message) {
    return {
      ...message,
      kind: 'message',
      expires_at: new Date(new Date(message.created_at).getTime() + BOOKING_LIFETIME_MS).toISOString(),
      learner_message: message.body,
    };
  }
  throw new GuardianConsentError(404, 'That approval link is invalid or already used.');
}

async function describe(admin, request) {
  const learnerId = request.kind === 'booking' || request.kind === 'message' ? request.learner_id : request.child_id;
  const [{ data: learner }, { data: tutor }] = await Promise.all([
    admin.from('profiles').select('name').eq('id', learnerId).maybeSingle(),
    admin.from('profiles').select('name,teaching_focus').eq('id', request.educator_id).maybeSingle(),
  ]);
  const base = {
    learnerAlias: learner?.name || 'Your learner',
    tutorName: tutor?.name || 'A tutor',
    tutorFocus: tutor?.teaching_focus || '',
    message: request.learner_message || '',
    expiresAt: request.expires_at,
    kind: request.kind || 'connection',
  };
  if (request.kind === 'message') {
    return { ...base, messageTopic: request.topic || 'other' };
  }
  if (request.kind !== 'booking') return base;
  return {
    ...base,
    subject: request.subject || '',
    startsAt: request.starts_at,
    durationMinutes: request.duration_minutes,
    meetingInvitation: Boolean(request.meeting_id),
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return sendGuardianJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const admin = createGuardianAdmin();
    const body = req.method === 'POST' ? readJsonBody(req) : {};
    const token = readToken(req, body);
    const request = await loadRequest(admin, token);

    const clientAddress = getClientAddress(req);
    if (clientAddress) {
      await enforceGuardianRateLimit(admin, clientAddress, 'guardian_connection_ip', 20, 900);
    }

    if (req.method === 'GET') {
      if (request.status === 'pending_guardian' && new Date(request.expires_at).getTime() < Date.now()) {
        throw new GuardianConsentError(410, 'That request has expired. Ask your learner to send a new one.');
      }
      if (request.status !== 'pending_guardian') {
        return sendGuardianJson(res, 200, {
          status: request.status,
          decided: true,
          ...(await describe(admin, request)),
        });
      }
      return sendGuardianJson(res, 200, {
        status: request.status,
        decided: false,
        ...(await describe(admin, request)),
      });
    }

    const decision = typeof body.decision === 'string' ? body.decision.trim() : '';
    if (decision !== 'approve' && decision !== 'decline') {
      throw new GuardianConsentError(400, 'Choose approve or decline.');
    }
    if (request.status !== 'pending_guardian') {
      throw new GuardianConsentError(409, 'This request has already been decided.');
    }
    if (new Date(request.expires_at).getTime() < Date.now()) {
      throw new GuardianConsentError(410, 'That request has expired. Ask your learner to send a new one.');
    }

    const now = new Date();
    if (request.kind === 'message') {
      const { data: updatedMessage, error: messageUpdateError } = await admin
        .from('tutor_messages')
        .update(decision === 'approve'
          ? { status: 'sent', guardian_approved_at: now.toISOString(), guardian_token_hash: null }
          : { status: 'declined', guardian_approved_at: now.toISOString(), guardian_token_hash: null })
        .eq('id', request.id)
        .eq('status', 'pending_guardian')
        .select('id,status')
        .maybeSingle();
      if (messageUpdateError) throw new GuardianConsentError(503, 'Your decision could not be saved.');
      if (!updatedMessage) throw new GuardianConsentError(409, 'This message has already been decided.');
      return sendGuardianJson(res, 200, {
        status: updatedMessage.status,
        decided: true,
        decision,
        ...(await describe(admin, request)),
      });
    }

    if (request.kind === 'booking') {
      const bookingUpdate = decision === 'approve'
        ? {
          // A meeting invitation is already scheduled by the tutor, so guardian
          // approval authorises it outright instead of queueing for the tutor.
          status: request.meeting_id ? 'confirmed' : 'pending_tutor',
          guardian_approved_at: now.toISOString(),
          guardian_token_hash: null,
          decided_by: 'guardian',
        }
        : {
          status: 'declined',
          decided_at: now.toISOString(),
          guardian_approved_at: now.toISOString(),
          guardian_token_hash: null,
          decided_by: 'guardian',
        };
      const { data: updatedBooking, error: bookingUpdateError } = await admin
        .from('lesson_bookings')
        .update(bookingUpdate)
        .eq('id', request.id)
        .eq('status', 'pending_guardian')
        .select('id,status')
        .maybeSingle();
      if (bookingUpdateError) throw new GuardianConsentError(503, 'Your decision could not be saved.');
      if (!updatedBooking) throw new GuardianConsentError(409, 'This booking has already been decided.');
      return sendGuardianJson(res, 200, {
        status: updatedBooking.status,
        decided: true,
        decision,
        ...(await describe(admin, request)),
      });
    }

    const update = decision === 'approve'
      ? {
        status: 'pending',
        decided_at: null,
        guardian_approved_at: now.toISOString(),
        guardian_token_hash: null,
        expires_at: new Date(now.getTime() + TUTOR_DECISION_MS).toISOString(),
      }
      : {
        status: 'declined',
        decided_at: now.toISOString(),
        guardian_approved_at: now.toISOString(),
        guardian_token_hash: null,
      };

    const { data: updated, error: updateError } = await admin
      .from('educator_connection_requests')
      .update(update)
      .eq('id', request.id)
      .eq('status', 'pending_guardian')
      .select('id,status')
      .maybeSingle();
    if (updateError) throw new GuardianConsentError(503, 'Your decision could not be saved.');
    if (!updated) throw new GuardianConsentError(409, 'This request has already been decided.');

    const details = await describe(admin, request);
    return sendGuardianJson(res, 200, {
      status: updated.status,
      decided: true,
      decision,
      ...details,
    });
  } catch (error) {
    if (error instanceof GuardianConsentError) {
      return sendGuardianJson(res, error.statusCode, { error: error.message });
    }
    return sendGuardianJson(res, 500, { error: 'Guardian approval is temporarily unavailable.' });
  }
}
