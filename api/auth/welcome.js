import { createClient } from '@supabase/supabase-js';
import handleAuthEmailCode from '../../src/server/authEmailCode.js';
import handleAuthActivity from '../../src/server/authActivity.js';
import { createWelcomeEmail } from '../../src/server/welcomeEmail.js';
import { BrevoEmailError, sendBrevoEmail } from '../../src/server/brevoEmail.js';
import { getProductionOrigin, readSupabaseAdminConfig } from '../../src/server/guardianConsent.js';
import { guardApiRequest } from '../../src/server/requestGuard.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const config = { maxDuration: 15 };

function sendJson(res, statusCode, body) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(statusCode).json(body);
}

function readParentPhone(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return '';
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return '';
  const phone = typeof body.phone === 'string' ? body.phone.trim().replace(/[\s().-]/g, '') : '';
  return /^\+?[0-9]{7,24}$/.test(phone) ? phone : '';
}

function readUserId(req) {
  const contentLength = Number(req.headers?.['content-length'] || 0);
  if (Number.isFinite(contentLength) && contentLength > 1_024) return null;
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return null;
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const userId = body.userId;
  return typeof userId === 'string' && USER_ID_PATTERN.test(userId) ? userId : null;
}

// APP_BASE_URL is not set on every deployment, which made this endpoint answer
// 503 and no welcome mail ever left. getProductionOrigin also accepts the URLs
// Vercel injects, and the fallback keeps the sign-in link on the live site.
function getConfiguredOrigin() {
  try {
    return getProductionOrigin();
  } catch {
    return 'https://idilewa.com';
  }
}

async function completeGoogleParentSignup(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  const match = typeof req.headers?.authorization === 'string'
    ? /^Bearer\s+(\S+)$/i.exec(req.headers.authorization)
    : null;
  if (!match || match[1].length > 4096) {
    return sendJson(res, 401, { error: 'Sign in with Google before completing parent registration.' });
  }
  const phone = readParentPhone(req);
  if (!phone) {
    return sendJson(res, 400, { error: 'Add a phone number before completing parent registration.' });
  }

  const config = readSupabaseAdminConfig();
  if (!config) {
    return sendJson(res, 503, { error: 'Google parent registration is not configured yet.' });
  }

  try {
    const admin = createClient(config.url, config.key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await admin.auth.getUser(match[1]);
    const user = authData?.user;
    if (authError || !user) {
      return sendJson(res, 401, { error: 'Your Google session could not be verified. Sign in again.' });
    }
    const providers = user.app_metadata?.providers;
    if (!Array.isArray(providers) || !providers.includes('google')
      || !user.email_confirmed_at || !user.email) {
      return sendJson(res, 403, { error: 'Use a verified Google account to complete parent registration.' });
    }

    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) {
      console.error('[auth/welcome] Parent Google signup profile lookup failed.', {
        code: profileError.code,
      });
      return sendJson(res, 503, { error: 'Your account profile could not be verified.' });
    }
    if (!profile) {
      return sendJson(res, 409, { error: 'Your Google account profile is not ready. Please try again.' });
    }
    if (profile.role === 'parent') {
      await admin
        .from('profiles')
        .update({ phone, updated_at: new Date().toISOString() })
        .eq('id', user.id)
        .eq('role', 'parent');
      return sendJson(res, 200, { role: 'parent' });
    }
    if (profile.role !== 'adult') {
      return sendJson(res, 409, { error: 'This Google account already belongs to a different Idilewa account type.' });
    }

    const { data: updatedProfile, error: updateError } = await admin
      .from('profiles')
      .update({ role: 'parent', phone, updated_at: new Date().toISOString() })
      .eq('id', user.id)
      .eq('role', 'adult')
      .select('role')
      .maybeSingle();
    if (updateError) {
      console.error('[auth/welcome] Parent Google signup role update failed.', {
        code: updateError.code,
      });
      return sendJson(res, 503, { error: 'Your parent account could not be completed. Please try again.' });
    }
    if (updatedProfile?.role === 'parent') return sendJson(res, 200, { role: 'parent' });

    const { data: currentProfile, error: currentProfileError } = await admin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (currentProfileError) {
      console.error('[auth/welcome] Parent Google signup role confirmation failed.', {
        code: currentProfileError.code,
      });
      return sendJson(res, 503, { error: 'Your parent account could not be verified. Please try again.' });
    }
    if (currentProfile?.role === 'parent') return sendJson(res, 200, { role: 'parent' });
    return sendJson(res, 409, { error: 'This Google account already belongs to a different Idilewa account type.' });
  } catch (error) {
    console.error('[auth/welcome] Parent Google signup failed.', error);
    return sendJson(res, 500, { error: 'Google parent signup could not be completed.' });
  }
}

export default async function handler(req, res) {
  const guard = await guardApiRequest(req, res, {
    methods: ['GET', 'POST'],
    scope: 'auth-welcome',
    limit: 30,
    windowSeconds: 60,
    maxBodyBytes: 8 * 1024,
  });
  if (guard === undefined) return;
  if (req.query?.action === 'complete-google-signup') {
    return completeGoogleParentSignup(req, res);
  }
  if (req.query?.action === 'email-code') {
    return handleAuthEmailCode(req, res);
  }
  if (req.query?.action === 'activity') {
    return handleAuthActivity(req, res);
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  const userId = readUserId(req);
  if (!userId) return sendJson(res, 400, { error: 'A valid new account is required.' });

  const config = readSupabaseAdminConfig();
  const origin = getConfiguredOrigin();
  if (!config || !origin) {
    return sendJson(res, 503, { error: 'Welcome email delivery is not configured yet.' });
  }

  const admin = createClient(config.url, config.key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) {
    if (error.status === 404) {
      return sendJson(res, 410, { error: 'This welcome email request has expired.' });
    }
    console.error('[auth/welcome] Could not verify the new account with Supabase.', {
      status: error.status,
      code: error.code,
    });
    return sendJson(res, 503, { error: 'Welcome email delivery is temporarily unavailable.' });
  }
  if (!data?.user) {
    console.error('[auth/welcome] Supabase returned no account for the requested user ID.');
    return sendJson(res, 503, { error: 'Welcome email delivery is temporarily unavailable.' });
  }

  const user = data.user;
  const createdAt = Date.parse(user.created_at || '');
  const accountAge = Date.now() - createdAt;
  if (!Number.isFinite(createdAt) || accountAge < -60_000 || accountAge > 15 * 60_000
    || !user.email || !EMAIL_PATTERN.test(user.email)) {
    return sendJson(res, 410, { error: 'This welcome email request has expired.' });
  }

  const name = typeof user.user_metadata?.name === 'string' && user.user_metadata.name.trim()
    ? user.user_metadata.name.trim().slice(0, 80)
    : user.email.split('@')[0];
  const email = createWelcomeEmail({ name, loginUrl: `${origin}/#/login?mode=signin` });

  try {
    await sendBrevoEmail({ to: user.email, ...email });
  } catch (error) {
    console.error('[auth/welcome] Brevo request failed.', {
      name: error instanceof Error ? error.name : 'UnknownError',
      statusCode: error instanceof BrevoEmailError ? error.statusCode : undefined,
    });
    return sendJson(res, 502, { error: 'Your account is ready, but the welcome email could not be sent.' });
  }

  return sendJson(res, 202, { message: 'Welcome email sent.' });
}
