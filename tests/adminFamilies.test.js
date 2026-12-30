import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  familySince,
  getFamiliesOverview,
  groupChildren,
  normalizeFamilyDays,
  personRef,
} from '../admin/server/families.js';

const apiSource = await readFile(new URL('../admin/api/[...path].js', import.meta.url), 'utf8');
const familiesSource = await readFile(new URL('../admin/server/families.js', import.meta.url), 'utf8');
const frontendSource = await readFile(new URL('../admin/src/main.jsx', import.meta.url), 'utf8');
const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');

test('family ranges are bounded and produce a UTC window', () => {
  assert.equal(normalizeFamilyDays(1), 1);
  assert.equal(normalizeFamilyDays('30'), 30);
  assert.equal(normalizeFamilyDays(90), 90);
  assert.equal(normalizeFamilyDays(2), 7);
  assert.equal(normalizeFamilyDays('junk'), 7);
  const now = new Date('2026-12-29T12:00:00.000Z');
  assert.equal(familySince(7, now), '2026-12-22T12:00:00.000Z');
});

test('family people and children stay minimal', () => {
  assert.deepEqual(personRef({ id: 'p1', name: 'Parent Ada', role: 'parent', email: 'ada@example.com' }), { id: 'p1', name: 'Parent Ada', role: 'parent' });
  assert.equal(personRef(null), null);
  const profileById = new Map([['p1', { id: 'p1', name: 'Parent Ada', role: 'parent' }]]);
  assert.deepEqual(groupChildren([
    { id: 'c1', parent_user_id: 'p1', name: 'Child Bola', age_group: 'under_12', status: 'active', bio: 'private' },
  ], profileById), [
    { parent: { id: 'p1', name: 'Parent Ada', role: 'parent' }, children: [{ id: 'c1', name: 'Child Bola', ageGroup: 'under_12', status: 'active' }] },
  ]);
});

test('the families API is read-only and audits the view', () => {
  assert.match(apiSource, /path === 'families'/);
  assert.match(apiSource, /getFamiliesOverview\(/);
  assert.match(apiSource, /resourceType: 'families'/);
  assert.match(apiSource, /authenticate\(req\)/);
  assert.doesNotMatch(familiesSource, /description|feedback|learning_interests|guardian_email|parent_email|\bemail\b/i);
  assert.doesNotMatch(familiesSource, /select=[^`]*\b(bio|avatar|gender)\b/i);
});

test('the Families screen covers children, tasks, rewards and plans', () => {
  assert.match(frontendSource, /function Families\(/);
  assert.match(frontendSource, /api\(`families\?days=\$\{days\}`\)/);
  assert.match(frontendSource, /Parents and children/);
  assert.match(frontendSource, /Family tasks/);
  assert.match(frontendSource, /Reward requests/);
  assert.match(frontendSource, /Task descriptions and feedback stay out/);
  assert.match(readme, /Phase 4 scope: Families/);
  assert.match(readme, /GET \/api\/families/);
});

test('the families service assembles family data without task text or emails', async (t) => {
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
  const originalFetch = global.fetch;
  const parent = { id: 'p1', name: 'Parent Ada', role: 'parent', email: 'ada@example.com' };
  const child = { id: 'c1', name: 'Child Bola', role: 'child', email: 'child@example.com' };
  const requests = [];
  global.fetch = async (url) => {
    requests.push(String(url));
    const parsed = new URL(String(url));
    const table = parsed.pathname.split('/').pop();
    if (table === 'profiles' && parsed.searchParams.get('id')) {
      return new Response(JSON.stringify([parent, child]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'family_tasks' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 't1', parent_id: 'p1', child_id: 'c1', owner_role: 'child', title: 'Read a page', language: 'Yorùbá', points: 20, status: 'completed', due_at: '2026-12-29T18:00:00.000Z', completed_at: '2026-12-29T17:00:00.000Z', created_at: '2026-12-29T08:00:00.000Z', description: 'private text', feedback: 'private feedback' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'family_reward_requests' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'r1', parent_id: 'p1', child_id: 'c1', name: 'Story time', points: 30, status: 'pending', created_at: '2026-12-29T08:00:00.000Z', decided_at: null }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'subscriptions' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 's1', parent_user_id: 'p1', plan: 'family', billing_period: 'monthly', currency: 'gbp', status: 'active', current_period_end: '2027-01-29T09:00:00.000Z' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'children' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'c1', parent_user_id: 'p1', name: 'Child Bola', age_group: 'under_12', status: 'active', created_at: '2026-12-29T08:00:00.000Z', bio: 'private' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'activity_events') {
      return new Response(JSON.stringify([{ id: 'e1', event_type: 'family.task_completed', occurred_at: '2026-12-29T17:00:00.000Z' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/2' } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await getFamiliesOverview({ days: 7 });
  assert.equal(result.stats.parents, 2);
  assert.equal(result.stats.activeChildren, 2);
  assert.equal(result.stats.tasksCreated, 2);
  assert.equal(result.stats.tasksAwaiting, 2);
  assert.equal(result.stats.rewardsPending, 2);
  assert.equal(result.families[0].parent.name, 'Parent Ada');
  assert.equal(result.families[0].children[0].name, 'Child Bola');
  assert.equal(result.tasks[0].title, 'Read a page');
  assert.equal(result.tasks[0].description, undefined);
  assert.equal(result.tasks[0].feedback, undefined);
  assert.equal(result.rewards[0].name, 'Story time');
  assert.equal(result.plans[0].plan, 'family');
  assert.equal(result.activity[0].event_type, 'family.task_completed');
  assert.ok(requests.some((request) => request.includes('family_tasks') && !request.includes('description')));
});
