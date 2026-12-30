import { ADMIN_ROLE_RANK } from './constants.js';
import { recordAudit } from './audit.js';
import { readSession, revokeSession } from './session.js';

export async function authenticate(req, allowedRoles = []) {
  const state = await readSession(req);
  if (!state) {
    throw Object.assign(new Error('Sign in to the admin console first.'), { statusCode: 401 });
  }
  if (allowedRoles.length && !allowedRoles.includes(state.admin.role)) {
    throw Object.assign(new Error('Your admin role does not allow that action.'), { statusCode: 403 });
  }
  return state;
}

export function roleAtLeast(role, minimum) {
  return (ADMIN_ROLE_RANK[role] || 0) >= (ADMIN_ROLE_RANK[minimum] || 0);
}

export async function logout(req) {
  const state = await readSession(req).catch(() => null);
  if (!state) return { ok: true };
  await revokeSession(state.session.id);
  await recordAudit(state.admin, req, 'admin.logout').catch((error) => {
    console.error('[admin-api] Logout audit could not be written.', error);
  });
  return { ok: true };
}
