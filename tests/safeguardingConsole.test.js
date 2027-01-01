import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(repoRoot, path), 'utf8');

const SECRET = 'observer-secret-that-is-long-enough-0001';
const LESSON_ID = '6f1d6a3e-0e4e-4a4c-9d0e-3f3d6a5b7c11';
const TUTOR_ID = '11111111-1111-4111-8111-111111111111';
const LEARNER_ID = '22222222-2222-4222-8222-222222222222';

function chain(result) {
  const builder = {
    select: () => builder,
    gte: () => builder,
    order: () => builder,
    limit: () => builder,
    in: () => builder,
    eq: () => builder,
    update: () => builder,
    insert: () => builder,
    maybeSingle: async () => result,
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return builder;
}

function fakeAdmin({ user = null, adminRow = null, tables = {}, userError = null, adminError = null } = {}) {
  const writes = [];
  return {
    writes,
    auth: { getUser: async () => ({ data: { user }, error: userError }) },
    from(table) {
      if (table === 'admin_users') return chain({ data: adminRow, error: adminError });
      if (table === 'admin_audit_log') {
        return {
          insert: async (row) => {
            writes.push(row);
            return { data: null, error: null };
          },
        };
      }
      if (table in tables) return chain(tables[table]);
      return chain({ data: [], error: null });
    },
  };
}

function lesson(overrides = {}) {
  return {
    id: LESSON_ID,
    educator_id: TUTOR_ID,
    child_id: LEARNER_ID,
    topic: 'Yorùbá greetings',
    learner_name: 'Adé',
    start_at: new Date().toISOString(),
    duration_minutes: 30,
    started_at: null,
    ended_at: null,
    admin_notified_at: null,
    ...overrides,
  };
}

test('the desk reads and writes through one small public route', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const rewrites = new Map((vercel.rewrites || []).map(({ source, destination }) => [source, destination]));
  assert.equal(rewrites.get('/api/monitor'), '/api/dashboard/monitor');

  const router = read('api/dashboard/[...path].js');
  assert.match(router, /import safeguardingHandler from '\.\.\/\.\.\/src\/server\/safeguardingMonitor\.js'/);
  assert.match(router, /monitor: safeguardingHandler/, 'the desk rides the existing dashboard function');
});

test('the router resolves the monitor action from the rewritten path', async () => {
  const { resolveRoute } = await import('../api/dashboard/[...path].js');
  assert.equal(resolveRoute({ url: '/api/dashboard/monitor' }), 'monitor');
  assert.equal(resolveRoute({ url: '/api/monitor', query: { '...path': 'monitor' } }), 'monitor');
});

test('the page is a real page of the site and is not in public navigation', () => {
  const html = read('safeguarding.html');
  assert.match(html, /<title>Safeguarding · Idilewa<\/title>/);
  assert.match(html, /name="robots" content="noindex, nofollow"/);
  assert.match(html, /href="\/design-system\.css"/);
  assert.match(html, /href="\/styles\/safeguardingConsole\.css"/);
  assert.match(html, /src="\.\/src\/safeguardingConsole\.js"/);
  assert.match(html, /id="safeguarding-root"/);

  const routes = read('src/standaloneAppRoutes.js');
  assert.match(routes, /'safeguarding',/, 'a standalone page keeps its own HTML');
  assert.match(read('vite.config.js'), /'safeguarding',/, 'and it is built');
  assert.doesNotMatch(read('src/siteNav.js'), /safeguarding/i, 'the public navigation never links it');
  assert.doesNotMatch(read('index.html'), /safeguarding/i);
});

test('the browser sends its bearer token and handles a closed door', () => {
  const page = read('src/safeguardingConsole.js');
  assert.match(page, /Authorization: `Bearer \$\{token\}`/);
  assert.match(page, /\/api\/monitor\?days=/, 'the range is asked for on the server');
  assert.match(page, /response\.status === 401/);
  assert.match(page, /response\.status === 403/);
  assert.match(page, /belongs to the safeguarding team/, 'a non-admin is told, not left guessing');
  assert.match(page, /data-sg-watch/, 'a watch button exists');
  assert.match(page, /Copy family link/);
  assert.match(page, /readinessRow\('Lesson room'/, 'readiness is stated, not implied by silence');
  assert.match(page, /readinessRow\('Watch links'/);
});

test('the gate needs a live admin_users row, not just a session', async () => {
  const { requireSafeguardingAdmin, SAFEGUARDING_ROLES } = await import('../src/server/safeguardingAccess.js');
  assert.deepEqual([...SAFEGUARDING_ROLES], ['super_admin', 'operations', 'safeguarding', 'auditor']);

  const anonymous = fakeAdmin();
  await assert.rejects(() => requireSafeguardingAdmin({ headers: {} }, anonymous), (error) => error.statusCode === 401);

  const signedIn = { id: 'user-1', email: 'Lead@Idilewa.com' };
  const noRow = fakeAdmin({ user: signedIn, adminRow: null });
  await assert.rejects(
    () => requireSafeguardingAdmin({ headers: { authorization: 'Bearer token-1' } }, noRow),
    (error) => error.statusCode === 403,
  );

  const suspended = fakeAdmin({ user: signedIn, adminRow: { role: 'safeguarding', status: 'suspended' } });
  await assert.rejects(
    () => requireSafeguardingAdmin({ headers: { authorization: 'Bearer token-1' } }, suspended),
    (error) => error.statusCode === 403,
  );

  const finance = fakeAdmin({ user: signedIn, adminRow: { role: 'finance', status: 'active' } });
  await assert.rejects(
    () => requireSafeguardingAdmin({ headers: { authorization: 'Bearer token-1' } }, finance),
    (error) => error.statusCode === 403,
  );

  for (const role of SAFEGUARDING_ROLES) {
    const allowed = fakeAdmin({ user: signedIn, adminRow: { role, status: 'active', display_name: 'Ada' } });
    const result = await requireSafeguardingAdmin({ headers: { authorization: 'Bearer token-1' } }, allowed);
    assert.equal(result.viewer.role, role);
    assert.equal(result.viewer.displayName, 'Ada');
    assert.equal(result.viewer.email, 'lead@idilewa.com', 'the email is folded, never trusted as sent');
  }

  const expired = fakeAdmin({ userError: new Error('invalid token') });
  await assert.rejects(
    () => requireSafeguardingAdmin({ headers: { authorization: 'Bearer token-1' } }, expired),
    (error) => error.statusCode === 401,
  );
});

test('the overview shows who, when and the two links, and nothing private', async () => {
  const { getSafeguardingOverview } = await import('../src/server/safeguardingMonitor.js');
  const now = new Date('2027-01-01T10:00:00.000Z');
  const admin = fakeAdmin({
    tables: {
      educator_zoom_meetings: {
        data: [
          lesson({ id: LESSON_ID, started_at: '2027-01-01T09:55:00.000Z', meeting_password: 'secret', parent_email: 'mum@example.com' }),
          lesson({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', start_at: '2027-01-01T18:00:00.000Z', topic: 'Numbers' }),
          lesson({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', ended_at: '2027-01-01T08:00:00.000Z', topic: 'Old lesson' }),
        ],
        error: null,
      },
      lesson_recording_notices: {
        data: [{ id: 'n1', event: 'recording.completed', topic: 'Numbers', learner_name: 'Adé', play_url: 'https://zoom.us/rec/1', file_type: 'MP4' }],
        error: null,
      },
      profiles: {
        data: [
          { id: TUTOR_ID, name: 'Bisi', role: 'educator' },
          { id: LEARNER_ID, name: 'Adé', role: 'child' },
        ],
        error: null,
      },
    },
  });

  const overview = await getSafeguardingOverview(admin, { days: 7, now, env: { ZOOM_OBSERVER_SECRET: SECRET } });
  assert.equal(overview.live.length, 1, 'the running lesson is live');
  assert.equal(overview.upcoming.length, 1, 'the later one is upcoming');
  assert.equal(overview.recordings.length, 1);
  assert.equal(overview.observersConfigured, true);
  assert.equal(overview.meetingRoomConfigured, false, 'no SDK key in this fake environment');
  assert.equal(overview.live[0].state, 'live');
  assert.equal(overview.live[0].tutor.name, 'Bisi');
  assert.equal(overview.live[0].learner.name, 'Adé');
  assert.equal(overview.live[0].familyUrl, `https://idilewa.com/lesson-room?room=${LESSON_ID}`);
  assert.match(overview.live[0].observerUrl, /lesson-room\?room=.*&watch=/, 'a watch link travels with the lesson');
  assert.doesNotMatch(JSON.stringify(overview), /meeting_password|mum@example|secret/, 'no password and no family email');
  const ended = [...overview.live, ...overview.upcoming].find((item) => item.topic === 'Old lesson');
  assert.equal(ended, undefined, 'a lesson that ended is history, not a live row');
});

test('an OAuth client id borrowed as the SDK key is named as the mistake it is', async () => {
  const { sdkKeyReusesServerClientId } = await import('../src/server/safeguardingMonitor.js');
  const clientId = 'aBcDeFgHiJkLmNoPqRsTuV';
  assert.equal(sdkKeyReusesServerClientId({ ZOOM_CLIENT_ID: clientId, ZOOM_MEETING_SDK_KEY: clientId, ZOOM_MEETING_SDK_SECRET: 'x' }), true);
  assert.equal(sdkKeyReusesServerClientId({ ZOOM_CLIENT_ID: clientId, ZOOM_MEETING_SDK_KEY: 'sdk-own-key', ZOOM_MEETING_SDK_SECRET: 'x' }), false);
  assert.equal(sdkKeyReusesServerClientId({ ZOOM_CLIENT_ID: clientId }), false, 'no SDK pair is a different problem');
  assert.equal(sdkKeyReusesServerClientId({ ZOOM_MEETING_SDK_KEY: clientId, ZOOM_MEETING_SDK_SECRET: 'x' }), false);
});

test('a missing observer secret is reported instead of shipping a dead link', async () => {
  const { getSafeguardingOverview } = await import('../src/server/safeguardingMonitor.js');
  const admin = fakeAdmin({
    tables: { educator_zoom_meetings: { data: [lesson({ started_at: '2027-01-01T09:55:00.000Z' })], error: null } },
  });
  const overview = await getSafeguardingOverview(admin, { days: 7, now: new Date('2027-01-01T10:00:00.000Z'), env: {} });
  assert.equal(overview.observersConfigured, false);
  assert.equal(overview.meetingRoomConfigured, false, 'a deployment with no SDK key says so');
  assert.equal(overview.live[0].observerUrl, '');
  assert.match(overview.live[0].familyUrl, /lesson-room\?room=/, 'the family link still works');
});

test('a missing recording table costs the trail, not the page', async () => {
  const { getSafeguardingOverview } = await import('../src/server/safeguardingMonitor.js');
  const admin = fakeAdmin({
    tables: {
      educator_zoom_meetings: { data: [lesson()], error: null },
      lesson_recording_notices: { data: null, error: { message: 'relation does not exist' } },
    },
  });
  const overview = await getSafeguardingOverview(admin, { days: 7, env: { ZOOM_OBSERVER_SECRET: SECRET } });
  assert.deepEqual(overview.recordings, []);
});

test('a watch link is minted for one live lesson and refused otherwise', async () => {
  const { createWatchLink } = await import('../src/server/safeguardingMonitor.js');
  const env = { ZOOM_OBSERVER_SECRET: SECRET };

  const live = fakeAdmin({
    tables: { educator_zoom_meetings: { data: lesson(), error: null } },
  });
  const link = await createWatchLink(live, LESSON_ID.toUpperCase(), { env });
  assert.match(link.url, new RegExp(`^https://idilewa\\.com/lesson-room\\?room=${LESSON_ID}&watch=`));
  assert.equal(link.topic, 'Yorùbá greetings');

  await assert.rejects(() => createWatchLink(live, 'not-a-room', { env }), (error) => error.statusCode === 400);

  const missing = fakeAdmin({ tables: { educator_zoom_meetings: { data: null, error: null } } });
  await assert.rejects(() => createWatchLink(missing, LESSON_ID, { env }), (error) => error.statusCode === 404);

  const ended = fakeAdmin({
    tables: { educator_zoom_meetings: { data: lesson({ ended_at: '2027-01-01T09:00:00.000Z' }), error: null } },
  });
  await assert.rejects(() => createWatchLink(ended, LESSON_ID, { env }), (error) => error.statusCode === 409);

  await assert.rejects(
    () => createWatchLink(live, LESSON_ID, { env: {} }),
    (error) => error.statusCode === 503 && /ZOOM_OBSERVER_SECRET/.test(error.message),
  );
});

test('every visit and every watch is written to the audit log, and a failed write is harmless', async () => {
  const { recordSafeguardingAudit } = await import('../src/server/safeguardingMonitor.js');
  const viewer = { id: 'user-1', email: 'lead@idilewa.com', role: 'safeguarding' };
  const admin = fakeAdmin();

  assert.equal(await recordSafeguardingAudit(admin, { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' } }, viewer, 'safeguarding.lesson_watched', { resourceId: LESSON_ID }), true);
  assert.equal(admin.writes.length, 1);
  assert.equal(admin.writes[0].action, 'safeguarding.lesson_watched');
  assert.equal(admin.writes[0].admin_email, 'lead@idilewa.com');
  assert.equal(admin.writes[0].resource_id, LESSON_ID);
  assert.match(admin.writes[0].ip_hash, /^[0-9a-f]{64}$/, 'the address is hashed, never stored');

  const broken = {
    from: () => ({ insert: async () => { throw new Error('permission denied'); } }),
  };
  assert.equal(await recordSafeguardingAudit(broken, { headers: {} }, viewer, 'safeguarding.overview_viewed'), false);
});

test('the panel answers 405, 401 and 403 without touching the database', async () => {
  const handler = (await import('../src/server/safeguardingMonitor.js')).default;
  const send = () => {
    const res = { statusCode: 0, body: null, headers: {}, setHeader() {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    return res;
  };

  const notAllowed = send();
  await handler({ method: 'DELETE', headers: {} }, notAllowed);
  assert.equal(notAllowed.statusCode, 405);

  const anonymous = send();
  await handler({ method: 'GET', headers: {}, url: '/api/monitor?days=7' }, anonymous);
  assert.equal(anonymous.statusCode, 401);
});

test('the admin console no longer carries a safeguarding screen', () => {
  assert.throws(() => read('admin/server/monitor.js'), 'the console copy is gone');
  assert.throws(() => read('admin/server/zoomObserver.js'), 'and so is its observer module');

  const adminApp = read('admin/src/main.jsx');
  assert.doesNotMatch(adminApp, /function Safeguarding\(/);
  assert.doesNotMatch(adminApp, /Watch live lessons/);
  const adminApi = read('admin/api/[...path].js');
  assert.doesNotMatch(adminApi, /monitor/);
  const adminReadme = read('admin/README.md');
  assert.doesNotMatch(adminReadme, /## Safeguarding \(Phase 6\)/);
});
