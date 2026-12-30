import { countRows, selectRows } from './supabase.js';
import {
  ADMIN_SESSION_TTL_SECONDS,
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MINUTES,
  SENSITIVE_ROLES,
} from './constants.js';

const SECURITY_EVENTS = ['admin.login', 'admin.login_failed', 'admin.logout', 'admin.action'];
const WINDOW_HOURS = 24;

export function securitySince(now = new Date(), hours = WINDOW_HOURS) {
  return new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString();
}

export function countAdminsByRole(rows = []) {
  const counts = new Map();
  for (const row of rows) {
    if (!row.role) continue;
    counts.set(row.role, (counts.get(row.role) || 0) + 1);
  }
  return [...counts.entries()].map(([role, count]) => ({ role, count })).sort((a, b) => b.count - a.count);
}

export function adminAccount(row) {
  if (!row) return null;
  return {
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    mfaRequired: Boolean(row.mfa_required),
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
  };
}

export async function getSecurityOverview() {
  const now = new Date().toISOString();
  const since = securitySince();
  const nowQuery = encodeURIComponent(now);
  const sinceQuery = encodeURIComponent(since);

  const [
    adminRows,
    activeSessions,
    revokedSessions,
    loginFailures,
    loginSuccesses,
    adminActions,
    securityEvents,
    recentAudit,
  ] = await Promise.all([
    selectRows('admin_users', 'select=user_id,email,display_name,role,status,mfa_required,last_seen_at,created_at&order=created_at.asc'),
    countRows('admin_sessions', `revoked_at=is.null&expires_at=gt.${nowQuery}`),
    countRows('admin_sessions', 'revoked_at=not.is.null'),
    countRows('admin_login_attempts', `succeeded=eq.false&attempted_at=gte.${sinceQuery}`),
    countRows('admin_login_attempts', `succeeded=eq.true&attempted_at=gte.${sinceQuery}`),
    countRows('admin_audit_log', `created_at=gte.${sinceQuery}`),
    selectRows('activity_events', `select=id,occurred_at,event_type,actor_role,source&event_type=in.(${SECURITY_EVENTS.join(',')})&occurred_at=gte.${sinceQuery}&order=occurred_at.desc&limit=30`),
    selectRows('admin_audit_log', 'select=id,created_at,admin_email,action,resource_type,resource_id&order=created_at.desc&limit=20'),
  ]);

  const admins = (adminRows || []).map(adminAccount);
  return {
    generatedAt: now,
    windowHours: WINDOW_HOURS,
    stats: {
      activeAdmins: admins.filter((admin) => admin.status === 'active').length,
      suspendedAdmins: admins.filter((admin) => admin.status === 'suspended').length,
      mfaRequired: admins.filter((admin) => admin.mfaRequired).length,
      activeSessions,
      revokedSessions,
      loginFailures,
      loginSuccesses,
      adminActions,
    },
    roleCounts: countAdminsByRole(adminRows),
    admins,
    recentAudit: (recentAudit || []).map((row) => ({
      id: row.id,
      created_at: row.created_at,
      admin_email: row.admin_email,
      action: row.action,
      resource_type: row.resource_type,
      resource_id: row.resource_id,
    })),
    securityEvents: (securityEvents || []).map((row) => ({
      id: row.id,
      occurred_at: row.occurred_at,
      event_type: row.event_type,
      actor_role: row.actor_role,
      source: row.source,
    })),
    policy: {
      sessionCookie: 'HttpOnly, SameSite=Lax',
      sessionTtlHours: Math.round(ADMIN_SESSION_TTL_SECONDS / 3600),
      loginWindowMinutes: LOGIN_WINDOW_MINUTES,
      loginMaxFailures: LOGIN_MAX_FAILURES,
      sensitiveRoles: SENSITIVE_ROLES,
    },
  };
}
