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
import { getPersonDetail, isPersonId, listPeople } from '../server/people.js';
import { getLearningOverview } from '../server/learning.js';
import { getTutoringOverview } from '../server/tutoring.js';
import { getMonitorOverview, monitorLink } from '../server/monitor.js';
import { getPaymentsOverview } from '../server/payments.js';
import { getFamiliesOverview } from '../server/families.js';
import { getAiVoiceOverview } from '../server/aiVoice.js';
import { getSecurityOverview } from '../server/security.js';
import { getSystemOverview } from '../server/system.js';
import { getSettingsOverview } from '../server/settings.js';
import { getBroadcastOverview, sendBroadcast } from '../server/broadcast.js';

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

async function people(req, res) {
  const { admin } = await authenticate(req);
  const url = new URL(req.url || '/', 'https://admin.invalid');
  const result = await listPeople({
    role: url.searchParams.get('role') || 'all',
    search: url.searchParams.get('search') || '',
    limit: url.searchParams.get('limit') || 50,
    offset: url.searchParams.get('offset') || 0,
    viewerRole: admin.role,
  });
  await recordAudit(admin, req, 'admin.view', { resourceType: 'profiles' });
  return sendJson(res, 200, result);
}

async function person(req, res, id) {
  const { admin } = await authenticate(req);
  if (!isPersonId(id)) {
    return sendJson(res, 400, { error: 'Choose a valid person id.' });
  }
  const result = await getPersonDetail(id, admin.role);
  if (!result) {
    return sendJson(res, 404, { error: 'That person was not found.' });
  }
  await recordAudit(admin, req, 'admin.view', { resourceType: 'profile', resourceId: id });
  return sendJson(res, 200, result);
}

async function learning(req, res) {
  const { admin } = await authenticate(req);
  const url = new URL(req.url || '/', 'https://admin.invalid');
  const result = await getLearningOverview({ days: url.searchParams.get('days') || 7 });
  await recordAudit(admin, req, 'admin.view', { resourceType: 'learning' });
  return sendJson(res, 200, result);
}

async function tutoring(req, res) {
  const { admin } = await authenticate(req);
  const url = new URL(req.url || '/', 'https://admin.invalid');
  const result = await getTutoringOverview({ days: url.searchParams.get('days') || 7 });
  await recordAudit(admin, req, 'admin.view', { resourceType: 'tutoring' });
  return sendJson(res, 200, result);
}

async function payments(req, res) {
  const { admin } = await authenticate(req, ['super_admin', 'finance']);
  const url = new URL(req.url || '/', 'https://admin.invalid');
  const result = await getPaymentsOverview({ days: url.searchParams.get('days') || 30 });
  await recordAudit(admin, req, 'admin.view', { resourceType: 'payments' });
  return sendJson(res, 200, result);
}

async function families(req, res) {
  const { admin } = await authenticate(req);
  const url = new URL(req.url || '/', 'https://admin.invalid');
  const result = await getFamiliesOverview({ days: url.searchParams.get('days') || 7 });
  await recordAudit(admin, req, 'admin.view', { resourceType: 'families' });
  return sendJson(res, 200, result);
}

async function aiVoice(req, res) {
  const { admin } = await authenticate(req);
  const url = new URL(req.url || '/', 'https://admin.invalid');
  const result = await getAiVoiceOverview({ days: url.searchParams.get('days') || 7 });
  await recordAudit(admin, req, 'admin.view', { resourceType: 'ai_voice' });
  return sendJson(res, 200, result);
}

/** Safeguarding: live lessons, observer links and the recording trail. */
async function monitor(req, res) {
  const { admin } = await authenticate(req, ['super_admin', 'operations', 'safeguarding', 'auditor']);
  if (req.method === 'POST') {
    const body = await readJson(req);
    const link = await monitorLink(body?.meetingId);
    await recordAudit(admin, req, 'admin.action', {
      resourceType: 'lesson_monitor',
      resourceId: typeof body?.meetingId === 'string' ? body.meetingId : null,
    });
    return sendJson(res, 200, link);
  }
  const url = new URL(req.url || '/', 'https://admin.invalid');
  const result = await getMonitorOverview({ days: url.searchParams.get('days') || 7 });
  await recordAudit(admin, req, 'admin.view', { resourceType: 'lesson_monitor' });
  return sendJson(res, 200, result);
}

async function security(req, res) {
  const { admin } = await authenticate(req, ['super_admin', 'auditor']);
  const result = await getSecurityOverview();
  await recordAudit(admin, req, 'admin.view', { resourceType: 'security' });
  return sendJson(res, 200, result);
}

async function system(req, res) {
  const { admin } = await authenticate(req, ['super_admin', 'operations', 'auditor']);
  const result = await getSystemOverview();
  await recordAudit(admin, req, 'admin.view', { resourceType: 'system_health' });
  return sendJson(res, 200, result);
}

async function settings(req, res) {
  const { admin } = await authenticate(req, ['super_admin']);
  const result = await getSettingsOverview();
  await recordAudit(admin, req, 'admin.view', { resourceType: 'settings' });
  return sendJson(res, 200, result);
}

async function broadcast(req, res) {
  const { admin } = await authenticate(req, ['super_admin', 'operations']);
  if (req.method === 'GET') {
    const result = await getBroadcastOverview();
    await recordAudit(admin, req, 'admin.view', { resourceType: 'broadcast' });
    return sendJson(res, 200, result);
  }
  const body = await readJson(req);
  const result = await sendBroadcast(admin, body);
  await recordAudit(admin, req, 'admin.broadcast.send', {
    resourceType: 'broadcast',
    resourceId: result.id,
    after: {
      template: body?.template,
      audience: body?.audience,
      channels: body?.channels,
      status: result.status,
      delivery: result.delivery,
    },
  });
  return sendJson(res, 201, result);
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
    if (path === 'auth/login' && req.method === 'POST') return await login(req, res);
    if (path === 'auth/session' && req.method === 'GET') return await sessionInfo(req, res);
    if (path === 'auth/logout' && req.method === 'POST') {
      const result = await logout(req);
      res.setHeader('Set-Cookie', sessionCookie(req, '', { clear: true }));
      return sendJson(res, 200, result);
    }
    if (path === 'overview' && req.method === 'GET') return await overview(req, res);
    if (path === 'events' && req.method === 'GET') return await activity(req, res);
    if (path === 'people' && req.method === 'GET') return await people(req, res);
    if (path === 'learning' && req.method === 'GET') return await learning(req, res);
    if (path === 'tutoring' && req.method === 'GET') return await tutoring(req, res);
    if (path === 'monitor' && (req.method === 'GET' || req.method === 'POST')) return await monitor(req, res);
    if (path === 'payments' && req.method === 'GET') return await payments(req, res);
    if (path === 'families' && req.method === 'GET') return await families(req, res);
    if (path === 'ai-voice' && req.method === 'GET') return await aiVoice(req, res);
    if (path === 'security' && req.method === 'GET') return await security(req, res);
    if (path === 'system' && req.method === 'GET') return await system(req, res);
    if (path === 'settings' && req.method === 'GET') return await settings(req, res);
    if (path === 'broadcast' && req.method === 'GET') return await broadcast(req, res);
    if (path === 'broadcast/send' && req.method === 'POST') return await broadcast(req, res);
    const personMatch = path.match(/^people\/([^/]+)$/);
    if (personMatch && req.method === 'GET') return await person(req, res, personMatch[1]);
    if (path === 'admins' && req.method === 'GET') return await admins(req, res);
    if (path === 'audit' && req.method === 'GET') return await auditLog(req, res);
    return sendJson(res, 404, { error: 'Admin route not found.' });
  } catch (error) {
    return errorResponse(res, error);
  }
}
