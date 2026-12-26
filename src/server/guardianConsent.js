import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { BrevoEmailError, sendBrevoEmail } from './brevoEmail.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class GuardianConsentError extends Error {
  constructor(statusCode, message, code = '') {
    super(message);
    this.name = 'GuardianConsentError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function normalizeEmail(value) {
  if (typeof value !== 'string') {
    throw new GuardianConsentError(400, 'Enter a valid email address.');
  }
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new GuardianConsentError(400, 'Enter a valid email address.');
  }
  return email;
}

export function normalizeEducatorInviteCode(value) {
  if (typeof value !== 'string') {
    throw new GuardianConsentError(400, 'Enter a valid educator invitation code.');
  }
  const code = value.trim().toUpperCase();
  if (code.length < 8 || code.length > 64 || !/^[A-Z0-9-]+$/.test(code)) {
    throw new GuardianConsentError(400, 'Enter a valid educator invitation code.');
  }
  return code;
}

// Every server route must read the same variable names. Deployments carry either
// the legacy pair (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) or the names the
// Supabase/Vercel integration injects (NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY),
// and a route that knows only one pair silently reports itself unconfigured.
export function readSupabaseAdminConfig() {
  const url = process.env.SUPABASE_URL
    || process.env.SUPABASE_PUBLIC_URL
    || process.env.NEXT_PUBLIC_SUPABASE_URL
    || process.env.VITE_SUPABASE_PROJECT_URL
    || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY
    || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ''), key };
}

export function createGuardianAdmin() {
  const config = readSupabaseAdminConfig();
  if (!config) {
    throw new GuardianConsentError(503, 'Supabase server access is not configured yet.');
  }
  return createClient(config.url, config.key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function getTokenSecret() {
  const secret = process.env.GUARDIAN_TOKEN_SECRET;
  if (!secret || secret.length < 32) {
    throw new GuardianConsentError(503, 'Guardian approval is not configured yet.');
  }
  return secret;
}

export function hashGuardianValue(value) {
  return createHmac('sha256', getTokenSecret()).update(value).digest('hex');
}

export function createApprovalToken() {
  return randomBytes(32).toString('base64url');
}

export function createAccessCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function readJsonBody(req) {
  let body = req.body;
  const contentLength = Number(req.headers?.['content-length'] || 0);
  if (Number.isFinite(contentLength) && contentLength > 8_192) {
    throw new GuardianConsentError(413, 'The request is too large.');
  }
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      throw new GuardianConsentError(400, 'The request body must be valid JSON.');
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new GuardianConsentError(400, 'A JSON request body is required.');
  }
  if (Buffer.byteLength(JSON.stringify(body), 'utf8') > 8_192) {
    throw new GuardianConsentError(413, 'The request is too large.');
  }
  return body;
}

export function getClientAddress(req) {
  const forwarded = req.headers?.['x-vercel-forwarded-for'] || req.headers?.['x-forwarded-for'];
  const values = Array.isArray(forwarded) ? forwarded : [forwarded];
  const addresses = values.filter((value) => typeof value === 'string').join(',').split(',');
  const address = addresses.at(-1)?.trim();
  return address && address.length <= 64 ? address : null;
}

export function readFormBody(req) {
  const contentLength = Number(req.headers?.['content-length'] || 0);
  if (Number.isFinite(contentLength) && contentLength > 8_192) {
    throw new GuardianConsentError(413, 'The approval form is too large.');
  }
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    if (Buffer.byteLength(JSON.stringify(req.body), 'utf8') > 8_192) {
      throw new GuardianConsentError(413, 'The approval form is too large.');
    }
    return req.body;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > 8_192) {
      throw new GuardianConsentError(413, 'The approval form is too large.');
    }
    return Object.fromEntries(new URLSearchParams(req.body));
  }
  return {};
}

/**
 * Action names the guardian_rate_limit function was created with. It answers
 * FALSE for anything else, and a FALSE is indistinguishable from "over the
 * limit", so an action missing from the database would lock every caller out.
 * Anything outside this list goes through the generic bucket counter instead.
 */
const NATIVE_RATE_LIMIT_ACTIONS = new Set([
  'request', 'verify', 'request_ip', 'verify_ip', 'approve_ip',
  'educator_verify', 'educator_verify_ip',
  'educator_connection_request', 'educator_connection_request_ip',
  'educator_connection_decision_ip', 'auth_email_code', 'auth_email_code_ip',
  'educator_google_signup', 'educator_google_signup_ip',
  'contact_ip', 'contact_email', 'contact_global',
]);

/**
 * The generic counter takes any bucket hash, so a new action needs no
 * migration. A limit that cannot be checked is skipped rather than thrown:
 * a database hiccup must never stand between a family and their lessons.
 */
async function consumeGenericBucket(admin, bucketHash, limit, windowSeconds) {
  const { data, error } = await admin.rpc('consume_ai_conversation_rate_limit', {
    p_bucket_hash: bucketHash,
    p_max_requests: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error('[rate-limit] The bucket counter failed, so this check was skipped.', error.message);
    return;
  }
  if (data !== true) {
    throw new GuardianConsentError(429, 'Too many attempts. Please wait before trying again.');
  }
}

export async function enforceGuardianRateLimit(admin, email, action, limit, windowSeconds) {
  const bucketHash = hashGuardianValue(`${action}:${email}`);
  if (!NATIVE_RATE_LIMIT_ACTIONS.has(action)) {
    return consumeGenericBucket(admin, bucketHash, limit, windowSeconds);
  }
  const { data, error } = await admin.rpc('guardian_rate_limit', {
    p_bucket_hash: bucketHash,
    p_action: action,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    throw new GuardianConsentError(503, 'Guardian approval is temporarily unavailable.');
  }
  if (data !== true) {
    throw new GuardianConsentError(429, 'Too many attempts. Please wait before trying again.');
  }
}

export function getProductionOrigin() {
  const vercelHosts = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ].filter((host) => typeof host === 'string' && host.trim());
  const candidates = [
    process.env.APP_BASE_URL,
    ...vercelHosts.map((host) => (/^https?:\/\//i.test(host) ? host : `https://${host}`)),
  ];

  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate.trim()) continue;
    try {
      const origin = new URL(candidate.trim());
      if (origin.protocol === 'https:' && !origin.username && !origin.password && origin.pathname === '/') {
        return origin.origin;
      }
    } catch {
      continue;
    }
  }

  throw new GuardianConsentError(503, 'Guardian approval is not configured yet.');
}

export async function sendGuardianEmail({ to, subject, html, text, replyTo }) {
  try {
    await sendBrevoEmail({ to, subject, html, text, replyTo });
  } catch (error) {
    const statusCode = error instanceof BrevoEmailError ? error.statusCode : undefined;
    console.error('[email] Brevo delivery failed.', {
      statusCode,
      reason: error instanceof BrevoEmailError ? error.reason : undefined,
    });
    // A rejected key or blocked account will not fix itself on a retry.
    if (statusCode === 401 || statusCode === 403) {
      throw new GuardianConsentError(503, 'Email sending is not set up right now. Please contact Idilewa support.');
    }
    throw new GuardianConsentError(502, 'The email could not be sent. Please try again later.');
  }
}

export function escapeEmailHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

export function sendGuardianJson(res, statusCode, body) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(statusCode).json(body);
}

export function sendGuardianHtml(res, statusCode, html) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  res.status(statusCode).send(html);
}

export function renderApprovalPage({ token, learnerAlias, tutorRequested }) {
  const safeAlias = escapeEmailHtml(learnerAlias);
  const tutorSummary = tutorRequested
    ? '<p>The learner has requested approval to connect with one selected tutor. You can approve or decline that separate connection below.</p>'
    : '';
  const tutorCheck = tutorRequested
    ? '<label><input type="checkbox" name="tutorConsent" value="yes"> I separately approve the requested tutor connection.</label>'
    : '';
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Review Idilewa guardian request</title><style>body{font:16px/1.6 'Nunito',sans-serif;background:#f7faf6;color:#183326;margin:0;padding:24px}.card{max-width:620px;margin:8vh auto;background:white;padding:clamp(24px,5vw,42px);border-radius:20px;box-shadow:0 16px 45px #18332618}h1{line-height:1.15}label{display:flex;gap:12px;margin:18px 0;align-items:flex-start}input{margin-top:5px;accent-color:#15764a}button{background:#15764a;color:white;border:0;border-radius:999px;padding:14px 20px;font:inherit;font-weight:700;cursor:pointer}.notice{color:#56665b;font-size:14px}</style><main class="card"><p>Idilewa · Family approval</p><h1>Review this learning request</h1><p>${safeAlias} is asking for a supervised Idilewa learning account.</p>${tutorSummary}<p>Review the privacy notice and decide whether to approve. Approval sends a short-lived sign-up code to the learner’s email address. This confirms your click, not your legal identity or authority.</p><form method="post"><input type="hidden" name="token" value="${escapeEmailHtml(token)}"><label><input type="checkbox" name="authority" value="yes" required> I am the learner’s parent or legal guardian, or am legally authorized to act for them.</label><label><input type="checkbox" name="accountConsent" value="yes" required> I have reviewed the information and approve this supervised learning account.</label>${tutorCheck}<label><input type="checkbox" name="privacyReviewed" value="yes" required> I understand the approval code expires and can only be used for this learner’s account.</label><button type="submit">Approve and email the learner’s code</button></form><p class="notice">If you did not request this, close this page. No approval is recorded until you submit this form.</p></main></html>`;
}

export function renderApprovalResult(message) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Idilewa approval</title><style>body{font:16px/1.6 'Nunito',sans-serif;background:#f7faf6;color:#183326;margin:0;padding:24px}.card{max-width:620px;margin:8vh auto;background:white;padding:clamp(24px,5vw,42px);border-radius:20px;box-shadow:0 16px 45px #18332618}h1{line-height:1.15}</style><main class="card"><p>Idilewa · Family approval</p><h1>Thank you</h1><p>${escapeEmailHtml(message)}</p></main></html>`;
}
