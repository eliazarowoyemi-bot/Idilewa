import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { getSettingsOverview, roleMatrix } from '../admin/server/settings.js';

const apiSource = await readFile(new URL('../admin/api/[...path].js', import.meta.url), 'utf8');
const settingsSource = await readFile(new URL('../admin/server/settings.js', import.meta.url), 'utf8');
const frontendSource = await readFile(new URL('../admin/src/main.jsx', import.meta.url), 'utf8');
const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');

test('the role matrix covers every admin role and returns copies', () => {
  const roles = roleMatrix();
  assert.deepEqual(roles.map((entry) => entry.role), ['super_admin', 'operations', 'finance', 'safeguarding', 'auditor']);
  roles[0].access.push('mutated');
  assert.equal(roleMatrix()[0].access.includes('mutated'), false);
});

test('the settings API is Super Admin only and audited', () => {
  assert.match(apiSource, /path === 'settings'/);
  assert.match(apiSource, /getSettingsOverview\(/);
  assert.match(apiSource, /authenticate\(req, \['super_admin'\]\)/);
  assert.match(apiSource, /resourceType: 'settings'/);
  assert.doesNotMatch(settingsSource, /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['"`]/);
  assert.doesNotMatch(settingsSource, /process\.env\.(SUPABASE_SERVICE_ROLE_KEY|ADMIN_SESSION_SECRET)\s*\)/);
});

test('the Settings screen shows role, policy and environment readiness', () => {
  assert.match(frontendSource, /function Settings\(/);
  assert.match(frontendSource, /api\('settings'\)/);
  assert.match(frontendSource, /Role matrix/);
  assert.match(frontendSource, /Session and sign-in/);
  assert.match(frontendSource, /Read-only in this build/);
  assert.match(frontendSource, /roles: \['super_admin'\]/);
  assert.match(readme, /Phase 5 scope: Settings/);
  assert.match(readme, /GET \/api\/settings/);
});

test('the settings service returns policy and admins without secret values', async (t) => {
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
  process.env.ADMIN_SESSION_SECRET = '12345678901234567890123456789012';
  process.env.ADMIN_AUDIT_SALT = 'audit-salt';
  process.env.ADMIN_ORIGIN = 'https://admin.example.com';
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    const parsed = new URL(String(url));
    const table = parsed.pathname.split('/').pop();
    if (table === 'admin_users') {
      return new Response(JSON.stringify([{ user_id: 'a1', email: 'owner@example.com', display_name: 'Owner', role: 'super_admin', status: 'active', mfa_required: true, last_seen_at: null, created_at: null }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await getSettingsOverview();
  assert.equal(result.stats.activeAdmins, 1);
  assert.equal(result.stats.mfaRequired, 1);
  assert.equal(result.roles.length, 5);
  assert.equal(result.policy.sessionTtlHours, 8);
  assert.equal(result.policy.sessionCookie, 'idilewa_admin_session');
  assert.equal(result.environment.database.configured, true);
  assert.equal(JSON.stringify(result).includes('12345678901234567890123456789012'), false);
  assert.equal(JSON.stringify(result).includes('audit-salt'), false);
});
