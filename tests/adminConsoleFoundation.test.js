import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { EVENT_TYPES } from '../admin/server/constants.js';
import { normalizeActivityEvent } from '../admin/server/events.js';
import { hashValue, isValidEmail, normalizeEmail, parseCookies } from '../admin/server/http.js';

const migration = await readFile(new URL('../supabase/migrations/20261229130000_admin_console_foundation.sql', import.meta.url), 'utf8');
const adminPackage = await readFile(new URL('../admin/package.json', import.meta.url), 'utf8');
const adminReadme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');
const sessionSource = await readFile(new URL('../admin/server/session.js', import.meta.url), 'utf8');
const apiSource = await readFile(new URL('../admin/api/[...path].js', import.meta.url), 'utf8');
const auditSource = await readFile(new URL('../admin/server/audit.js', import.meta.url), 'utf8');
const frontendSource = await readFile(new URL('../admin/src/main.jsx', import.meta.url), 'utf8');

test('admin schema owns roles, sessions, activity and append-only audit tables', () => {
  for (const table of [
    'admin_users',
    'admin_sessions',
    'admin_login_attempts',
    'activity_events',
    'system_events',
    'admin_audit_log',
  ]) {
    assert.match(migration, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`), `${table} must exist`);
  }
  assert.match(migration, /role IN \('super_admin', 'operations', 'finance', 'safeguarding', 'auditor'\)/);
  assert.match(migration, /ALTER TABLE public\.activity_events ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /REVOKE ALL ON public\.activity_events FROM anon, authenticated/);
  assert.match(migration, /activity_events_append_only/);
  assert.match(migration, /admin_audit_log_append_only/);
  assert.match(migration, /GRANT SELECT, INSERT ON public\.admin_audit_log TO service_role/);
  assert.doesNotMatch(migration, /CREATE POLICY[^;]+admin_audit_log/i);
});

test('admin roles and event taxonomy are explicit', () => {
  assert.ok(EVENT_TYPES.includes('auth.signin'));
  assert.ok(EVENT_TYPES.includes('auth.signout'));
  assert.ok(EVENT_TYPES.includes('learning.lesson_completed'));
  assert.ok(EVENT_TYPES.includes('tutoring.lesson_started'));
  assert.ok(EVENT_TYPES.includes('payment.succeeded'));
  assert.ok(EVENT_TYPES.includes('admin.export'));
  assert.equal(new Set(EVENT_TYPES).size, EVENT_TYPES.length);
});

test('activity event normalizer rejects unknown event names and keeps metadata', () => {
  const event = normalizeActivityEvent({
    eventType: 'auth.signout',
    actorRole: 'child',
    entityType: 'user',
    entityId: 'abc',
    metadata: { route: '/#/learning' },
  });
  assert.equal(event.event_type, 'auth.signout');
  assert.equal(event.actor_role, 'child');
  assert.deepEqual(event.metadata, { route: '/#/learning' });
  assert.throws(() => normalizeActivityEvent({ eventType: 'auth.unknown' }), /Unknown activity event type/);
});

test('admin session cookie is opaque, signed, HttpOnly and server-side', () => {
  assert.match(sessionSource, /HttpOnly/);
  assert.match(sessionSource, /SameSite=Lax/);
  assert.match(sessionSource, /createHmac\('sha256'/);
  assert.match(sessionSource, /admin_sessions/);
  assert.doesNotMatch(sessionSource, /SUPABASE_SERVICE_ROLE_KEY\s*[,)]/);
  assert.doesNotMatch(frontendSource, /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/);
});

test('admin API guards every data route and logs views', () => {
  assert.match(apiSource, /authenticate\(req/);
  assert.match(apiSource, /authenticate\(req, \['super_admin'\]\)/);
  assert.match(apiSource, /authenticate\(req, \['super_admin', 'auditor'\]\)/);
  assert.match(auditSource, /admin\.login_failed/);
  assert.match(apiSource, /recordAudit\(admin, req, 'admin\.view'/);
  assert.match(apiSource, /recentLoginFailures/);
});

test('email, cookie and hash helpers are deterministic and bounded', () => {
  assert.equal(normalizeEmail('  Admin@Example.COM '), 'admin@example.com');
  assert.equal(isValidEmail('admin@example.com'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.deepEqual(parseCookies('a=1; b=hello%20world'), { a: '1', b: 'hello world' });
  assert.equal(hashValue('same', 'salt'), hashValue('same', 'salt'));
  assert.notEqual(hashValue('same', 'salt'), hashValue('same', 'other'));
});

test('admin app is a separate build with no public-site import', () => {
  assert.match(adminPackage, /"name": "idilewa-admin"/);
  assert.match(adminPackage, /"build": "vite build"/);
  assert.doesNotMatch(adminPackage, /idilewa\.com/);
  assert.match(adminReadme, /admin\.idilewa\.com/);
  assert.match(adminReadme, /separate Vercel project/);
});
