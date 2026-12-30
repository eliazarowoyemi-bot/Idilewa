import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  getSystemOverview,
  redactSystemMessage,
  systemConfig,
  systemSince,
} from '../admin/server/system.js';

const apiSource = await readFile(new URL('../admin/api/[...path].js', import.meta.url), 'utf8');
const systemSource = await readFile(new URL('../admin/server/system.js', import.meta.url), 'utf8');
const frontendSource = await readFile(new URL('../admin/src/main.jsx', import.meta.url), 'utf8');
const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');

test('system windows and redaction are deterministic', () => {
  const now = new Date('2026-12-29T12:00:00.000Z');
  assert.equal(systemSince(24, now), '2026-12-28T12:00:00.000Z');
  assert.equal(redactSystemMessage('api_key=super-secret value'), 'api_key=[redacted] value');
  assert.equal(redactSystemMessage('token: abc123'), 'token: [redacted]');
  assert.equal(redactSystemMessage('x'.repeat(600)).length, 500);
});

test('system checks expose only boolean readiness and public origin', () => {
  const config = systemConfig();
  assert.equal(typeof config.database.configured, 'boolean');
  assert.equal(typeof config.auth.configured, 'boolean');
  assert.equal(typeof config.sessionSecret.configured, 'boolean');
  assert.ok(config.adminOrigin.value === null || typeof config.adminOrigin.value === 'string');
  assert.equal(config.database.value, undefined);
});

test('the system API is restricted to operations, security and audit roles', () => {
  assert.match(apiSource, /path === 'system'/);
  assert.match(apiSource, /getSystemOverview\(/);
  assert.match(apiSource, /authenticate\(req, \['super_admin', 'operations', 'auditor'\]\)/);
  assert.match(apiSource, /resourceType: 'system_health'/);
  assert.doesNotMatch(systemSource, /metadata/i);
});

test('the System health screen shows checks, throughput and events', () => {
  assert.match(frontendSource, /function SystemHealth\(/);
  assert.match(frontendSource, /api\('system'\)/);
  assert.match(frontendSource, /Service checks/);
  assert.match(frontendSource, /Recent system events/);
  assert.match(frontendSource, /roles: \['super_admin', 'operations', 'auditor'\]/);
  assert.match(readme, /Phase 5 scope: System health/);
  assert.match(readme, /GET \/api\/system/);
});

test('the system service reports health without secrets or event metadata', async (t) => {
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
  process.env.ADMIN_SESSION_SECRET = '12345678901234567890123456789012';
  process.env.ADMIN_AUDIT_SALT = 'audit-salt';
  process.env.ADMIN_ORIGIN = 'https://admin.example.com';
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url) => {
    requests.push(String(url));
    const parsed = new URL(String(url));
    const table = parsed.pathname.split('/').pop();
    if (table === 'system_events' && parsed.searchParams.get('order')) {
      return new Response(JSON.stringify([{ id: 's1', occurred_at: '2026-12-29T09:00:00.000Z', severity: 'error', source: 'stripe', event_type: 'billing.webhook_failed', message: 'secret=never-show', metadata: { key: 'never' } }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/2' } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await getSystemOverview();
  assert.equal(result.stats.activity24h, 2);
  assert.equal(result.stats.systemErrors24h, 2);
  assert.equal(result.stats.billingWebhooks24h, 2);
  assert.equal(result.checks.database.ok, true);
  assert.equal(result.checks.adminOrigin.value, 'https://admin.example.com');
  assert.equal(result.systemEvents[0].message, 'secret=[redacted]');
  assert.equal(result.systemEvents[0].metadata, undefined);
  assert.ok(requests.some((request) => request.includes('system_events')));
});
