import { createHmac } from 'node:crypto';


const FALLBACK_ORIGINS = ['https://idilewa.com', 'https://www.idilewa.com'];
const MEMORY_LIMIT_BUCKETS = new Map();
const MEMORY_BUCKET_CEILING = 5_000;

function readEnvOrigin(name) {
  const raw = process.env[name]?.trim();
  if (!raw) return '';
  try {
    return new URL(raw.startsWith('http') ? raw : `https://${raw}`).origin;
  } catch {
    return '';
  }
}

/**
 * Origins the browser is allowed to call this API from. The app is served from
 * idilewa.com, its previews and localhost; anything else is a third party
 * driving the endpoint on a victim's behalf.
 */
export function getAllowedOrigins() {
  const configured = [
    readEnvOrigin('APP_BASE_URL'),
    readEnvOrigin('VERCEL_PROJECT_PRODUCTION_URL'),
    readEnvOrigin('VERCEL_URL'),
    readEnvOrigin('VERCEL_BRANCH_URL'),
  ].filter(Boolean);
  const local = process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173', 'http://localhost:3000'];
  return [...new Set([...FALLBACK_ORIGINS, ...configured, ...local])];
}

export function isSameOrigin(req) {
  const source = String(req.headers?.origin || req.headers?.referer || '').trim();
  if (!source) return true;
  let origin = '';
  try {
    origin = new URL(source).origin;
  } catch {
    return false;
  }
  if (getAllowedOrigins().includes(origin)) return true;
  // Vercel preview deployments of this project.
  return /^https:\/\/idilewa[a-z0-9-]*\.vercel\.app$/.test(origin);
}

export function getClientAddress(req) {
  const forwarded = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  const direct = req.socket?.remoteAddress || req.connection?.remoteAddress || '';
  return forwarded || direct || 'unknown';
}

function hashBucket(scope, identity) {
  const secret = process.env.RATE_LIMIT_HMAC_KEY?.trim()
    || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    || 'idilewa-rate-limit';
  return createHmac('sha256', secret).update(`${scope}:${identity}`).digest('hex');
}

function consumeMemoryBucket(bucket, limit, windowSeconds) {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const entry = MEMORY_LIMIT_BUCKETS.get(bucket);
  if (!entry || now - entry.start >= windowMs) {
    if (MEMORY_LIMIT_BUCKETS.size > MEMORY_BUCKET_CEILING) MEMORY_LIMIT_BUCKETS.clear();
    MEMORY_LIMIT_BUCKETS.set(bucket, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

/**
 * Durable per-caller throttle. Uses the generic Postgres counter shared with the
 * AI conversation endpoint, keyed by a hash that already includes the scope, and
 * falls back to a per-instance counter if the database is unreachable so that an
 * outage cannot turn into an open door.
 *
 * guardian_rate_limit is deliberately not used here: it rejects any action name
 * outside its guardian whitelist and answers false, which would throttle every
 * caller of every other endpoint.
 */
export async function consumeRateLimit(req, scope, limit, windowSeconds) {
  const bucket = hashBucket(scope, getClientAddress(req));
  try {
    const { createGuardianAdmin } = await import('./guardianConsent.js');
    const admin = createGuardianAdmin();
    const { data, error } = await admin.rpc('consume_ai_conversation_rate_limit', {
      p_bucket_hash: bucket,
      p_max_requests: limit,
      p_window_seconds: windowSeconds,
    });
    if (!error && typeof data === 'boolean') return data;
  } catch {
    // Fall through to the in-memory counter.
  }
  return consumeMemoryBucket(bucket, limit, windowSeconds);
}

function sendGuardJson(res, status, body, headers = {}) {
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(body);
}

function sendGuardError(res, status, message, headers = {}) {
  return sendGuardJson(res, status, { error: message }, headers);
}

/**
 * One entry point for the endpoints that are reachable without a session.
 * Rejects foreign origins, unlisted methods, oversized bodies and callers that
 * exceed their quota, and optionally demands a signed-in profile.
 */
export async function guardApiRequest(req, res, options = {}) {
  const {
    methods = ['GET'],
    scope = 'api',
    limit = 60,
    windowSeconds = 60,
    roles = null,
    maxBodyBytes = 0,
    skipOriginCheck = false,
    skipRateLimit = false,
  } = options;

  const method = String(req.method || 'GET').toUpperCase();
  if (!methods.includes(method)) {
    return sendGuardError(res, 405, 'Method not allowed.', { Allow: methods.join(', ') });
  }

  if (!skipOriginCheck && !isSameOrigin(req)) {
    return sendGuardError(res, 403, 'This endpoint only accepts requests from idilewa.com.');
  }

  if (maxBodyBytes > 0) {
    const declared = Number(req.headers?.['content-length'] || 0);
    const actual = req.body ? Buffer.byteLength(typeof req.body === 'string' ? req.body : JSON.stringify(req.body), 'utf8') : 0;
    if ((Number.isFinite(declared) && declared > maxBodyBytes) || actual > maxBodyBytes) {
      return sendGuardError(res, 413, 'The request body is too large.');
    }
  }

  let profile = null;
  if (Array.isArray(roles) && roles.length > 0) {
    const { requireAuthenticatedProfile } = await import('./authenticatedRequest.js');
    try {
      ({ profile } = await requireAuthenticatedProfile(req, roles));
    } catch (error) {
      const statusCode = Number(error?.statusCode) || 500;
      const message = error?.statusCode ? error.message : 'The request could not be completed.';
      return sendGuardError(res, statusCode, message);
    }
  }

  if (!skipRateLimit) {
    const allowed = await consumeRateLimit(req, scope, limit, windowSeconds);
    if (!allowed) {
      return sendGuardError(res, 429, 'Too many requests. Wait a moment and try again.', { 'Retry-After': String(windowSeconds) });
    }
  }

  return { profile };
}
