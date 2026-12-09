import {
  createGuardianAdmin,
  getClientAddress,
  GuardianConsentError,
  hashGuardianValue,
  normalizeEmail,
  readJsonBody,
  sendGuardianJson,
} from './guardianConsent.js';

const PURPOSES = new Set(['recovery']);

async function enforceEmailCodeLimit(admin, bucket, action, limit, windowSeconds) {
  const { data, error } = await admin.rpc('guardian_rate_limit', {
    p_bucket_hash: hashGuardianValue(`auth_email_code:${action}:${bucket}`),
    p_action: action,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) throw new GuardianConsentError(503, 'Email verification is temporarily unavailable.');
  if (data !== true) throw new GuardianConsentError(429, 'Too many code requests. Wait a little before trying again.');
}

function validateRequestBody(body) {
  const email = normalizeEmail(body.email);
  const purpose = body.purpose === 'password-reset' ? 'recovery' : body.purpose;
  if (!PURPOSES.has(purpose)) {
    throw new GuardianConsentError(400, 'Choose a valid email-code request.');
  }
  return { email, purpose };
}

function readSupabaseConfig() {
  const url = process.env.SUPABASE_URL
    || process.env.SUPABASE_PUBLIC_URL
    || process.env.NEXT_PUBLIC_SUPABASE_URL
    || process.env.VITE_SUPABASE_PROJECT_URL
    || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY
    || process.env.SUPABASE_SERVICE_ROLE_KEY
    || process.env.SUPABASE_ANON_KEY
    || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ''), key };
}

// Supabase Auth owns the recovery message. It sends the branded email, which
// already shows the one-time code, through the project's authenticated SMTP.
// This keeps recovery independent of the Brevo REST sender.
async function sendRecoveryEmail(email) {
  const config = readSupabaseConfig();
  if (!config) {
    throw new GuardianConsentError(503, 'Password recovery email is not configured yet.');
  }
  let response;
  try {
    response = await fetch(`${config.url}/auth/v1/recover`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        apikey: config.key,
        Authorization: `Bearer ${config.key}`,
      },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new GuardianConsentError(503, 'The password recovery service is temporarily unavailable. Please try again shortly.');
  }
  if (!response.ok) {
    console.error('[auth/email-code] Supabase recovery email request failed.', {
      status: response.status,
    });
    throw new GuardianConsentError(502, 'The code email could not be sent. Please try again shortly.');
  }
}

export default async function handleAuthEmailCode(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendGuardianJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const { email } = validateRequestBody(readJsonBody(req));
    const admin = createGuardianAdmin();
    await enforceEmailCodeLimit(admin, email, 'request', 4, 3_600);
    const clientAddress = getClientAddress(req);
    if (clientAddress) {
      await enforceEmailCodeLimit(admin, clientAddress, 'request_ip', 20, 3_600);
    }

    await sendRecoveryEmail(email);

    return sendGuardianJson(res, 202, {
      message: 'If the account exists and needs a code, an email will be sent.',
    });
  } catch (error) {
    if (error instanceof GuardianConsentError) {
      return sendGuardianJson(res, error.statusCode, { error: error.message });
    }
    console.error('[auth/email-code] Code email request failed.');

    return sendGuardianJson(res, 500, { error: 'The code email could not be sent. Please try again shortly.' });
  }
}
