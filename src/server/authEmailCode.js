import {
  createGuardianAdmin,
  getClientAddress,
  getProductionOrigin,
  GuardianConsentError,
  hashGuardianValue,
  normalizeEmail,
  readJsonBody,
  sendGuardianJson,
} from './guardianConsent.js';
import { BrevoEmailError, sendBrevoEmail } from './brevoEmail.js';
import { createAuthCodeEmail } from './authCodeEmail.js';

const PURPOSES = new Set(['recovery']);
const OTP_PATTERN = /^\d{6,8}$/;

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

// A recovery link must always resolve, so a deployment without APP_BASE_URL
// falls back to the production site instead of failing the request.
function resolveOrigin() {
  try {
    return getProductionOrigin();
  } catch {
    return 'https://idilewa.com';
  }
}

function recoveryRedirect(origin) {
  return `${origin}/auth-callback.html?type=recovery`;
}

function recoveryLink(origin, hashedToken) {
  return `${origin}/auth-callback.html?type=recovery&token_hash=${encodeURIComponent(hashedToken)}`;
}

// Supabase Auth owns the one-time recovery token; this endpoint only chooses how
// the message travels. generate_link mints the token without sending anything, so
// a project whose Auth SMTP cannot send can still recover a password.
async function generateRecoveryCode(admin, email, origin) {
  const { data, error } = await admin.auth.admin.generateLink({
    type: 'recovery',
    email,
    options: { redirectTo: recoveryRedirect(origin) },
  });
  if (error) return { error };
  const properties = data?.properties || {};
  const code = typeof properties.email_otp === 'string' ? properties.email_otp.trim() : '';
  const hashedToken = typeof properties.hashed_token === 'string' ? properties.hashed_token.trim() : '';
  if (!OTP_PATTERN.test(code) || !hashedToken) return { error: null, incomplete: true };
  return { code, hashedToken };
}

// Fallback for a deployment that cannot mint links server-side: ask Supabase to
// send its own recovery message, now pointing at the page that finishes recovery.
async function requestSupabaseRecovery(email, origin) {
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
      body: JSON.stringify({ email, redirect_to: recoveryRedirect(origin) }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new GuardianConsentError(503, 'The password recovery service is temporarily unavailable. Please try again shortly.');
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('[auth/email-code] Supabase recovery email request failed.', {
      status: response.status,
      detail: detail.slice(0, 500),
    });
    throw new GuardianConsentError(502, 'The code email could not be sent. Please try again shortly.');
  }
}

async function deliverRecoveryCode({ admin, email, origin }) {
  const generated = await generateRecoveryCode(admin, email, origin);
  if (generated.error) {
    const code = String(generated.error.code || '').toLowerCase();
    const message = String(generated.error.message || '');
    // Unknown addresses are answered exactly like known ones so this endpoint
    // cannot be used to discover which emails have accounts.
    if (code === 'user_not_found' || /user not found/i.test(message)) return { sent: false };
    console.error('[auth/email-code] Recovery link generation failed, falling back to Supabase email.', {
      status: generated.error.status,
      code: generated.error.code,
    });
  }
  if (generated.code) {
    const content = createAuthCodeEmail({
      code: generated.code,
      purpose: 'recovery',
      linkUrl: recoveryLink(origin, generated.hashedToken),
    });
    await sendBrevoEmail({ to: email, ...content });
    return { sent: true, channel: 'brevo' };
  }
  await requestSupabaseRecovery(email, origin);
  return { sent: true, channel: 'supabase' };
}

export default async function handleAuthEmailCode(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendGuardianJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const { email } = validateRequestBody(readJsonBody(req));
    const origin = resolveOrigin();
    const admin = createGuardianAdmin();
    await enforceEmailCodeLimit(admin, email, 'request', 4, 3_600);
    const clientAddress = getClientAddress(req);
    if (clientAddress) {
      await enforceEmailCodeLimit(admin, clientAddress, 'request_ip', 20, 3_600);
    }

    await deliverRecoveryCode({ admin, email, origin });

    return sendGuardianJson(res, 202, {
      message: 'If the account exists and needs a code, an email will be sent.',
    });
  } catch (error) {
    if (error instanceof GuardianConsentError) {
      return sendGuardianJson(res, error.statusCode, { error: error.message });
    }
    if (error instanceof BrevoEmailError) {
      console.error('[auth/email-code] Brevo rejected the recovery email.', {
        statusCode: error.statusCode,
        reason: error.reason,
      });
      return sendGuardianJson(res, 502, { error: 'The code email could not be sent. Please try again shortly.' });
    }
    console.error('[auth/email-code] Code email request failed.', error);

    return sendGuardianJson(res, 500, { error: 'The code email could not be sent. Please try again shortly.' });
  }
}
