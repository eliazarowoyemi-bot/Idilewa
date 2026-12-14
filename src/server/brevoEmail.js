import { BrevoClient } from '@getbrevo/brevo';
import 'dotenv/config';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const apiKey = process.env.BREVO_API_KEY?.trim();
const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim()
  || process.env.BREVO_FROM_EMAIL?.trim();
const senderName = process.env.BREVO_SENDER_NAME?.trim()
  || process.env.BREVO_FROM_NAME?.trim()
  || 'Idilewa';

if (!apiKey) {
  throw new Error('Brevo email configuration error: BREVO_API_KEY is required in the server environment.');
}
if (!senderEmail || !EMAIL_PATTERN.test(senderEmail)) {
  throw new Error('Brevo email configuration error: BREVO_SENDER_EMAIL (or BREVO_FROM_EMAIL) must be a valid, verified sender address.');
}
if (senderName.length > 70 || /[\r\n]/.test(senderName)) {
  throw new Error('Brevo email configuration error: BREVO_SENDER_NAME must be 70 characters or fewer.');
}

const brevo = new BrevoClient({
  apiKey,
  timeoutInSeconds: 8,
  maxRetries: 0,
  fetch: (input, init) => globalThis.fetch(input, init),
});

export class BrevoEmailError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = 'BrevoEmailError';
    this.statusCode = statusCode;
  }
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

  try {
    await brevo.transactionalEmails.sendTransacEmail({
      sender: { email: senderEmail, name: senderName },
      to: [...new Set(recipients.map((recipient) => recipient.trim().toLowerCase()))]
        .map((email) => ({ email })),
      subject,
      htmlContent: html,
      textContent: text,
      ...(safeReplyTo ? { replyTo: safeReplyTo } : {}),
    }, {
      timeoutInSeconds: 8,
      maxRetries: 0,
    });
  } catch (error) {
    const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : undefined;
    throw new BrevoEmailError('Brevo email request failed.', statusCode);
  }
}
