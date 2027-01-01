import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import { sendBrevoEmail } from './brevoEmail.js';
import { lessonRoomUrl } from './lessonRoom.js';
import { recordActivityEvent } from './activityEvents.js';
import { handleRecordingEvent, isRecordingEvent } from './zoomRecordingNotices.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, body) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(statusCode).json(body);
}

function getAdminClient() {
  const supabaseUrl = process.env.SUPABASE_URL
    || process.env.SUPABASE_PUBLIC_URL
    || process.env.NEXT_PUBLIC_SUPABASE_URL
    || process.env.VITE_SUPABASE_PROJECT_URL
    || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SECRET_KEY
    || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return null;
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function notifyFamily(admin, meeting, kind) {
  const emails = [...new Set([meeting.parent_email, meeting.child_email]
    .filter((email) => EMAIL_PATTERN.test(email || '')))];
  if (!emails.length) return;
  const alreadyNotified = kind === 'started' ? meeting.start_notified_at : meeting.end_notified_at;
  if (alreadyNotified) return;

  const subject = kind === 'started'
    ? `Your Idilewa lesson has started: ${meeting.topic}`
    : `Your Idilewa lesson has ended: ${meeting.topic}`;
  const when = new Date(meeting.start_at).toLocaleString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  });
  // The room is where the lesson happens, so the notification opens the room
  // rather than a meeting link on another site.
  const roomUrl = lessonRoomUrl(meeting.id);
  const html = kind === 'started'
    ? `<p>Hello,</p><p>Your Idilewa lesson has started.</p>
       <p><strong>Lesson:</strong> ${escapeHtml(meeting.topic)}</p>
       ${meeting.learner_name ? `<p><strong>Learner:</strong> ${escapeHtml(meeting.learner_name)}</p>` : ''}
       <p><strong>Scheduled:</strong> ${escapeHtml(when)} (${meeting.duration_minutes} minutes)</p>
       ${meeting.details ? `<p><strong>Lesson details:</strong> ${escapeHtml(meeting.details)}</p>` : ''}
       ${roomUrl ? `<p><strong>Join here:</strong> <a href="${escapeHtml(roomUrl)}">${escapeHtml(roomUrl)}</a></p>` : ''}
       <p>The tutor is in the room now. Open the link above to join the lesson.</p>`
    : `<p>Hello,</p><p>Your Idilewa lesson has ended.</p>
       <p><strong>Lesson:</strong> ${escapeHtml(meeting.topic)}</p>
       ${meeting.learner_name ? `<p><strong>Learner:</strong> ${escapeHtml(meeting.learner_name)}</p>` : ''}
       <p><strong>Scheduled:</strong> ${escapeHtml(when)} (${meeting.duration_minutes} minutes)</p>
       ${meeting.details ? `<p><strong>Lesson details:</strong> ${escapeHtml(meeting.details)}</p>` : ''}
       <p>Thank you for learning with Idilewa.</p>`;
  const text = kind === 'started'
    ? `Your Idilewa lesson has started.\nLesson: ${meeting.topic}\nLearner: ${meeting.learner_name || 'Learner'}\nScheduled: ${when} (${meeting.duration_minutes} minutes)\n${roomUrl ? `Join here: ${roomUrl}\n` : ''}The tutor is in the room now. Open the link above to join the lesson.`
    : `Your Idilewa lesson has ended.\nLesson: ${meeting.topic}\nLearner: ${meeting.learner_name || 'Learner'}\nScheduled: ${when} (${meeting.duration_minutes} minutes)\nThank you for learning with Idilewa.`;

  try {
    await sendBrevoEmail({ to: emails, subject, html, text });
  } catch (error) {
    console.error(`[zoom/webhook] ${kind} notification email could not be sent.`, error);
    return;
  }

  const update = kind === 'started'
    ? { started_at: new Date().toISOString(), start_notified_at: new Date().toISOString() }
    : { ended_at: new Date().toISOString(), end_notified_at: new Date().toISOString() };
  await admin.from('educator_zoom_meetings').update(update).eq('id', meeting.id);
}

export async function zoomWebhookHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  const secret = process.env.ZOOM_WEBHOOK_SECRET_KEY?.trim()
    || process.env.ZOOM_WEBHOOK_SECRET_TOKEN?.trim();
  if (!secret) {
    return sendJson(res, 503, { error: 'Zoom webhook is not configured.' });
  }

  const rawBody = await readRawBody(req);
  const timestamp = req.headers['x-zm-request-timestamp'];
  const signature = req.headers['x-zm-signature'];
  if (typeof timestamp !== 'string' || typeof signature !== 'string') {
    return sendJson(res, 401, { error: 'Missing Zoom signature.' });
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - Number(timestamp)) > 300) {
    return sendJson(res, 401, { error: 'Stale Zoom request.' });
  }
  const message = `v0:${timestamp}:${rawBody}`;
  const expected = `v0=${crypto.createHmac('sha256', secret).update(message).digest('hex')}`;
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length
    || !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) {
    return sendJson(res, 401, { error: 'Invalid Zoom signature.' });
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body.' });
  }

  if (body?.event === 'endpoint.url_validation') {
    const plainToken = body?.payload?.plainToken;
    if (typeof plainToken !== 'string') {
      return sendJson(res, 400, { error: 'Missing Zoom validation token.' });
    }
    const encryptedToken = crypto.createHmac('sha256', secret).update(plainToken).digest('hex');
    return sendJson(res, 200, { plainToken, encryptedToken });
  }

  const admin = getAdminClient();
  if (!admin) {
    return sendJson(res, 503, { error: 'Database is not configured.' });
  }

  const zoomMeetingId = String(body?.payload?.object?.id ?? body?.payload?.object?.uuid ?? '').trim();
  if (!zoomMeetingId) {
    return sendJson(res, 200, { ok: true });
  }

  const { data: meeting } = await admin
    .from('educator_zoom_meetings')
    .select('*')
    .eq('zoom_meeting_id', zoomMeetingId)
    .maybeSingle();

  if (!meeting) {
    return sendJson(res, 200, { ok: true });
  }

  // Recording webhooks are the safeguarding trail: the meeting records itself in
  // the cloud, and every recording event lands in the admin console.
  if (isRecordingEvent(body.event)) {
    await handleRecordingEvent({
      admin,
      meeting,
      event: body.event,
      object: body?.payload?.object,
      req,
    });
    return sendJson(res, 200, { ok: true });
  }

  if (body.event === 'meeting.started' || body.event === 'meeting.ended') {
    const started = body.event === 'meeting.started';
    await notifyFamily(admin, meeting, started ? 'started' : 'ended');
    await recordActivityEvent(admin, {
      actorId: meeting.educator_id,
      actorRole: 'educator',
      eventType: started ? 'tutoring.lesson_started' : 'tutoring.lesson_ended',
      entityType: 'educator_zoom_meeting',
      entityId: meeting.id,
      route: '/api/zoom/webhook',
      source: 'webhook',
      metadata: {
        zoomMeetingId,
        durationMinutes: meeting.duration_minutes,
        scheduledAt: meeting.start_at,
      },
      dedupeKey: `zoom-${started ? 'started' : 'ended'}:${meeting.id}`,
    }, req);
  }

  return sendJson(res, 200, { ok: true });
}
