import 'dotenv/config';

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// One key name for every sender: IDILEWA_BREVO. Never send it to the browser.
const apiKey = process.env.IDILEWA_BREVO?.trim();
const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim()
  || process.env.BREVO_FROM_EMAIL?.trim();
const senderName = process.env.BREVO_SENDER_NAME?.trim()
  || process.env.BREVO_FROM_NAME?.trim()
  || 'Idilewa';

if (!apiKey) {
  throw new Error('Brevo email configuration error: IDILEWA_BREVO is required in the server environment.');
}
if (!senderEmail || !EMAIL_PATTERN.test(senderEmail)) {
  throw new Error('Brevo email configuration error: BREVO_SENDER_EMAIL (or BREVO_FROM_EMAIL) must be a valid, verified sender address.');
}
if (senderName.length > 70 || /[\r\n]/.test(senderName)) {
  throw new Error('Brevo email configuration error: BREVO_SENDER_NAME must be 70 characters or fewer.');
}

export class BrevoEmailError extends Error {
  constructor(message, statusCode, reason) {
    super(message);
    this.name = 'BrevoEmailError';
    this.statusCode = statusCode;
    this.reason = typeof reason === 'string' ? reason.slice(0, 2_000) : undefined;
  }
}

export function brevoSenderAddress() {
  return senderEmail;
}

// Post one message to the Brevo REST API. The key travels in the api-key
// header. A rejected request prints the whole response body so the cause is
// visible in the server log.
async function postEmail(payload) {
  let response;
  try {
    response = await fetch(BREVO_ENDPOINT, {
      method: 'POST',
      headers: new Headers({
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error(`[brevo] POST ${BREVO_ENDPOINT} did not complete: ${error?.message || 'unknown network error'}`);
    throw new BrevoEmailError('Brevo email request failed.');
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error(`[brevo] POST ${BREVO_ENDPOINT} returned ${response.status}. Response body: ${detail.slice(0, 2_000)}`);
    throw new BrevoEmailError('Brevo email request failed.', response.status, detail);
  }

  return response;
}

export async function sendBrevoEmail({ to, subject, html, text, replyTo }) {
  const recipients = Array.isArray(to) ? to : [to];
  if (!recipients.length
    || recipients.some((recipient) => !EMAIL_PATTERN.test(recipient || ''))
    || !subject || !html || !text) {
    throw new TypeError('A valid recipient, subject, HTML body, and text body are required to send email.');
  }
  // Strip line breaks and control characters from the reply-to name so a
  // caller cannot inject extra email headers.
  const safeReplyTo = replyTo && EMAIL_PATTERN.test(replyTo.email || '')
    ? {
      email: replyTo.email.trim().toLowerCase(),
      name: String(replyTo.name || '')
        .replace(/[\u0000-\u001f\u007f]+/g, ' ')
        .trim()
        .slice(0, 70),
    }
    : undefined;

  const payload = {
    sender: { email: senderEmail, name: senderName },
    to: [...new Set(recipients.map((recipient) => recipient.trim().toLowerCase()))]
      .map((email) => ({ email })),
    subject,
    htmlContent: html,
    textContent: text,
    ...(safeReplyTo ? { replyTo: safeReplyTo } : {}),
  };

  try {
    await postEmail(payload);
  } catch (error) {
    if (!(error instanceof BrevoEmailError)) throw error;
    // Brevo can refuse a reply-to address it will not accept, for example a
    // domain with no mail server. The message must still reach the team, so
    // try once more without the reply-to. The address stays in the body.
    const refusedReplyTo = safeReplyTo
      && error.statusCode !== undefined
      && error.statusCode >= 400
      && error.statusCode < 500;
    if (refusedReplyTo) {
      const { replyTo: _dropped, ...withoutReplyTo } = payload;
      await postEmail(withoutReplyTo);
      return;
    }
    throw error;
  }
}
