import { sendBrevoEmail } from './brevoEmail.js';
import { createObserverToken, observerLinkConfigured } from './zoomObserver.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PUBLIC_ORIGIN = 'https://idilewa.com';
export const OBSERVER_LABEL = 'Safeguarding team';

/**
 * Safeguarding watches a lesson, so the notice goes to a person who is expected
 * to act on it. ADMIN_ALERT_EMAIL is the console inbox; SUPPORT_EMAIL is the
 * address the rest of the product already emails.
 */
export function adminAlertRecipients(env = process.env) {
  const addresses = [env.ADMIN_ALERT_EMAIL, env.SUPPORT_EMAIL]
    .filter((value) => typeof value === 'string')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim().toLowerCase())
    .filter((value) => EMAIL_PATTERN.test(value));
  return [...new Set(addresses)];
}

export function adminConsoleUrl(env = process.env) {
  const configured = typeof env.ADMIN_CONSOLE_URL === 'string' ? env.ADMIN_CONSOLE_URL.trim() : '';
  if (!configured) return 'https://admin.idilewa.com';
  try {
    const url = new URL(configured);
    return url.protocol === 'https:' ? url.origin : 'https://admin.idilewa.com';
  } catch {
    return 'https://admin.idilewa.com';
  }
}

/**
 * The link an admin opens to sit in on a lesson: the ordinary lesson room with a
 * signed observer token, so the meeting still happens inside idilewa.com and the
 * admin never needs a learner account.
 */
export function observerRoomUrl(room, { env = process.env, label = OBSERVER_LABEL, now } = {}) {
  if (!observerLinkConfigured(env)) return '';
  const token = createObserverToken({ room, label, secret: env, now });
  if (!token) return '';
  return `${PUBLIC_ORIGIN}/lesson-room?room=${encodeURIComponent(room)}&watch=${encodeURIComponent(token)}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function whenLabel(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'As soon as the tutor starts';
  return date.toLocaleString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  });
}

export function buildAdminLessonEmail({ meeting, observerUrl, roomUrl, consoleUrl = adminConsoleUrl() }) {
  const topic = meeting?.topic || 'Idilewa lesson';
  const learner = meeting?.learnerName || meeting?.learner_name || 'Learner';
  const when = whenLabel(meeting?.startAt || meeting?.start_at);
  const subject = `Monitoring link: ${topic}`;
  const html = `
    <p>Hello,</p>
    <p>A tutor created a live lesson. This copy goes to safeguarding, alongside the link the family received.</p>
    <p><strong>Lesson:</strong> ${escapeHtml(topic)}</p>
    <p><strong>Learner:</strong> ${escapeHtml(learner)}</p>
    <p><strong>Scheduled:</strong> ${escapeHtml(when)}${meeting?.durationMinutes ? ` (${escapeHtml(meeting.durationMinutes)} minutes)` : ''}</p>
    ${observerUrl ? `<p><strong>Join as an observer:</strong> <a href="${escapeHtml(observerUrl)}">${escapeHtml(observerUrl)}</a></p>
    <p>That link opens the lesson room on idilewa.com with your camera off and your microphone muted. You can see and hear the lesson; the room offers you no control that turns your own video on.</p>` : '<p>The observer link is not configured yet, so this copy carries no link. Add ZOOM_OBSERVER_SECRET to the deployment.</p>'}
    ${roomUrl ? `<p><strong>The link the family received:</strong> <a href="${escapeHtml(roomUrl)}">${escapeHtml(roomUrl)}</a></p>` : ''}
    <p><strong>Recording:</strong> the lesson records automatically in the cloud. A notice with the recording arrives in the admin console when Zoom finishes it.</p>
    <p><a href="${escapeHtml(consoleUrl)}">Open the admin console</a></p>
  `;
  const text = [
    'A tutor created a live lesson. This copy goes to safeguarding.',
    `Lesson: ${topic}`,
    `Learner: ${learner}`,
    `Scheduled: ${when}`,
    observerUrl
      ? `Join as an observer (camera off, microphone muted): ${observerUrl}`
      : 'The observer link is not configured yet.',
    roomUrl ? `The link the family received: ${roomUrl}` : '',
    'Recording: the lesson records automatically in the cloud and the notice arrives in the admin console.',
    `Admin console: ${consoleUrl}`,
  ].filter(Boolean).join('\n');
  return { subject, html, text };
}

export async function sendAdminLessonInvite({
  meeting,
  roomUrl = '',
  observerUrl = '',
  env = process.env,
  send = sendBrevoEmail,
} = {}) {
  const recipients = adminAlertRecipients(env);
  if (!recipients.length) return { sent: false, recipients: [], reason: 'no-admin-address' };
  const link = observerUrl || observerRoomUrl(meeting?.id, { env });
  const { subject, html, text } = buildAdminLessonEmail({ meeting, observerUrl: link, roomUrl, consoleUrl: adminConsoleUrl(env) });
  try {
    await send({ to: recipients, subject, html, text });
    return { sent: true, recipients };
  } catch (error) {
    console.error('[zoom/admin] The safeguarding copy of the lesson link could not be sent.', error);
    return { sent: false, recipients, reason: 'send-failed' };
  }
}

export function buildRecordingNoticeEmail({ meeting, notice, consoleUrl = adminConsoleUrl() }) {
  const topic = meeting?.topic || notice?.topic || 'Idilewa lesson';
  const learner = meeting?.learner_name || meeting?.learnerName || notice?.learnerName || 'Learner';
  const finished = notice?.event === 'recording.completed';
  const subject = finished
    ? `Recording ready: ${topic}`
    : `Recording started: ${topic}`;
  const link = notice?.shareUrl || notice?.playUrl || '';
  const html = `
    <p>Hello,</p>
    <p>${finished
      ? 'Zoom finished recording this lesson. The cloud recording is ready to review.'
      : 'Zoom started recording this lesson automatically. This is the safeguarding notice.'}</p>
    <p><strong>Lesson:</strong> ${escapeHtml(topic)}</p>
    <p><strong>Learner:</strong> ${escapeHtml(learner)}</p>
    <p><strong>Event:</strong> ${escapeHtml(notice?.event || 'recording')}</p>
    ${notice?.durationMinutes ? `<p><strong>Recorded:</strong> ${escapeHtml(notice.durationMinutes)} minutes</p>` : ''}
    ${link ? `<p><strong>Recording:</strong> <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>` : ''}
    <p>The notice is also saved in the admin console under Safeguarding.</p>
    <p><a href="${escapeHtml(consoleUrl)}">Open the admin console</a></p>
  `;
  const text = [
    finished ? 'Zoom finished recording this lesson.' : 'Zoom started recording this lesson automatically.',
    `Lesson: ${topic}`,
    `Learner: ${learner}`,
    `Event: ${notice?.event || 'recording'}`,
    notice?.durationMinutes ? `Recorded: ${notice.durationMinutes} minutes` : '',
    link ? `Recording: ${link}` : '',
    `Admin console: ${consoleUrl}`,
  ].filter(Boolean).join('\n');
  return { subject, html, text };
}

export async function sendAdminRecordingNotice({
  meeting,
  notice,
  env = process.env,
  send = sendBrevoEmail,
} = {}) {
  const recipients = adminAlertRecipients(env);
  if (!recipients.length) return { sent: false, recipients: [] };
  const { subject, html, text } = buildRecordingNoticeEmail({ meeting, notice, consoleUrl: adminConsoleUrl(env) });
  try {
    await send({ to: recipients, subject, html, text });
    return { sent: true, recipients };
  } catch (error) {
    console.error('[zoom/admin] The recording notice could not be emailed.', error);
    return { sent: false, recipients };
  }
}

/**
 * Marks the lesson as announced. The column is what the admin console reads to
 * say whether safeguarding was told; a failed write costs the badge, not the
 * lesson, so it is logged and swallowed.
 */
export async function markAdminNotified(admin, meetingId, invite) {
  const id = typeof meetingId === 'string' ? meetingId.trim() : '';
  if (!admin || !id || invite?.sent !== true) return false;
  try {
    const { error } = await admin
      .from('educator_zoom_meetings')
      .update({ admin_notified_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
    return true;
  } catch (error) {
    console.warn('[zoom/admin] The safeguarding stamp could not be stored.', { message: error?.message });
    return false;
  }
}
