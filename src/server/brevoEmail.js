import { BrevoClient } from '@getbrevo/brevo';
import 'dotenv/config';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// BREVO_API_KEY is the documented name. IDILEWA_BREVO is accepted as a second
// name so a key saved under either label keeps working.
const apiKeys = [...new Set([
  process.env.BREVO_API_KEY?.trim(),
  process.env.IDILEWA_BREVO?.trim(),
].filter(Boolean))];
const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim()
  || process.env.BREVO_FROM_EMAIL?.trim();
const senderName = process.env.BREVO_SENDER_NAME?.trim()
  || process.env.BREVO_FROM_NAME?.trim()
  || 'Idilewa';

if (!apiKeys.length) {
  throw new Error('Brevo email configuration error: BREVO_API_KEY is required in the server environment.');
}
if (!senderEmail || !EMAIL_PATTERN.test(senderEmail)) {
  throw new Error('Brevo email configuration error: BREVO_SENDER_EMAIL (or BREVO_FROM_EMAIL) must be a valid, verified sender address.');
}
if (senderName.length > 70 || /[\r\n]/.test(senderName)) {
  throw new Error('Brevo email configuration error: BREVO_SENDER_NAME must be 70 characters or fewer.');
}

const clients = apiKeys.map((apiKey) => new BrevoClient({
  apiKey,
  timeoutInSeconds: 8,
  maxRetries: 0,
  fetch: (input, init) => globalThis.fetch(input, init),
}));

export class BrevoEmailError extends Error {
  constructor(message, statusCode, reason) {
    super(message);
    this.name = 'BrevoEmailError';
    this.statusCode = statusCode;
    this.reason = typeof reason === 'string' ? reason.slice(0, 200) : undefined;
  }
}

function providerReason(error) {
  const candidate = error?.body?.message
    || error?.response?.body?.message
    || error?.responseBody?.message
    || error?.message;
  return typeof candidate === 'string' ? candidate.slice(0, 200) : undefined;
}

async function sendPayload(payload) {
  let lastError;
  for (const client of clients) {
    try {
      await client.transactionalEmails.sendTransacEmail(payload, {
        timeoutInSeconds: 8,
        maxRetries: 0,
      });
      return;
    } catch (error) {
      lastError = error;
      const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : undefined;
      // A rejected key never works on retry, so try the next configured key
      // instead of failing the whole message.
      if (statusCode !== 401 && statusCode !== 403) throw error;
    }
  }
  throw lastError;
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
    await sendPayload(payload);
  } catch (error) {
    const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : undefined;
    const reason = providerReason(error);
    // Brevo can refuse a reply-to address it will not accept, for example a
    // domain with no mail server. The message must still reach the team, so
    // try once more without the reply-to. The address stays in the body.
    const refusedReplyTo = safeReplyTo && statusCode !== undefined && statusCode >= 400 && statusCode < 500;
    if (refusedReplyTo) {
      try {
        const { replyTo: _dropped, ...withoutReplyTo } = payload;
        await sendPayload(withoutReplyTo);
        return;
      } catch (retryError) {
        throw new BrevoEmailError(
          'Brevo email request failed.',
          Number.isInteger(retryError?.statusCode) ? retryError.statusCode : statusCode,
          providerReason(retryError) || reason,
        );
      }
    }
    throw new BrevoEmailError('Brevo email request failed.', statusCode, reason);
  }
}
