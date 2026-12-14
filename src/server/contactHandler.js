import {
  createGuardianAdmin,
  enforceGuardianRateLimit,
  escapeEmailHtml,
  getClientAddress,
  GuardianConsentError,
  normalizeEmail,
  readJsonBody,
  sendGuardianEmail,
  sendGuardianJson,
} from './guardianConsent.js';
import { sendApiFailure } from './authenticatedRequest.js';

const TOPICS = new Map([
  ['support', 'Account and learning support'],
  ['billing', 'Plans and payments'],
  ['safety', 'Safety or privacy concern'],
  ['other', 'Something else'],
]);

function supportAddress() {
  const configured = process.env.SUPPORT_EMAIL?.trim();
  return configured || 'idilewa2026@gmail.com';
}

function boundedText(value, maxLength, label, { required = true } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new GuardianConsentError(400, `Enter a valid ${label}.`);
  const text = value.trim();
  if (!text && !required) return '';
  if (!text || text.length > maxLength || /[\u0000-\u001f\u007f]/u.test(text)) {
    throw new GuardianConsentError(400, `Enter a valid ${label}.`);
  }
  return text;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendGuardianJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const body = readJsonBody(req);
    if (typeof body.website === 'string' && body.website.trim()) {
      throw new GuardianConsentError(400, 'The message could not be sent.');
    }
    const topic = typeof body.topic === 'string' && TOPICS.has(body.topic) ? body.topic : 'support';
    const name = boundedText(body.name, 80, 'name', { required: false });
    const email = normalizeEmail(body.email);
    const message = boundedText(body.message, 2_000, 'message');
    if (message.length < 10) {
      throw new GuardianConsentError(400, 'Write a little more so we can help you.');
    }

    // Send only when every spam check ran. If a check cannot run (missing
    // configuration or a database error), refuse the message instead of
    // sending it: an open path here would let anyone flood the inbox.
    try {
      const admin = createGuardianAdmin();
      const clientAddress = getClientAddress(req);
      if (clientAddress) await enforceGuardianRateLimit(admin, clientAddress, 'contact_ip', 5, 3_600);
      await enforceGuardianRateLimit(admin, email, 'contact_email', 5, 3_600);
      await enforceGuardianRateLimit(admin, 'all', 'contact_global', 120, 3_600);
    } catch (error) {
      if (error instanceof GuardianConsentError && error.statusCode === 429) throw error;
      console.error('[support/contact] Spam checks are unavailable; the message was not sent.', {
        statusCode: error instanceof GuardianConsentError ? error.statusCode : undefined,
      });
      throw new GuardianConsentError(503, 'We cannot take messages right now. Please try again shortly.');
    }

    const topicLabel = TOPICS.get(topic);
    const safeName = name || 'No name given';
    const safeEmail = escapeEmailHtml(email);
    const safeMessage = escapeEmailHtml(message).replace(/\n/g, '<br>');
    await sendGuardianEmail({
      to: supportAddress(),
      // The address is not verified. Label it so the team sees that the
      // sender came from the public form, not from a known account.
      replyTo: { email, name: name ? `${name} (website form)` : 'Website visitor' },
      subject: `Idilewa contact · ${topicLabel}`,
      text: `New message from the Idilewa website.\n\nTopic: ${topicLabel}\nName: ${safeName}\nEmail: ${email}\n\n${message}`,
      html: `<p>New message from the Idilewa website.</p><p><strong>Topic:</strong> ${escapeEmailHtml(topicLabel)}<br><strong>Name:</strong> ${escapeEmailHtml(safeName)}<br><strong>Email:</strong> ${safeEmail}</p><p>${safeMessage}</p>`,
    });

    return sendGuardianJson(res, 200, {
      message: 'Your message was sent to the Idilewa team. We reply to the email address you entered.',
    });
  } catch (error) {
    return sendApiFailure(res, error, 'support/contact');
  }
}
