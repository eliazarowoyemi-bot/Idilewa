import {
  createGuardianAdmin,
  GuardianConsentError,
  readJsonBody,
} from './guardianConsent.js';

export { GuardianConsentError, readJsonBody };

function decodeJwtPayload(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length < 2) return null;
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export async function requireAuthenticatedProfile(req, allowedRoles, options = {}) {
  const requireAal2 = options?.requireAal2 !== false;
  const authorization = req.headers?.authorization || req.headers?.Authorization || '';
  const match = typeof authorization === 'string'
    ? authorization.match(/^Bearer ([A-Za-z0-9._~-]+)$/)
    : null;
  if (!match) throw new GuardianConsentError(401, 'Sign in to continue.');

  const admin = createGuardianAdmin();
  const { data, error } = await admin.auth.getUser(match[1]);
  const user = data?.user;
  if (error || !user) throw new GuardianConsentError(401, 'Your sign-in session is invalid or expired.');
  if (!user.email_confirmed_at) {
    throw new GuardianConsentError(403, 'Verify your email before opening this dashboard.');
  }

  // Enforce two-step verification on the server so browser checks cannot be bypassed.
  let hasVerifiedMfaFactor = false;
  if (Array.isArray(user.factors)) {
    hasVerifiedMfaFactor = user.factors.some((factor) => factor?.status === 'verified');
  } else {
    try {
      const { data: factorData } = await admin.auth.admin.mfa.listFactors({ userId: user.id });
      hasVerifiedMfaFactor = Array.isArray(factorData?.factors)
        && factorData.factors.some((factor) => factor?.status === 'verified');
    } catch {
      hasVerifiedMfaFactor = false;
    }
  }
  if (requireAal2 && hasVerifiedMfaFactor) {
    const tokenPayload = decodeJwtPayload(match[1]);
    if (tokenPayload?.aal !== 'aal2') {
      throw new GuardianConsentError(403, 'Complete two-step verification before continuing.');
    }
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('id,email,name,role,points,streak,parent_consent_request_id,profile_avatar_path,avatar_url,phone')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError) throw new GuardianConsentError(503, 'Your account profile could not be loaded.');
  if (!profile || !allowedRoles.includes(profile.role)) {
    throw new GuardianConsentError(403, 'This account does not have access to this area.');
  }

  return { admin, user, profile };
}

export function sendApiJson(res, statusCode, body, { cacheControl = 'no-store' } = {}) {
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(statusCode).json(body);
}

export function sendApiFailure(res, error, label) {
  if (error instanceof GuardianConsentError) {
    return sendApiJson(res, error.statusCode, {
      error: error.message,
      ...(error.stripeCode ? { code: error.stripeCode } : {}),
    });
  }
  const message = typeof error?.message === 'string'
    ? error.message.replace(/(sk|rk)_(live|test)_[A-Za-z0-9_]+/g, '[redacted]').replace(/whsec_[A-Za-z0-9_]+/g, '[redacted]').slice(0, 500)
    : undefined;
  console.error(`[${label}] Request failed.`, {
    name: error?.name,
    type: error?.type,
    code: error?.code,
    statusCode: error?.statusCode,
    requestId: error?.requestId,
    message,
  });
  return sendApiJson(res, 500, { error: 'The request could not be completed.' });
}
