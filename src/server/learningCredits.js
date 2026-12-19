import { createClient } from '@supabase/supabase-js';
import { childIdForUser } from './childAccess.js';
import { resolveParentEntitlement } from './planEntitlements.js';
import { resolveSupabaseSettings } from './supabaseEnv.js';

/** A learner gets this many credits each day across every learning feature. */
export const DAILY_CREDIT_LIMIT = 1_000;

/**
 * What one action costs. A day of 1000 credits is roughly 100 AI replies, 66
 * code runs or 200 voice turns, which is far more than a child uses in a day
 * but small enough that the meter visibly moves while they learn.
 */
export const CREDIT_COSTS = Object.freeze({
  voice: 5,
  ai: 10,
  code: 15,
  games: 10,
  development: 10,
});

export const CREDIT_FEATURE_LABELS = Object.freeze({
  voice: 'Voice lessons',
  ai: 'AI conversation',
  code: 'Coding',
  games: 'Game centre',
  development: 'Development centre',
});

/**
 * One midnight for everyone. A per-child time zone would let a learner shift
 * their own reset by editing a device clock, and the families using Idilewa are
 * spread across zones, so the day turns over at a single published hour.
 */
export function creditTimeZone() {
  const configured = process.env.LEARNING_CREDIT_TIME_ZONE?.trim();
  return configured || 'Africa/Lagos';
}

const zonedFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour12: false,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function zonedParts(date, timeZone) {
  const formatter = timeZone === 'UTC'
    ? zonedFormatter
    : new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** The calendar day a child is spending, as `YYYY-MM-DD` in the credit zone. */
export function creditDateKey(date = new Date(), timeZone = creditTimeZone()) {
  const { year, month, day } = zonedParts(date, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The instant the next day of credits opens. */
export function nextCreditResetAt(date = new Date(), timeZone = creditTimeZone()) {
  const { year, month, day } = zonedParts(date, timeZone);
  const target = Date.UTC(year, month - 1, day + 1, 0, 0, 0);

  const offsetAt = (instant) => {
    const parts = zonedParts(instant, timeZone);
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return asUtc - Math.floor(instant.getTime() / 1000) * 1_000;
  };

  // Two passes so a daylight-saving change between now and midnight still lands
  // on the real local midnight rather than an hour either side of it.
  const firstGuess = new Date(target - offsetAt(date));
  return new Date(target - offsetAt(firstGuess));
}

function createServiceClient() {
  const { url, key } = resolveSupabaseSettings();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function bearerToken(req) {
  const header = req?.headers?.authorization;
  if (typeof header !== 'string') return '';
  return header.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || '';
}

function statusBody({ limit, used, remaining, timeZone, resetsAt, unlimited = false }) {
  return {
    limit,
    used: unlimited ? 0 : used,
    remaining: unlimited ? null : remaining,
    unlimited,
    resetsAt: resetsAt.toISOString(),
    timeZone,
    features: CREDIT_COSTS,
  };
}

/**
 * A live subscription means unlimited learning, so the counter is not touched.
 * If the subscription cannot be read the child is not charged: a database
 * hiccup must not eat a family's day.
 */
async function isUnlimited(admin, childId) {
  const { data: child, error } = await admin.from('children')
    .select('parent_user_id')
    .eq('id', childId)
    .maybeSingle();
  if (error || !child?.parent_user_id) return false;
  try {
    const entitlement = await resolveParentEntitlement(admin, child.parent_user_id);
    return entitlement.plan !== 'free';
  } catch (entitlementError) {
    console.error('[credits] The subscription could not be read, so no credits were charged.', entitlementError?.message);
    return true;
  }
}

/** Which child, if any, is making this request. Guardians and tutors are not charged. */
export async function creditChildId(req) {
  const token = bearerToken(req);
  if (!token) return '';
  const admin = createServiceClient();
  if (!admin) return '';
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return '';
  return childIdForUser(data.user);
}

export async function readLearningCredits(childId, { now = new Date(), admin = createServiceClient() } = {}) {
  if (!admin || !childId) return null;
  const timeZone = creditTimeZone();
  const dateKey = creditDateKey(now, timeZone);
  const resetsAt = nextCreditResetAt(now, timeZone);

  if (await isUnlimited(admin, childId)) {
    return statusBody({ limit: DAILY_CREDIT_LIMIT, used: 0, remaining: 0, timeZone, resetsAt, unlimited: true });
  }

  const { data, error } = await admin.from('child_daily_credits')
    .select('credits_used')
    .eq('child_id', childId)
    .eq('credit_date', dateKey)
    .maybeSingle();
  if (error) {
    console.error('[credits] The credit balance could not be read.', error.message);
    return statusBody({ limit: DAILY_CREDIT_LIMIT, used: 0, remaining: DAILY_CREDIT_LIMIT, timeZone, resetsAt });
  }

  const used = Number(data?.credits_used || 0);
  return statusBody({
    limit: DAILY_CREDIT_LIMIT,
    used,
    remaining: Math.max(DAILY_CREDIT_LIMIT - used, 0),
    timeZone,
    resetsAt,
  });
}

/**
 * Spends credits for one action. Returns the new balance, or `exhausted` when
 * the action must be refused. An unreadable counter lets the action through and
 * says so in the log rather than stopping a lesson.
 */
export async function spendLearningCredits(childId, feature, { now = new Date(), admin = createServiceClient() } = {}) {
  const cost = CREDIT_COSTS[feature];
  if (!Number.isFinite(cost)) throw new TypeError(`Unknown credit feature: ${feature}`);
  if (!admin || !childId) return null;

  const timeZone = creditTimeZone();
  const dateKey = creditDateKey(now, timeZone);
  const resetsAt = nextCreditResetAt(now, timeZone);

  if (await isUnlimited(admin, childId)) {
    return {
      exhausted: false,
      cost,
      feature,
      status: statusBody({ limit: DAILY_CREDIT_LIMIT, used: 0, remaining: 0, timeZone, resetsAt, unlimited: true }),
    };
  }

  const { data, error } = await admin.rpc('consume_learning_credits', {
    p_child_id: childId,
    p_credit_date: dateKey,
    p_cost: cost,
    p_limit: DAILY_CREDIT_LIMIT,
  });

  if (error) {
    console.error('[credits] The credit counter failed, so this action was not charged.', error.message);
    return {
      exhausted: false,
      cost,
      feature,
      status: statusBody({ limit: DAILY_CREDIT_LIMIT, used: 0, remaining: DAILY_CREDIT_LIMIT, timeZone, resetsAt }),
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  const used = Number(row?.used || 0);
  const remaining = Number(row?.remaining ?? Math.max(DAILY_CREDIT_LIMIT - used, 0));

  return {
    exhausted: row?.allowed !== true,
    cost,
    feature,
    status: statusBody({ limit: DAILY_CREDIT_LIMIT, used, remaining, timeZone, resetsAt }),
  };
}

/** The body every endpoint returns when a child has run out for the day. */
export function creditExhaustedBody(result) {
  const feature = CREDIT_FEATURE_LABELS[result?.feature] || 'Learning';
  return {
    error: `${feature} needs credits and today's 1000 are used up. Come back after midnight for a fresh 1000, or ask a grown-up about a monthly or yearly plan for unlimited learning.`,
    code: 'credits_exhausted',
    credits: result?.status || null,
  };
}

/**
 * Charges one action for the learner behind the request and answers 402 when the
 * day is spent. Returns true when it has already replied, so a handler can stop
 * with `if (await chargeAndRespond(...)) return;`.
 *
 * Guardians, tutors and signed-out visitors are never charged, and a database
 * problem lets the action through, because a lesson must not stop for it.
 */
export async function chargeAndRespond(req, res, feature, sendJson, {
  resolveChild = creditChildId,
  spend = spendLearningCredits,
} = {}) {
  const childId = await resolveChild(req);
  if (!childId) return false;
  const result = await spend(childId, feature);
  if (!result || !result.exhausted) return false;
  sendJson(res, 402, creditExhaustedBody(result));
  return true;
}
