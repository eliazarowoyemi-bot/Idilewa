import { createEmailBrandMarkup } from './emailBrand.js';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function clean(value, limit) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Dates are shown in the family's own time zone, not the server's. */
export function formatTaskDue(dueAt, timeZone = 'Africa/Lagos') {
  if (!dueAt) return '';
  const date = new Date(dueAt);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone, weekday: 'short', day: 'numeric', month: 'long',
    }).format(date);
  } catch {
    return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
  }
}

/**
 * One email for the guardian, one for the learner. A tutor is a stranger to the
 * family until a guardian approved them, so the mail says who set the work and
 * where to look at it, and never contains a child's private detail.
 */
export function createFamilyTaskEmail({
  audience = 'guardian',
  recipientName = '',
  assignerName = 'Your tutor',
  childName = 'your child',
  taskTitle = '',
  taskNotes = '',
  points = 0,
  dueLabel = '',
  language = '',
  url = 'https://idilewa.com/family-tasks',
  logoUrl = 'https://idilewa.com/assets/idilewa-mark.png',
}) {
  const isGuardian = audience === 'guardian';
  const name = clean(recipientName, 80) || (isGuardian ? 'Parent or guardian' : 'there');
  const learner = clean(childName, 80) || 'your child';
  const tutor = clean(assignerName, 80) || 'Your tutor';
  const title = clean(taskTitle, 160);
  const notes = clean(taskNotes, 400);
  const languageName = clean(language, 40);
  const due = clean(dueLabel, 60);
  const score = Number(points) > 0 ? `${Number(points)} points` : '';

  const subject = isGuardian
    ? `New task for ${learner} from ${tutor}`
    : `New task from ${tutor}: ${title}`;

  const opening = isGuardian
    ? `${tutor} has set new work for ${learner} on Idilewa. It is waiting on ${learner}’s task page, and you can follow it from your family dashboard.`
    : `${tutor} has set you a new task on Idilewa.`;

  const details = [
    `Task: ${title}`,
    languageName ? `Language: ${languageName}` : '',
    due ? `Due: ${due}` : '',
    score ? `Reward: ${score}` : '',
    notes ? `What to do: ${notes}` : '',
  ].filter(Boolean);

  const text = [
    `Hello ${name},`,
    '',
    opening,
    '',
    ...details,
    '',
    `Open it here: ${url}`,
    '',
    isGuardian
      ? 'You can review or add your own tasks from the family dashboard at any time. This is not tied to a subscription.'
      : 'Ask your parent or guardian if you need help opening it.',
    '',
    'With warmth,',
    'The Ìdíléwa team',
  ].join('\n');

  const rows = [
    ['Task', title],
    ['Learner', isGuardian ? learner : ''],
    ['Language', languageName],
    ['Due', due],
    ['Reward', score],
  ].filter(([, value]) => value)
    .map(([label, value]) => `
              <tr>
                <td style="padding:10px 0;border-bottom:1px solid #eef1ee;font-size:13px;color:#526358;width:120px;vertical-align:top">${escapeHtml(label)}</td>
                <td style="padding:10px 0;border-bottom:1px solid #eef1ee;font-size:15px;color:#0f172a;font-weight:600">${escapeHtml(value)}</td>
              </tr>`).join('');

  const notesBlock = notes
    ? `<p style="margin:16px 0 0;padding:14px 16px;border-radius:12px;background:#f3f4f6;font-size:14px;line-height:1.6;color:#475569">${escapeHtml(notes)}</p>`
    : '';

  const brandMarkup = createEmailBrandMarkup(logoUrl, { inverse: true });

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;background:#fafaf9;color:#0f172a;font-family:'Nunito',system-ui,-apple-system,'Segoe UI',sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fafaf9;padding:32px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid rgba(15,23,42,0.08);border-radius:20px;overflow:hidden">
          <tr><td style="padding:22px 30px;background:#1b4332">${brandMarkup}</td></tr>
          <tr><td style="padding:26px 30px;font-size:16px;line-height:1.6;color:#475569">
            <p style="margin:0 0 14px;font-size:17px;color:#0f172a">Hello ${escapeHtml(name)},</p>
            <p style="margin:0 0 18px">${escapeHtml(opening)}</p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}</table>
            ${notesBlock}
            <p style="margin:22px 0 6px">
              <a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 22px;border-radius:999px;background:#1b4332;color:#fff;text-decoration:none;font-weight:700;font-size:15px">Open family tasks</a>
            </p>
            <p style="margin:18px 0 0;font-size:14px;line-height:1.6">
              ${isGuardian
    ? 'You can add your own tasks for each child from your family dashboard. Tasks are free and are not tied to a subscription plan.'
    : 'Ask your parent, guardian or tutor if you need help opening it.'}
            </p>
            <p style="margin:20px 0 0;font-size:14px">With warmth,<br>The Ìdíléwa team<br><span style="color:#b08968">Èdè wa, àṣà wa, ìdílé wa.</span></p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}
