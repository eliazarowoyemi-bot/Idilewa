import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  adminAccount,
  countAdminsByRole,
  getSecurityOverview,
  securitySince,
} from '../admin/server/security.js';

const apiSource = await readFile(new URL('../admin/api/[...path].js', import.meta.url), 'utf8');
const securitySource = await readFile(new URL('../admin/server/security.js', import.meta.url), 'utf8');
const frontendSource = await readFile(new URL('../admin/src/main.jsx', import.meta.url), 'utf8');
const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');

test('security window and role counts are deterministic', () => {
  const now = new Date('2026-12-29T12:00:00.000Z');
  assert.equal(securitySince(now), '2026-12-28T12:00:00.000Z');
  assert.deepEqual(countAdminsByRole([
    { role: 'super_admin' },
    { role: 'super_admin' },
    { role: 'auditor' },
  ]), [{ role: 'super_admin', count: 2 }, { role: 'auditor', count: 1 }]);
  assert.deepEqual(adminAccount({ user_id: 'a1', email: 'a@example.com', display_name: 'Ada', role: 'auditor', status: 'active', mfa_required: 1, last_seen_at: null, created_at: null, token: 'secret' }), {
    userId: 'a1', email: 'a@example.com', displayName: 'Ada', role: 'auditor', status: 'active', mfaRequired: true, lastSeenAt: null, createdAt: null,
  });
});

test('the security API is restricted to security roles and audited', () => {
  assert.match(apiSource, /path === 'security'/);
  assert.match(apiSource, /getSecurityOverview\(/);
  assert.match(apiSource, /authenticate\(req, \['super_admin', 'auditor'\]\)/);
  assert.match(apiSource, /resourceType: 'security'/);
  assert.doesNotMatch(securitySource, /ip_hash|user_agent|session_id|metadata/i);
});

test('the Security & Audit screen shows sessions, failures and admin actions', () => {
  assert.match(frontendSource, /function Security\(/);
  assert.match(frontendSource, /api\('security'\)/);
  assert.match(frontendSource, /Who has the keys/);
  assert.match(frontendSource, /Recent admin audit/);
  assert.match(frontendSource, /roles: \['super_admin', 'auditor'\]/);
  assert.match(readme, /Phase 5 scope: Security & Audit/);
  assert.match(readme, /GET \/api\/security/);
});

test('the security service returns admin posture without tokens or request metadata', async (t) => {
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url) => {
    requests.push(String(url));
    const parsed = new URL(String(url));
    const table = parsed.pathname.split('/').pop();
    if (table === 'admin_users' && parsed.searchParams.get('select')) {
      return new Response(JSON.stringify([
        { user_id: 'a1', email: 'owner@example.com', display_name: 'Owner', role: 'super_admin', status: 'active', mfa_required: true, last_seen_at: '2026-12-29T09:00:00.000Z', created_at: '2026-12-01T09:00:00.000Z', token: 'never-return' },
        { user_id: 'a2', email: 'auditor@example.com', display_name: 'Auditor', role: 'auditor', status: 'suspended', mfa_required: false, last_seen_at: null, created_at: '2026-12-02T09:00:00.000Z' },
      ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'activity_events') {
      return new Response(JSON.stringify([{ id: 'e1', event_type: 'admin.login', occurred_at: '2026-12-29T09:00:00.000Z', actor_role: 'admin', source: 'server', metadata: { secret: 'never' } }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'admin_audit_log' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 1, created_at: '2026-12-29T09:00:00.000Z', admin_email: 'owner@example.com', action: 'admin.view', resource_type: 'overview', resource_id: null, ip_hash: 'never' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/2' } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await getSecurityOverview();
  assert.equal(result.stats.activeAdmins, 1);
  assert.equal(result.stats.suspendedAdmins, 1);
  assert.equal(result.stats.mfaRequired, 1);
  assert.equal(result.stats.activeSessions, 2);
  assert.equal(result.stats.loginFailures, 2);
  assert.equal(result.roleCounts[0].role, 'super_admin');
  assert.equal(result.admins[0].token, undefined);
  assert.equal(result.recentAudit[0].ip_hash, undefined);
  assert.equal(result.securityEvents[0].metadata, undefined);
  assert.equal(result.policy.sessionTtlHours, 8);
  assert.ok(requests.some((request) => request.includes('admin_sessions') && request.includes('revoked_at=is.null')));
});
