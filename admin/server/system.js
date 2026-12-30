import { countRows, selectRows } from './supabase.js';

const SYSTEM_WINDOWS = { day: 24, week: 7 * 24 };

export function systemSince(hours, now = new Date()) {
  return new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString();
}

export function redactSystemMessage(message) {
  return String(message || '')
    .replace(/((?:api[_-]?key|secret|token|password)\s*[:=]\s*)\S+/gi, '$1[redacted]')
    .slice(0, 500);
}

export function systemConfig() {
  const hasDatabase = Boolean(process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY));
  const hasAuth = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
  return {
    environment: process.env.NODE_ENV || 'development',
    database: { configured: hasDatabase, ok: hasDatabase },
    auth: { configured: hasAuth, ok: hasAuth },
    sessionSecret: { configured: Boolean(process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 32), ok: Boolean(process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 32) },
    auditSalt: { configured: Boolean(process.env.ADMIN_AUDIT_SALT), ok: Boolean(process.env.ADMIN_AUDIT_SALT) },
    adminOrigin: { configured: Boolean(process.env.ADMIN_ORIGIN), ok: Boolean(process.env.ADMIN_ORIGIN), value: process.env.ADMIN_ORIGIN || null },
  };
}

export async function getSystemOverview() {
  const started = Date.now();
  const now = new Date().toISOString();
  const daySince = encodeURIComponent(systemSince(SYSTEM_WINDOWS.day));
  const weekSince = encodeURIComponent(systemSince(SYSTEM_WINDOWS.week));
  const nowQuery = encodeURIComponent(now);

  const [
    activity24h,
    activity7d,
    systemEvents24h,
    systemErrors24h,
    audit24h,
    activeAdminSessions,
    billingWebhooks24h,
    recentSystemEvents,
  ] = await Promise.all([
    countRows('activity_events', `occurred_at=gte.${daySince}`),
    countRows('activity_events', `occurred_at=gte.${weekSince}`),
    countRows('system_events', `occurred_at=gte.${daySince}`),
    countRows('system_events', `occurred_at=gte.${daySince}&severity=in.(error,critical)`),
    countRows('admin_audit_log', `created_at=gte.${daySince}`),
    countRows('admin_sessions', `revoked_at=is.null&expires_at=gt.${nowQuery}`),
    countRows('billing_webhook_events', `processed_at=gte.${daySince}`, 'event_id'),
    selectRows('system_events', 'select=id,occurred_at,severity,source,event_type,message&order=occurred_at.desc&limit=30'),
  ]);

  const checks = systemConfig();
  const latencyMs = Date.now() - started;
  return {
    generatedAt: now,
    checks: {
      ...checks,
      database: { ...checks.database, ok: true, latencyMs },
    },
    stats: {
      activity24h,
      activity7d,
      systemEvents24h,
      systemErrors24h,
      audit24h,
      activeAdminSessions,
      billingWebhooks24h,
    },
    systemEvents: (recentSystemEvents || []).map((row) => ({
      id: row.id,
      occurredAt: row.occurred_at,
      severity: row.severity,
      source: row.source,
      eventType: row.event_type,
      message: redactSystemMessage(row.message),
    })),
  };
}
