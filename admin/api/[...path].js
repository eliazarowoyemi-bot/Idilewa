import {
  allowedOrigin,
  errorResponse,
  isValidEmail,
  normalizeEmail,
  readJson,
  requestPath,
  sendJson,
} from '../server/http.js';
import { authenticate, logout } from '../server/auth.js';
import { recordAudit, recordLoginFailure, recordLoginSuccess, recentLoginFailures } from '../server/audit.js';
import { createSession, sessionCookie } from '../server/session.js';
import { countRows, isConfigured, selectRows, signInWithPassword } from '../server/supabase.js';

const selectAdmin = 'user_id,email,display_name,role,status,mfa_required,last_seen_at';

function configured() {
  return isConfigured()
    && Boolean(process.env.ADMIN_SESSION_SECRET)
    && process.env.ADMIN_SESSION_SECRET.length >= 32;
}

async function login(req, res) {
  if (!configured()) {
    return sendJson(res, 503, { error: 'The admin console is not configured yet.' });
  }
  const body = await readJson(req);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!isValidEmail(email) || password.length < 8 || password.length > 200) {
    return sendJson(res, 400, { error: 'Enter a valid admin email and password.' });
  }

  if (await recentLoginFailures(email, req)) {
    return sendJson(res, 429, { error: 'Too many sign-in attempts. Try again in 15 minutes.' });
  }

  let auth;
  try {
    auth = await signInWithPassword(email, password);
  } catch {
    await recordLoginFailure(email, req);
    return sendJson(res, 401, { error: 'That admin email and password did not match.' });
  }

  const admins = await selectRows(
    'admin_users',
    `user_id=eq.${encodeURIComponent(auth.user.id)}&status=eq.active&select=${selectAdmin}`,
  );
  const admin = admins?.[0];
  if (!admin) {
    await recordLoginFailure(email, req);
    return sendJson(res, 403, { error: 'This account is not an active Idilewa admin.' });
  }

  const session = await createSession(admin, req);
  await recordLoginSuccess(admin.email, req);
  await recordAudit(admin, req, 'admin.login', { resourceType: 'admin_session', resourceId: session.id });
  res.setHeader('Set-Cookie', sessionCookie(req, session.id));
  return sendJson(res, 200, {
    admin: {
      userId: admin.user_id,
      email: admin.email,
      displayName: admin.display_name,
      role: admin.role,
      mfaRequired: admin.mfa_required,
    },
  });
}

async function sessionInfo(req, res) {
  const { admin } = await authenticate(req);
  return sendJson(res, 200, {
    admin: {
      userId: admin.user_id,
      email: admin.email,
      displayName: admin.display_name,
      role: admin.role,
      mfaRequired: admin.mfa_required,
    },
  });
}

async function overview(req, res) {
  const { admin } = await authenticate(req);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const since = encodeURIComponent(today.toISOString());
  const [profiles, children, subscriptions, payments, todayEvents, admins, events, systemEvents] = await Promise.all([
    countRows('profiles'),
    countRows('children', 'status=eq.active'),
    countRows('subscriptions', 'status=eq.active'),
    countRows('payments', 'status=eq.succeeded'),
    countRows('activity_events', `occurred_at=gte.${since}`),
    countRows('admin_users', 'status=eq.active', 'user_id'),
    selectRows('activity_events', 'select=id,occurred_at,actor_role,event_type,entity_type,entity_id,route,source,metadata&order=occurred_at.desc&limit=20'),
    selectRows('system_events', 'select=id,occurred_at,severity,source,event_type,message&order=occurred_at.desc&limit=5'),
  ]);
  await recordAudit(admin, req, 'admin.view', { resourceType: 'overview' });
  return sendJson(res, 200, {
    stats: { profiles, children, subscriptions, payments, todayEvents, admins },
    events: events || [],
    systemEvents: systemEvents || [],
    generatedAt: new Date().toISOString(),
  });
}

async function activity(req, res) {
  const { admin } = await authenticate(req);
  const url = new URL(req.url || '/', 'https://admin.invalid');
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)));
  const type = url.searchParams.get('type');
  const filters = [`select=id,occurred_at,actor_id,actor_role,event_type,entity_type,entity_id,route,source,metadata&order=occurred_at.desc&limit=${limit}`];
  if (type && /^[a-z][a-z0-9_.]{2,80}$/.test(type)) filters.push(`event_type=eq.${encodeURIComponent(type)}`);
  const events = await selectRows('activity_events', filters.join('&'));
  await recordAudit(admin, req, 'admin.view', { resourceType: 'activity_events' });
  return sendJson(res, 200, { events: events || [] });
}

async function admins(req, res) {
  const { admin } = await authenticate(req, ['super_admin']);
  const rows = await selectRows(
    'admin_users',
    `select=${selectAdmin},created_at&order=created_at.asc`,
  );
  await recordAudit(admin, req, 'admin.view', { resourceType: 'admin_users' });
  return sendJson(res, 200, { admins: rows || [] });
}

async function auditLog(req, res) {
  const { admin } = await authenticate(req, ['super_admin', 'auditor']);
  const url = new URL(req.url || '/', 'https://admin.invalid');
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 100)));
  const rows = await selectRows(
    'admin_audit_log',
    `select=id,created_at,admin_email,action,resource_type,resource_id,reason&order=created_at.desc&limit=${limit}`,
  );
  await recordAudit(admin, req, 'admin.view', { resourceType: 'admin_audit_log' });
  return sendJson(res, 200, { audit: rows || [] });
}

export default async function handler(req, res) {
  const path = requestPath(req);
  if (!allowedOrigin(req)) {
    return sendJson(res, 403, { error: 'This origin is not allowed.' });
  }

  try {
    if (path === 'health' && req.method === 'GET') {
      return sendJson(res, 200, {
        configured: configured(),
        database: Boolean(process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)),
        auth: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY),
        session: Boolean(process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 32),
      });
    }
    if (path === 'auth/login' && req.method === 'POST') return login(req, res);
    if (path === 'auth/session' && req.method === 'GET') return sessionInfo(req, res);
    if (path === 'auth/logout' && req.method === 'POST') {
      const result = await logout(req);
      res.setHeader('Set-Cookie', sessionCookie(req, '', { clear: true }));
      return sendJson(res, 200, result);
    }
    if (path === 'overview' && req.method === 'GET') return overview(req, res);
    if (path === 'events' && req.method === 'GET') return activity(req, res);
    if (path === 'admins' && req.method === 'GET') return admins(req, res);
    if (path === 'audit' && req.method === 'GET') return auditLog(req, res);
    return sendJson(res, 404, { error: 'Admin route not found.' });
  } catch (error) {
    return errorResponse(res, error);
  }
}
