import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  canSeeEmail,
  canSeeMoney,
  isPersonId,
  maskEmail,
  peopleRoleFilter,
  publicPerson,
  sanitizeSearch,
  listPeople,
  getPersonDetail,
} from '../admin/server/people.js';

const apiSource = await readFile(new URL('../admin/api/[...path].js', import.meta.url), 'utf8');
const peopleSource = await readFile(new URL('../admin/server/people.js', import.meta.url), 'utf8');
const frontendSource = await readFile(new URL('../admin/src/main.jsx', import.meta.url), 'utf8');
const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');

const PERSON_ID = '3f1c9b6e-7d2a-4c58-9b41-6a0d5f2e8c17';

test('people roles resolve learners and tutors without accepting junk', () => {
  assert.equal(peopleRoleFilter('all'), '');
  assert.equal(peopleRoleFilter('learner'), 'role=in.(child,adult)');
  assert.equal(peopleRoleFilter('child'), 'role=eq.child');
  assert.equal(peopleRoleFilter('parent'), 'role=eq.parent');
  assert.equal(peopleRoleFilter('educator'), 'role=eq.educator');
  assert.equal(peopleRoleFilter('tutor'), 'role=eq.educator');
  assert.equal(peopleRoleFilter('institution'), 'role=eq.institution');
  assert.equal(peopleRoleFilter('super_admin'), '');
});

test('people search strips PostgREST syntax and bounds the term', () => {
  assert.equal(sanitizeSearch('  Ada Lovelace  '), 'Ada Lovelace');
  assert.equal(sanitizeSearch('ada@example.com'), 'ada@example.com');
  assert.equal(sanitizeSearch('x),role.eq.super_admin'), 'x role.eq.super admin');
  assert.equal(sanitizeSearch('*%_'), '');
  assert.equal(sanitizeSearch('a'.repeat(120)).length, 80);
});

test('contact details are masked for roles that do not need them', () => {
  assert.equal(canSeeEmail('super_admin'), true);
  assert.equal(canSeeEmail('operations'), true);
  assert.equal(canSeeEmail('safeguarding'), true);
  assert.equal(canSeeEmail('finance'), false);
  assert.equal(canSeeEmail('auditor'), false);
  assert.equal(canSeeMoney('finance'), true);
  assert.equal(canSeeMoney('safeguarding'), false);
  assert.equal(maskEmail('ada@example.com'), 'a***@example.com');
  assert.equal(maskEmail('a@example.com'), 'a@example.com');
  assert.equal(maskEmail('not-an-email'), '');
  assert.equal(maskEmail(''), '');
});

test('the public person shape never leaks an email to an auditor', () => {
  const row = {
    id: PERSON_ID,
    name: 'Ada',
    role: 'child',
    email: 'ada@example.com',
    points: 12,
    streak: 3,
    created_at: '2026-12-29T10:00:00.000Z',
  };
  const auditorView = publicPerson(row, 'auditor');
  assert.equal(auditorView.email, null);
  assert.equal(auditorView.emailMasked, 'a***@example.com');
  assert.equal(publicPerson(row, 'super_admin').email, 'ada@example.com');
  assert.equal(publicPerson(null, 'super_admin'), null);
});

test('person ids are validated before a database lookup', () => {
  assert.equal(isPersonId(PERSON_ID), true);
  assert.equal(isPersonId(PERSON_ID.toUpperCase()), true);
  assert.equal(isPersonId('not-a-uuid'), false);
  assert.equal(isPersonId('../admin'), false);
  assert.equal(isPersonId(''), false);
});

test('the API exposes read-only people routes and audits every view', () => {
  assert.match(apiSource, /path === 'people'/);
  assert.match(apiSource, /people\\\/\(\[\^\/\]\+\)/);
  assert.match(apiSource, /listPeople\(/);
  assert.match(apiSource, /getPersonDetail\(/);
  assert.match(apiSource, /resourceType: 'profiles'/);
  assert.match(apiSource, /resourceType: 'profile'/);
  assert.match(apiSource, /authenticate\(req\)/);
  assert.doesNotMatch(peopleSource, /password|service_key|SUPABASE_SERVICE_ROLE_KEY/i);
});

test('the People screen has learner, parent and tutor surfaces', () => {
  assert.match(frontendSource, /function People\(/);
  assert.match(frontendSource, /function PersonDrawer\(/);
  assert.match(frontendSource, /id: 'learner', label: 'Learners'/);
  assert.match(frontendSource, /id: 'parent', label: 'Parents'/);
  assert.match(frontendSource, /id: 'educator', label: 'Tutors'/);
  assert.match(frontendSource, /api\(`people\?\$\{params\.toString\(\)\}`\)/);
  assert.match(frontendSource, /api\(`people\/\$\{personId\}`\)/);
  assert.match(readme, /Phase 3/);
  assert.match(readme, /GET \/api\/people/);
  assert.match(readme, /GET \/api\/people\/:id/);
});


test('the people service builds bounded queries and returns a masked record', async (t) => {
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
  const originalFetch = global.fetch;
  const profile = {
    id: PERSON_ID,
    email: 'ada@example.com',
    name: 'Ada',
    role: 'child',
    avatar_url: '',
    points: 12,
    streak: 3,
    gender: 'girl',
    parent_consent_request_id: null,
    created_at: '2026-12-29T10:00:00.000Z',
    updated_at: '2026-12-29T10:00:00.000Z',
  };
  const requests = [];
  global.fetch = async (url) => {
    requests.push(String(url));
    const parsed = new URL(String(url));
    if (parsed.pathname.endsWith('/profiles') && parsed.searchParams.get('email')) {
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (parsed.pathname.endsWith('/profiles')) {
      if (parsed.searchParams.get('id') === `eq.${PERSON_ID}`) {
        return new Response(JSON.stringify([profile]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify([profile]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (parsed.pathname.endsWith('/progress')) {
      return new Response(JSON.stringify([{ id: 'progress' }]), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/7' } });
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/0' } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const list = await listPeople({ role: 'learner', search: 'Ada)', limit: 25, offset: 5, viewerRole: 'auditor' });
  assert.equal(list.people[0].email, null);
  assert.equal(list.people[0].emailMasked, 'a***@example.com');
  assert.equal(list.limit, 25);
  assert.equal(list.offset, 5);
  assert.ok(requests.some((request) => request.includes('role=in.%28child%2Cadult%29') || request.includes('role=in.(child,adult)')));
  assert.ok(requests.some((request) => request.includes('limit=25')));
  assert.ok(requests.some((request) => request.includes('offset=5')));

  const detail = await getPersonDetail(PERSON_ID, 'auditor');
  assert.equal(detail.person.email, null);
  assert.equal(detail.person.emailMasked, 'a***@example.com');
  assert.equal(detail.progressCount, 7);
  assert.equal(detail.capabilities.canSeeEmail, false);
});
