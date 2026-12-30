import { clientIp, hashValue } from './http.js';
import { countRows, insertRow } from './supabase.js';
import { LOGIN_MAX_FAILURES, LOGIN_WINDOW_MINUTES } from './constants.js';

function auditContext(req) {
  return {
    ip_hash: hashValue(clientIp(req), process.env.ADMIN_AUDIT_SALT || ''),
    user_agent: String(req.headers['user-agent'] || '').slice(0, 400),
  };
}

export async function recordAudit(admin, req, action, {
  resourceType = null,
  resourceId = null,
  reason = null,
  before = null,
  after = null,
} = {}) {
  const context = auditContext(req);
  return insertRow('admin_audit_log', {
    admin_user_id: admin?.user_id || null,
    admin_email: admin?.email || 'unknown',
    action,
    resource_type: resourceType,
    resource_id: resourceId === null ? null : String(resourceId),
    reason,
    before_state: before,
    after_state: after,
    ...context,
  });
}

export async function recordLoginFailure(email, req) {
  const context = auditContext(req);
  await insertRow('admin_login_attempts', {
    email_hash: hashValue(email, process.env.ADMIN_AUDIT_SALT || ''),
    ip_hash: context.ip_hash,
    succeeded: false,
  });
  await insertRow('admin_audit_log', {
    admin_user_id: null,
    admin_email: email || 'unknown',
    action: 'admin.login_failed',
    ...context,
  });
}

export async function recordLoginSuccess(email, req) {
  const context = auditContext(req);
  await insertRow('admin_login_attempts', {
    email_hash: hashValue(email, process.env.ADMIN_AUDIT_SALT || ''),
    ip_hash: context.ip_hash,
    succeeded: true,
  });
}

export async function recentLoginFailures(email, req) {
  const context = auditContext(req);
  const since = new Date(Date.now() - LOGIN_WINDOW_MINUTES * 60 * 1_000).toISOString();
  const emailHash = hashValue(email, process.env.ADMIN_AUDIT_SALT || '');
  const failures = await countRows(
    'admin_login_attempts',
    `email_hash=eq.${encodeURIComponent(emailHash)}&ip_hash=eq.${encodeURIComponent(context.ip_hash)}&succeeded=eq.false&attempted_at=gte.${encodeURIComponent(since)}`,
  );
  return failures >= LOGIN_MAX_FAILURES;
}
