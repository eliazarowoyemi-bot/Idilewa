import crypto from 'node:crypto';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
} from './constants.js';
import { insertRow, selectRows, updateRows } from './supabase.js';
import { clientIp, hashValue, parseCookies } from './http.js';

function sessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET || '';
  if (secret.length < 32) {
    throw Object.assign(new Error('ADMIN_SESSION_SECRET must be at least 32 characters.'), { statusCode: 503 });
  }
  return secret;
}

function signature(sessionId) {
  return crypto.createHmac('sha256', sessionSecret()).update(sessionId).digest('hex');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function secureCookie(req) {
  return process.env.NODE_ENV === 'production'
    || req.headers['x-forwarded-proto'] === 'https'
    || Boolean(req.socket?.encrypted);
}

export function sessionCookie(req, sessionId, { clear = false } = {}) {
  const token = clear ? '' : `${sessionId}.${signature(sessionId)}`;
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    clear ? 'Max-Age=0' : `Max-Age=${ADMIN_SESSION_TTL_SECONDS}`,
  ];
  if (secureCookie(req)) parts.push('Secure');
  return parts.join('; ');
}

export async function createSession(admin, req) {
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_SECONDS * 1_000).toISOString();
  const rows = await insertRow('admin_sessions', {
    admin_user_id: admin.user_id,
    expires_at: expiresAt,
    ip_hash: hashValue(clientIp(req), process.env.ADMIN_AUDIT_SALT || ''),
    user_agent: String(req.headers['user-agent'] || '').slice(0, 400),
  });
  const session = Array.isArray(rows) ? rows[0] : rows;
  if (!session?.id) throw Object.assign(new Error('The admin session could not be created.'), { statusCode: 503 });
  return session;
}

export async function readSession(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  const raw = cookies[ADMIN_SESSION_COOKIE];
  if (!raw) return null;
  const [sessionId, suppliedSignature] = String(raw).split('.');
  if (!sessionId || !suppliedSignature || !safeEqual(suppliedSignature, signature(sessionId))) return null;

  const sessions = await selectRows(
    'admin_sessions',
    `id=eq.${encodeURIComponent(sessionId)}&revoked_at=is.null&select=id,admin_user_id,expires_at`,
  );
  const session = sessions?.[0];
  if (!session || new Date(session.expires_at).getTime() <= Date.now()) return null;

  const admins = await selectRows(
    'admin_users',
    `user_id=eq.${encodeURIComponent(session.admin_user_id)}&status=eq.active&select=user_id,email,display_name,role,status,mfa_required,last_seen_at`,
  );
  const admin = admins?.[0];
  if (!admin) return null;

  updateRows('admin_users', `user_id=eq.${encodeURIComponent(admin.user_id)}`, {
    last_seen_at: new Date().toISOString(),
  }).catch(() => {});

  return { session, admin };
}

export async function revokeSession(sessionId) {
  if (!sessionId) return;
  await updateRows('admin_sessions', `id=eq.${encodeURIComponent(sessionId)}`, {
    revoked_at: new Date().toISOString(),
  });
}
