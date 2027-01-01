import crypto from 'node:crypto';
import { getClientAddress } from './requestGuard.js';

export const ACTIVITY_EVENT_TYPES = Object.freeze([
  'auth.signup',
  'auth.signin',
  'auth.signout',
  'auth.signin_failed',
  'auth.password_reset',
  'auth.mfa_passed',
  'auth.mfa_failed',
  'child.dashboard_view',
  'adult.dashboard_view',
  'parent.dashboard_view',
  'tutor.dashboard_view',
  'learning.lesson_started',
  'learning.lesson_completed',
  'learning.voice_attempted',
  'learning.voice_passed',
  'learning.voice_failed',
  'learning.ai_conversation',
  'tutoring.connection_requested',
  'tutoring.connection_approved',
  'tutoring.lesson_created',
  'tutoring.lesson_started',
  'tutoring.lesson_ended',
  'tutoring.feedback_submitted',
  'tutoring.recording_started',
  'tutoring.recording_completed',
  'payment.checkout_started',
  'payment.checkout_failed',
  'payment.succeeded',
  'payment.failed',
  'payment.refunded',
  'subscription.changed',
  'subscription.canceled',
  'family.task_created',
  'family.task_completed',
  'family.reward_requested',
  'admin.login',
  'admin.login_failed',
  'admin.logout',
  'admin.view',
  'admin.export',
  'admin.action',
]);

const EVENT_TYPE_SET = new Set(ACTIVITY_EVENT_TYPES);
const ACTOR_ROLES = new Set(['child', 'adult', 'parent', 'educator', 'tutor', 'system', 'admin']);
const SOURCES = new Set(['app', 'server', 'webhook', 'admin']);
const CLIENT_METADATA_KEYS = new Set([
  'method',
  'type',
  'role',
  'lessonId',
  'lessonType',
  'language',
  'level',
  'score',
  'durationMs',
  'passed',
]);
const CLIENT_EVENT_TYPES = new Set([
  'auth.signin',
  'auth.signup',
  'auth.signout',
  'learning.lesson_started',
  'learning.lesson_completed',
  'learning.voice_attempted',
]);

const SENSITIVE_KEY = /(password|passcode|token|secret|email|phone|address|transcript|audio|message|body|content|join_url|start_url|meeting_password)/i;

function cleanMetadataValue(value, depth = 0) {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.slice(0, 240);
  if (depth >= 2) return null;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => cleanMetadataValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const result = {};
    for (const [key, item] of Object.entries(value).slice(0, 30)) {
      if (!/^[A-Za-z][A-Za-z0-9_]{0,49}$/.test(key) || SENSITIVE_KEY.test(key)) continue;
      const cleaned = cleanMetadataValue(item, depth + 1);
      if (cleaned !== undefined) result[key] = cleaned;
    }
    return result;
  }
  return null;
}

export function isActivityEventType(value) {
  return typeof value === 'string' && EVENT_TYPE_SET.has(value);
}

export function pickClientMetadata(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result = {};
  for (const key of CLIENT_METADATA_KEYS) {
    if (Object.hasOwn(value, key)) {
      const cleaned = cleanMetadataValue(value[key]);
      if (cleaned !== undefined) result[key] = cleaned;
    }
  }
  return result;
}

export function isClientEventAllowed(eventType, role) {
  if (!CLIENT_EVENT_TYPES.has(eventType)) return false;
  if (eventType === 'child.dashboard_view') return ['child', 'adult'].includes(role);
  if (eventType === 'adult.dashboard_view') return role === 'adult';
  if (eventType === 'parent.dashboard_view') return role === 'parent';
  if (eventType === 'tutor.dashboard_view') return ['educator', 'tutor'].includes(role);
  if (eventType.startsWith('learning.')) return ['child', 'adult'].includes(role);
  return true;
}

export function hashActivityAddress(req) {
  const address = getClientAddress(req);
  const salt = process.env.ACTIVITY_LOG_SALT?.trim()
    || process.env.ADMIN_AUDIT_SALT?.trim()
    || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    || 'idilewa-activity';
  return crypto.createHmac('sha256', salt).update(address).digest('hex');
}

export function buildActivityEvent(input = {}, req = null) {
  const eventType = String(input.eventType || '').trim();
  if (!isActivityEventType(eventType)) {
    throw Object.assign(new Error('Unknown activity event type.'), { statusCode: 400 });
  }
  const actorRole = String(input.actorRole || 'system').trim().toLowerCase();
  const source = String(input.source || 'server').trim().toLowerCase();
  const route = typeof input.route === 'string' ? input.route.split('?')[0].slice(0, 400) : null;
  return {
    actor_id: input.actorId ? String(input.actorId) : null,
    actor_role: ACTOR_ROLES.has(actorRole) ? actorRole : null,
    event_type: eventType,
    entity_type: input.entityType ? String(input.entityType).slice(0, 80) : null,
    entity_id: input.entityId === undefined || input.entityId === null ? null : String(input.entityId).slice(0, 160),
    session_id: input.sessionId ? String(input.sessionId).slice(0, 160) : null,
    route,
    source: SOURCES.has(source) ? source : 'server',
    ip_hash: req ? hashActivityAddress(req) : null,
    user_agent: req ? String(req.headers?.['user-agent'] || '').slice(0, 300) || null : null,
    metadata: cleanMetadataValue(input.metadata || {}) || {},
    ...(input.dedupeKey ? { dedupe_key: String(input.dedupeKey).slice(0, 240) } : {}),
  };
}

const RECENT_SIGN_IN_MS = 10 * 60 * 1000;

/**
 * The browser beacon owns sign-in, but a dashboard request is also proof that
 * the session was just created. This fallback covers a beacon lost to a cold
 * start, a blocked request or a page unload without double-counting a beacon
 * that already landed.
 */
export async function recordRecentSignIn(admin, user, profile, req = null) {
  const lastSignIn = user?.last_sign_in_at;
  if (!admin || !lastSignIn || !profile?.id) return false;
  const signedInAt = Date.parse(lastSignIn);
  const age = Date.now() - signedInAt;
  if (!Number.isFinite(signedInAt) || age < 0 || age > RECENT_SIGN_IN_MS) return false;

  try {
    const { data, error } = await admin
      .from('activity_events')
      .select('id')
      .eq('actor_id', profile.id)
      .eq('event_type', 'auth.signin')
      .gte('occurred_at', lastSignIn)
      .limit(1);
    if (!error && Array.isArray(data) && data.length) return false;
  } catch {
    // Fall through to the insert; the dedupe key still prevents a repeat.
  }

  const route = req?.url
    ? new URL(req.url, 'https://idilewa.local').pathname
    : null;
  return recordActivityEvent(admin, {
    actorId: profile.id,
    actorRole: profile.role,
    eventType: 'auth.signin',
    entityType: 'session',
    entityId: lastSignIn,
    route,
    source: 'server',
    metadata: { method: 'session', role: profile.role },
    dedupeKey: `auth-signin:${profile.id}:${lastSignIn}`,
  }, req);
}

/**
 * Activity is an observability side effect: a failed insert must never fail the
 * learner, tutor, payment or webhook path that produced the event.
 */
export async function recordActivityEvent(admin, input, req = null) {
  if (!admin || typeof admin.from !== 'function') return false;
  let row;
  try {
    row = buildActivityEvent(input, req);
  } catch (error) {
    console.error('[activity] Event was rejected before insert.', {
      eventType: input?.eventType,
      message: error instanceof Error ? error.message : 'Unknown error',
    });
    return false;
  }
  try {
    const { error } = await admin.from('activity_events').insert(row);
    if (error && error.code !== '23505') {
      console.error('[activity] Event could not be recorded.', {
        eventType: row.event_type,
        code: error.code,
        message: String(error.message || '').slice(0, 240),
      });
      return false;
    }
    return true;
  } catch (error) {
    console.error('[activity] Event insert failed.', {
      eventType: row.event_type,
      message: String(error instanceof Error ? error.message : error).slice(0, 240),
    });
    return false;
  }
}
