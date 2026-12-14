import {
  GuardianConsentError,
  normalizeEmail,
  readJsonBody,
  sendGuardianEmail,
  sendGuardianJson,
} from './guardianConsent.js';
import { requireAuthenticatedProfile, sendApiFailure } from './authenticatedRequest.js';
import { brevoSenderAddress } from './brevoEmail.js';

function testEmail(address) {
  return {
    subject: 'Idilewa email test',
    text: `This is a test message from Idilewa.\n\nIf you can read this, the Brevo REST API is working.\n\nSent to: ${address}\n\nNo action is needed.`,
    html: `<p>This is a test message from Idilewa.</p><p>If you can read this, the Brevo REST API is working.</p><p>Sent to: ${address.replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[character])}</p><p>No action is needed.</p>`,
  };
}

// POST /api/guardian/email-test
// Two ways in:
//   1. Send the header x-email-test-secret that matches EMAIL_TEST_SECRET and
//      a JSON body { "to": "you@example.com" }.
//   2. Sign in and send a bearer token. The test goes to your own address.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendGuardianJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const secret = process.env.EMAIL_TEST_SECRET?.trim();
    const provided = String(req.headers?.['x-email-test-secret'] || '').trim();
    let address;
    if (secret && provided && provided === secret) {
      address = normalizeEmail(readJsonBody(req).to);
    } else if (req.headers?.authorization) {
      const { profile } = await requireAuthenticatedProfile(req, ['parent', 'adult', 'educator'], { requireAal2: false });
      address = normalizeEmail(profile.email);
    } else {
      throw new GuardianConsentError(401, 'Send the email test secret header or sign in to use this test.');
    }

    await sendGuardianEmail({ to: address, ...testEmail(address) });
    return sendGuardianJson(res, 200, {
      message: `Test email sent to ${address}.`,
      endpoint: 'https://api.brevo.com/v3/smtp/email',
      sender: brevoSenderAddress(),
    });
  } catch (error) {
    return sendApiFailure(res, error, 'email/test');
  }
}
