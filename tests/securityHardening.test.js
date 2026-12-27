import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  getAllowedOrigins,
  getClientAddress,
  isSameOrigin,
} from '../src/server/requestGuard.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(repoRoot, path), 'utf8');
const vercel = JSON.parse(read('vercel.json'));

function headersFor(source) {
  const block = (vercel.headers || []).find((entry) => entry.source === source);
  return Object.fromEntries((block?.headers || []).map((h) => [h.key, h.value]));
}

const request = (headers = {}, remoteAddress = '203.0.113.7') => ({ headers, socket: { remoteAddress } });

test('the site ships a real content security policy, not just framing', () => {
  const csp = headersFor('/(.*)')['Content-Security-Policy'];
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /frame-ancestors 'self'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /script-src [^;]*'self'/);
  assert.match(csp, /connect-src [^;]*https:\/\/\*\.supabase\.co/);
  assert.match(csp, /upgrade-insecure-requests/);
  // Nothing may fall back to a wildcard script source.
  assert.equal(/script-src[^;]*\*[^.]/.test(csp), false);
});

test('browsers are told not to sniff, frame, or leak this site elsewhere', () => {
  const headers = headersFor('/(.*)');
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['X-Frame-Options'], 'SAMEORIGIN');
  assert.equal(headers['X-Permitted-Cross-Domain-Policies'], 'none');
  assert.equal(headers['Cross-Origin-Resource-Policy'], 'same-origin');
  assert.match(headers['Strict-Transport-Security'], /max-age=\d{6,}/);
  assert.match(headers['Referrer-Policy'], /strict-origin-when-cross-origin/);
});

test('cross-origin callers are rejected and this site is accepted', () => {
  assert.equal(isSameOrigin(request({ origin: 'https://idilewa.com' })), true);
  assert.equal(isSameOrigin(request({ origin: 'https://www.idilewa.com' })), true);
  assert.equal(isSameOrigin(request({ origin: 'https://idilewa-git-main-idilewa1.vercel.app' })), true);
  assert.equal(isSameOrigin(request({ referer: 'https://idilewa.com/educator-portal' })), true);
  assert.equal(isSameOrigin(request({})), true, 'same-origin fetches may omit Origin');

  assert.equal(isSameOrigin(request({ origin: 'https://evil.example' })), false);
  assert.equal(isSameOrigin(request({ origin: 'https://idilewa.com.evil.example' })), false);
  assert.equal(isSameOrigin(request({ origin: 'null' })), false);
  assert.equal(isSameOrigin(request({ origin: 'http://idilewa.com' })), false);
  assert.equal(isSameOrigin(request({ referer: 'https://evil.example/x' })), false);
});

test('the allowed origin list is explicit and never a wildcard', () => {
  const origins = getAllowedOrigins();
  assert.ok(origins.includes('https://idilewa.com'));
  assert.equal(origins.some((origin) => origin.includes('*')), false);
});

test('the client address prefers the forwarded header and never throws', () => {
  assert.equal(getClientAddress(request({ 'x-forwarded-for': '198.51.100.9, 10.0.0.1' })), '198.51.100.9');
  assert.equal(getClientAddress(request({})), '203.0.113.7');
  assert.equal(getClientAddress({ headers: {} }), 'unknown');
});

test('the paid and privileged endpoints run through the request guard', () => {
  const guarded = [
    ['api/code/run.js', /scope: 'code-run'/],
    ['api/translate.js', /scope: 'translate'/],
    ['api/plotweaver/[...path].js', /scope: 'plotweaver'/],
  ];
  for (const [file, scope] of guarded) {
    const source = read(file);
    assert.match(source, /guardApiRequest/, `${file} must call the request guard`);
    assert.match(source, scope, `${file} must declare its own throttle scope`);
    assert.match(source, /if \(guard === undefined\) return/, `${file} must stop when the guard refuses`);
  }
});

test('the guard throttles, caps bodies and can demand a signed-in role', () => {
  const source = read('src/server/requestGuard.js');
  assert.match(source, /consume_ai_conversation_rate_limit/);
  assert.match(source, /p_max_requests: limit/);
  assert.match(source, /p_window_seconds: windowSeconds/);
  // guardian_rate_limit whitelists guardian action names and answers false for
  // anything else, which would throttle every endpoint that used it.
  assert.equal(/rpc\('guardian_rate_limit'/.test(source), false);
  assert.match(source, /hashBucket\(scope, getClientAddress\(req\)\)/, 'each endpoint needs its own bucket');
  assert.match(source, /requireAuthenticatedProfile/);
  assert.match(source, /Retry-After/);
  assert.match(source, /no-store/);
  assert.match(source, /maxBodyBytes/);
  assert.match(source, /skipOriginCheck/);
});

test('the devtools deterrent never costs a visitor their page', () => {
  const source = read('src/devtoolsGuard.js');
  // A previous version redirected anyone whose window was 160px wider than the
  // viewport, which fired for browser sidebars, zoom and tablets.
  assert.equal(/location\.(replace|assign|href)/.test(source), false, 'the guard must never navigate');
  assert.equal(/setInterval/.test(source), false, 'the guard must not poll window size');
  assert.equal(/outerWidth|outerHeight/.test(source), false, 'window-size heuristics misfire on real visitors');
  assert.match(source, /preventDefault/, 'it should only swallow the shortcut itself');
});

test('no server secret is baked into the browser bundle', () => {
  const dist = join(repoRoot, 'dist');
  if (!existsSync(dist)) return; // the bundle is checked after a build
  const forbidden = [
    /service_role/i,
    /SUPABASE_SECRET_KEY/,
    /SUPABASE_SERVICE_ROLE_KEY/,
    /sk_live_[A-Za-z0-9]/,
    /sk_test_[A-Za-z0-9]/,
    /BREVO_API|IDILEWA_BREVO/,
    /PLOTWEAVER_API_KEY/,
    /JUDGE0_[A-Z_]*KEY/,
    /STRIPE_SECRET/,
    /AI_RATE_LIMIT_HMAC_KEY/,
  ];
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|css|html|json|map)$/.test(entry.name)) {
        const text = readFileSync(full, 'utf8');
        for (const pattern of forbidden) {
          if (pattern.test(text)) offenders.push(`${full.replace(repoRoot, '')} → ${pattern}`);
        }
      }
    }
  };
  walk(dist);
  assert.deepEqual(offenders, [], 'server credentials must never reach the browser bundle');
});

test('the speech XP ledger cannot be called with the public anon key', () => {
  const sql = read('supabase/migrations/20261227090000_speech_xp_awards.sql');
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.award_speech_xp\([^)]*\)\s+FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.award_speech_xp\([^)]*\)\s+TO service_role;/);
  assert.match(sql, /auth\.role\(\) IS DISTINCT FROM 'service_role'/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.speech_xp_awards FROM anon, authenticated;/);
});
