import { createGuardianAdmin, GuardianConsentError } from './guardianConsent.js';

/**
 * Safeguarding watches children's lessons from idilewa.com, so the account that
 * opens this desk is an ordinary site sign-in that also has a row in
 * `admin_users`. The row, not the browser, decides the answer.
 */
export const SAFEGUARDING_ROLES = Object.freeze(['super_admin', 'operations', 'safeguarding', 'auditor']);

function bearerToken(req) {
  const authorization = req.headers?.authorization || req.headers?.Authorization || '';
  const match = typeof authorization === 'string' ? authorization.match(/^Bearer ([A-Za-z0-9._~-]+)$/) : null;
  return match ? match[1] : '';
}

/**
 * @returns {{ admin: object, user: object, viewer: { id: string, email: string, role: string, displayName: string } }}
 */
export async function requireSafeguardingAdmin(req, admin = null) {
  const token = bearerToken(req);
  // The token is checked before a client is built, so an anonymous knock never
  // reaches for credentials it does not need.
  if (!token) throw new GuardianConsentError(401, 'Sign in to open the safeguarding desk.');
  const client = admin || createGuardianAdmin();

  const { data, error } = await client.auth.getUser(token);
  const user = data?.user;
  if (error || !user) throw new GuardianConsentError(401, 'Your sign-in has expired. Sign in again.');

  const { data: row, error: rowError } = await client
    .from('admin_users')
    .select('role,status,display_name')
    .eq('user_id', user.id)
    .maybeSingle();
  if (rowError) throw new GuardianConsentError(503, 'The safeguarding team list could not be read.');
  if (!row || row.status !== 'active' || !SAFEGUARDING_ROLES.includes(row.role)) {
    throw new GuardianConsentError(403, 'This area belongs to the safeguarding team.');
  }

  return {
    admin: client,
    user,
    viewer: {
      id: user.id,
      email: String(user.email || '').toLowerCase(),
      role: row.role,
      displayName: row.display_name || '',
    },
  };
}
