import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  FAMILY_REWARDS,
  normalizeFamilyRewardSettings,
  normalizeFamilyTask,
  requireFamilyChildId,
  requireFamilyReward,
  requireFamilyTaskId,
  resolveFamilyContext,
} from '../src/server/familyTasks.js';
import { createGuardianAdmin } from '../src/server/guardianConsent.js';
import {
  validateAlarm,
  validatePushSubscription,
} from '../src/server/familyTasksHandler.js';
import { loadGuardianLearners } from '../src/server/familyLearners.js';
import familyTaskPushDispatchHandler from '../src/server/familyTaskPush.js';

function mockAdmin(tables) {
  return {
    from(table) {
      const filters = [];
      const query = {
        select() { return this; },
        eq(column, value) { filters.push((row) => row[column] === value); return this; },
        not(column, operator, value) {
          filters.push((row) => operator !== 'is' || value !== null || row[column] !== null);
          return this;
        },
        in(column, values) { filters.push((row) => values.includes(row[column])); return this; },
        limit() { return this; },
        order() { return this; },
        result() {
          const rows = (tables[table] || []).filter((row) => filters.every((filter) => filter(row)));
          return { data: rows, error: null };
        },
        maybeSingle() { return Promise.resolve({ ...this.result(), data: this.result().data[0] || null }); },
        then(resolve, reject) { return Promise.resolve(this.result()).then(resolve, reject); },
      };
      return query;
    },
    auth: {
      admin: {
        listUsers: async () => ({ data: { users: tables.auth_users || [] }, error: null }),
      },
    },
  };
}

test('family tasks normalize supported task fields and ISO due dates', () => {
  assert.deepEqual(normalizeFamilyTask({
    title: '  Read a story  ',
    description: 'Read one page together.',
    language: 'Yorùbá',
    points: '35',
    dueAt: '2026-11-20T16:30:00.000Z',
    repeat: 'Weekly',
  }), {
    title: 'Read a story',
    description: 'Read one page together.',
    language: 'Yorùbá',
    points: 35,
    due_at: '2026-11-20T16:30:00.000Z',
    repeat_rule: 'Weekly',
  });
});

test('family task inputs reject invalid titles, languages, points, and dates', () => {
  const valid = { title: 'Read a story', language: 'Yorùbá', points: 20, repeat: 'None' };
  assert.throws(() => normalizeFamilyTask({ ...valid, title: '  ' }), /task title/);
  assert.throws(() => normalizeFamilyTask({ ...valid, language: 'Unknown' }), /task language/);
  assert.throws(() => normalizeFamilyTask({ ...valid, points: 501 }), /Reward points/);
  assert.throws(() => normalizeFamilyTask({ ...valid, dueAt: 'not-a-date' }), /due date/);
  assert.throws(() => normalizeFamilyTask({ ...valid, repeat: 'Hourly' }), /repeat schedule/);
});

test('family reward settings and IDs are validated before database access', () => {
  assert.deepEqual(normalizeFamilyRewardSettings({ pointsPerMinute: '8', dailyLimit: '45' }), {
    points_per_minute: 8,
    daily_limit: 45,
  });
  assert.throws(() => normalizeFamilyRewardSettings({ pointsPerMinute: 0, dailyLimit: 45 }), /Points per minute/);
  assert.throws(() => normalizeFamilyRewardSettings({ pointsPerMinute: 8, dailyLimit: 241 }), /daily reward limit/);
  assert.equal(FAMILY_REWARDS.length, 4);
  assert.equal(requireFamilyReward('play').points, 50);
  assert.throws(() => requireFamilyReward('unknown'), /available reward/);
  assert.equal(requireFamilyTaskId('123e4567-e89b-42d3-a456-426614174000'), '123e4567-e89b-42d3-a456-426614174000');
  assert.throws(() => requireFamilyTaskId('not-a-uuid'), /family task/);
  assert.throws(() => requireFamilyChildId('not-a-uuid'), /family learner/);
});

test('parent task access includes only learners whose current guardian link matches their profile', async () => {
  const requestId = '123e4567-e89b-42d3-a456-426614174000';
  const mismatchedRequestId = '123e4567-e89b-42d3-b456-426614174001';
  const childId = '123e4567-e89b-42d3-a456-426614174010';
  const mismatchedChildId = '123e4567-e89b-42d3-b456-426614174011';
  const context = await resolveFamilyContext(mockAdmin({
    subscriptions: [{ parent_user_id: 'parent-id', plan: 'family', status: 'active' }],
    guardian_access_requests: [
      { id: requestId, parent_email: 'parent@example.com', status: 'used', claimed_by: childId, learner_alias: 'Learner A' },
      { id: mismatchedRequestId, parent_email: 'parent@example.com', status: 'used', claimed_by: mismatchedChildId, learner_alias: 'Learner B' },
    ],
    profiles: [
      { id: childId, role: 'child', points: 15, parent_consent_request_id: requestId },
      { id: mismatchedChildId, role: 'child', points: 30, parent_consent_request_id: '123e4567-e89b-42d3-c456-426614174099' },
    ],
  }), { id: 'parent-id', email: 'PARENT@example.com', role: 'parent' });

  assert.deepEqual(context.children, [{
    id: childId,
    childRowId: null,
    name: 'Learner A',
    points: 15,
    signedIn: true,
    pending: false,
  }]);
});

test('family tasks open for a parent with no subscription at all', async () => {
  const admin = mockAdmin({
    guardian_access_requests: [
      { id: 'r1', parent_email: 'parent@example.com', status: 'used', claimed_by: 'c1', learner_alias: 'Learner A' },
    ],
    profiles: [{ id: 'c1', role: 'child', points: 5, parent_consent_request_id: 'r1' }],
  });
  const context = await resolveFamilyContext(admin, { id: 'parent-id', email: 'parent@example.com', role: 'parent' });
  assert.equal(context.children.length, 1);
  assert.equal(context.children[0].id, 'c1');
});

test('a lapsed Family subscription no longer closes family tasks', async () => {
  const admin = mockAdmin({
    subscriptions: [{ parent_user_id: 'parent-id', plan: 'family', status: 'canceled' }],
    guardian_access_requests: [
      { id: 'r1', parent_email: 'parent@example.com', status: 'used', claimed_by: 'c1', learner_alias: 'Learner A' },
    ],
    profiles: [{ id: 'c1', role: 'child', points: 5, parent_consent_request_id: 'r1' }],
  });
  const context = await resolveFamilyContext(admin, { id: 'parent-id', email: 'parent@example.com', role: 'parent' });
  assert.equal(context.children.length, 1);
});

test('a child added a moment ago can be given work before they sign in', async () => {
  const childRowId = '123e4567-e89b-42d3-a456-426614174020';
  const learnerId = '123e4567-e89b-42d3-a456-426614174021';
  const admin = mockAdmin({
    children: [{ id: childRowId, parent_user_id: 'parent-id', name: 'Ada', status: 'active' }],
    guardian_access_requests: [],
    profiles: [],
    auth_users: [{ id: learnerId, user_metadata: { child_id: childRowId, parent_user_id: 'parent-id' } }],
  });
  const context = await resolveFamilyContext(admin, { id: 'parent-id', email: 'parent@example.com', role: 'parent' });
  assert.deepEqual(context.children.map((child) => [child.id, child.name]), [[learnerId, 'Ada']]);
});

test('a tutor only sees the children whose guardian approved the connection', async () => {
  const approvedChild = '123e4567-e89b-42d3-a456-426614174030';
  const parentId = '123e4567-e89b-42d3-a456-426614174031';
  const admin = mockAdmin({
    educator_connection_requests: [
      { id: 'k1', educator_id: 'tutor-id', child_id: approvedChild, status: 'approved' },
      { id: 'k2', educator_id: 'tutor-id', child_id: 'other-child', status: 'pending' },
    ],
    profiles: [
      { id: approvedChild, name: 'Ada', email: 'ada@example.com', role: 'child', points: 8 },
      { id: parentId, name: 'Mrs Okafor', email: 'parent@example.com', role: 'parent' },
    ],
    auth_users: [{ id: approvedChild, user_metadata: { parent_user_id: parentId } }],
  });
  const context = await resolveFamilyContext(admin, { id: 'tutor-id', role: 'educator', name: 'Tutor K' });
  assert.equal(context.parentId, null);
  assert.deepEqual(context.children.map((child) => [child.id, child.parentId]), [[approvedChild, parentId]]);
});

test('family task API authenticates every request and scopes task writes by verified role', async () => {
  const apiSource = await readFile(new URL('../src/server/familyTasksHandler.js', import.meta.url), 'utf8');
  const migrationSource = await readFile(new URL('../supabase/migrations/20261112000000_family_tasks.sql', import.meta.url), 'utf8');
  const v22MigrationSource = await readFile(new URL('../supabase/migrations/20261203183000_family_tasks_v22.sql', import.meta.url), 'utf8');
  const clientSource = await readFile(new URL('../src/familyTasks.js', import.meta.url), 'utf8');
  const pageSource = await readFile(new URL('../family-tasks.html', import.meta.url), 'utf8');
  const serviceWorkerSource = await readFile(new URL('../public/family-tasks-sw.js', import.meta.url), 'utf8');
  const manifestSource = await readFile(new URL('../public/family-tasks.webmanifest', import.meta.url), 'utf8');
  // The service credentials are read in one module of their own, so a route that
  // only needs them does not drag the mail transport in with them.
  const serverAuthSource = [
    await readFile(new URL('../src/server/supabaseAdminConfig.js', import.meta.url), 'utf8'),
    await readFile(new URL('../src/server/guardianConsent.js', import.meta.url), 'utf8'),
  ].join('\n');
  const supabaseClientSource = await readFile(new URL('../src/supabaseClient.js', import.meta.url), 'utf8');
  assert.match(apiSource, /requireAuthenticatedProfile\(req, \['parent', 'child', 'adult', 'educator'\]\)/);
  assert.match(apiSource, /resolveFamilyContext\(admin, profile\)/);
  assert.match(apiSource, /query\.in\('child_id', childIds\)\.eq\('owner_role', 'child'\)/);
  assert.match(apiSource, /requireRole\(profile, 'parent'\)/);
  assert.match(migrationSource, /ALTER TABLE public\.family_tasks ENABLE ROW LEVEL SECURITY/);
  assert.match(migrationSource, /REVOKE ALL ON public\.family_tasks FROM PUBLIC, anon, authenticated/);
  assert.match(migrationSource, /CREATE OR REPLACE FUNCTION public\.is_verified_family_child/);
  assert.match(migrationSource, /CREATE OR REPLACE FUNCTION public\.decide_family_task/);
  assert.match(migrationSource, /CREATE OR REPLACE FUNCTION public\.request_family_reward/);
  assert.match(migrationSource, /GRANT EXECUTE ON FUNCTION public\.decide_family_task/);
  assert.match(clientSource, /supabase\.auth\.getSession\(\)/);
  assert.match(clientSource, /fetch\('\/api\/guardian\/family-tasks'/);
  assert.match(clientSource, /navigation\.hidden = !isAuthenticated/);
  assert.match(clientSource, /signOutButton\.hidden = !isAuthenticated/);
  assert.doesNotMatch(clientSource, /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/);
  assert.match(clientSource, /family_task_notifications/);
  assert.match(clientSource, /serviceWorker\.register/);
  assert.match(pageSource, /src="\/src\/familyTasks\.js"/);
  assert.doesNotMatch(pageSource, /localStorage/);
  assert.match(v22MigrationSource, /CREATE TABLE IF NOT EXISTS public\.family_task_alarms/);
  assert.match(v22MigrationSource, /CREATE TABLE IF NOT EXISTS public\.family_task_notifications/);
  assert.match(v22MigrationSource, /CREATE TABLE IF NOT EXISTS public\.family_task_push_subscriptions/);
  assert.match(v22MigrationSource, /cron\.schedule/);
  assert.match(v22MigrationSource, /ALTER PUBLICATION supabase_realtime/);
  assert.match(apiSource, /body\.type === 'push-subscription'/);
  assert.match(apiSource, /recipient_id', profile\.id/);
  assert.match(apiSource, /function validatePushSubscription/);
  assert.match(serverAuthSource, /process\.env\.SUPABASE_SECRET_KEY/);
  assert.match(serverAuthSource, /process\.env\.VITE_SUPABASE_PROJECT_URL/);
  assert.match(supabaseClientSource, /'VITE_SUPABASE_PROJECT_URL'/);
  assert.match(serviceWorkerSource, /addEventListener\('push'/);
  assert.match(serviceWorkerSource, /addEventListener\('notificationclick'/);
  assert.match(serviceWorkerSource, /requestUrl\.pathname\.startsWith\('\/api\/'\)/);
  assert.match(manifestSource, /"display": "standalone"/);
  assert.match(manifestSource, /"start_url": "\/family-tasks"/);
  assert.doesNotMatch(supabaseClientSource, /import\.meta\.env\s*[),;}]/);
  assert.doesNotMatch(supabaseClientSource, /VITE_SUPABASE_(?:SERVICE_ROLE|JWT)_KEY/);
});

test('family task server admin accepts configured server-only key and deployment URL names', () => {
  const names = [
    'SUPABASE_URL',
    'SUPABASE_PUBLIC_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
    'VITE_SUPABASE_PROJECT_URL',
    'VITE_SUPABASE_URL',
    'SUPABASE_SECRET_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
  ];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  try {
    for (const name of names) delete process.env[name];
    process.env.VITE_SUPABASE_PROJECT_URL = 'https://test-project.supabase.co';
    process.env.SUPABASE_SECRET_KEY = 'test-server-secret';
    assert.ok(createGuardianAdmin().auth);
  } finally {
    for (const name of names) {
      if (previous.get(name) === undefined) delete process.env[name];
      else process.env[name] = previous.get(name);
    }
  }
});

test('family task alarms validate schedule, timezone, and supported settings', () => {
  const alarmAt = new Date(Date.now() + 60 * 60_000).toISOString();
  const alarm = validateAlarm({
    alarmAt,
    timeZone: 'Africa/Lagos',
    repeatRule: 'weekdays',
    advanceMinutes: 10,
    sound: 'soft',
    notifyParent: true,
  });
  assert.equal(alarm.repeat_rule, 'weekdays');
  assert.equal(alarm.time_zone, 'Africa/Lagos');
  assert.equal(alarm.advance_minutes, 10);
  assert.equal(alarm.sound, 'soft');
  assert.equal(alarm.notify_parent, true);
  assert.throws(() => validateAlarm({
    alarmAt,
    timeZone: 'Not/A_Timezone',
    repeatRule: 'daily',
    advanceMinutes: 0,
    sound: 'chime',
  }), /valid time zone/);
  assert.throws(() => validateAlarm({
    alarmAt: new Date(Date.now() - 10 * 60_000).toISOString(),
    timeZone: 'Africa/Lagos',
    repeatRule: 'none',
    advanceMinutes: 0,
    sound: 'chime',
  }), /has not passed/);
});

test('family task push subscriptions reject non-provider URLs', () => {
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/subscription-token',
    keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
  };
  assert.deepEqual(validatePushSubscription(subscription), {
    endpoint: subscription.endpoint,
    expirationTime: null,
    keys: subscription.keys,
  });
  assert.throws(() => validatePushSubscription({
    ...subscription,
    endpoint: 'https://example.com/collect',
  }), /unsupported notification subscription/);
  assert.throws(() => validatePushSubscription({
    ...subscription,
    endpoint: 'http://fcm.googleapis.com/fcm/send/subscription-token',
  }), /unsupported notification subscription/);
});

test('family task push dispatch refuses unauthenticated scheduler requests', async () => {
  const response = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return body; },
  };
  await familyTaskPushDispatchHandler({ method: 'POST', headers: {} }, response);
  assert.equal(response.statusCode, 401);
  assert.deepEqual(response.body, { error: 'Unauthorized.' });
});

test('a refused account is not dressed up as an outage', async () => {
  const source = await readFile(new URL('../src/familyTasks.js', import.meta.url), 'utf8');
  assert.match(source, /apiError\.accessDenied = response\.status === 403/, '403 must be recognised as a refusal');
  assert.match(source, /if \(state\.accessDenied\) \{/, 'the page needs a refusal panel of its own');

  const refusedBranch = source.indexOf('if (state.accessDenied) {');
  const outageBranch = source.indexOf('Family tasks are temporarily unavailable');
  assert.ok(refusedBranch > 0 && refusedBranch < outageBranch,
    'the refusal branch must run before the retry-able outage panel');

  assert.match(source, /Tasks are not open for this account yet\./, 'the panel says what is happening');
  assert.doesNotMatch(source, /Family plan/, 'tasks are no longer sold as a plan feature');
  assert.doesNotMatch(source, /href="\/pricing"/, 'so the refusal must not send a family to pricing');
});


test('a child on the dashboard with no sign-in is reported, not silently dropped', async () => {
  const childRowId = '123e4567-e89b-42d3-a456-426614174040';
  const admin = mockAdmin({
    children: [{ id: childRowId, parent_user_id: 'parent-id', name: 'Ada', status: 'active' }],
    guardian_access_requests: [],
    profiles: [],
    auth_users: [],
  });
  const context = await resolveFamilyContext(admin, { id: 'parent-id', email: 'parent@example.com', role: 'parent' });

  assert.deepEqual(context.children, [], 'a task cannot reach a child with no sign-in');
  assert.deepEqual(context.unlinked, [{ childRowId, name: 'Ada' }], 'the parent is told which child is stranded');
});

test('a linked child is never reported as unlinked', async () => {
  const childRowId = '123e4567-e89b-42d3-a456-426614174050';
  const learnerId = '123e4567-e89b-42d3-a456-426614174051';
  const admin = mockAdmin({
    children: [{ id: childRowId, parent_user_id: 'parent-id', name: 'Bisi', status: 'active' }],
    guardian_access_requests: [],
    profiles: [],
    auth_users: [{ id: learnerId, user_metadata: { child_id: childRowId, parent_user_id: 'parent-id' } }],
  });
  const context = await resolveFamilyContext(admin, { id: 'parent-id', email: 'parent@example.com', role: 'parent' });

  assert.deepEqual(context.children.map((child) => [child.id, child.name]), [[learnerId, 'Bisi']]);
  assert.deepEqual(context.unlinked, []);
});

test('the learner-only loader still answers with the roster array', async () => {
  const childRowId = '123e4567-e89b-42d3-a456-426614174060';
  const learnerId = '123e4567-e89b-42d3-a456-426614174061';
  const admin = mockAdmin({
    children: [{ id: childRowId, parent_user_id: 'parent-id', name: 'Tunde', status: 'active' }],
    guardian_access_requests: [],
    profiles: [],
    auth_users: [{ id: learnerId, user_metadata: { child_id: childRowId, parent_user_id: 'parent-id' } }],
  });
  const children = await loadGuardianLearners(admin, { id: 'parent-id', email: 'parent@example.com', role: 'parent' });
  assert.deepEqual(children.map((child) => child.id), [learnerId]);
});

test('the task API hands the stranded children to the dashboard', async () => {
  const source = await readFile(new URL('../src/server/familyTasksHandler.js', import.meta.url), 'utf8');
  assert.match(source, /unlinkedChildren: context\.unlinked \|\| \[\]/, 'the snapshot carries the report');
});

test('a parent sets a task from the children page and from each child card', async () => {
  const source = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  const childrenPageStart = source.indexOf("renderParentWorkspace('parent-children'");
  const childrenPage = source.slice(childrenPageStart, source.indexOf('function renderParentProgress(', childrenPageStart));

  assert.ok(childrenPageStart > 0, 'the children page renders');
  assert.match(childrenPage, /id="parentTaskStudio"/, 'the composer sits on the children page');
  assert.match(childrenPage, /data-action="parent-add-child"/, 'a parent still creates the child in place');
  assert.match(childrenPage, /Add your first child/, 'the empty page offers the add-child button');
  assert.doesNotMatch(childrenPage, /only after a guardian-approved account is connected/, 'adding a child needs no approval');
  assert.match(source, /data-action="parent-task-for-child"/, 'each child card can hand work to the composer');
  assert.match(source, /case 'parent-task-for-child':[\s\S]{0,80}parentTaskStudioFocus\(el\.dataset\.id\)/, 'the card action reaches the composer');
  assert.match(source, /new CustomEvent\('idilewa:task-for-child'/, 'the composer is addressed by event, not by reference');
});

test('the composer explains a child whose sign-in is missing', async () => {
  const source = await readFile(new URL('../src/familyTaskStudio.js', import.meta.url), 'utf8');
  assert.match(source, /unlinkedChildren/, 'the composer reads the report');
  assert.match(source, /without a working sign-in/, 'and says which child cannot receive a task');
  assert.match(source, /function focusChild\(childId\)/, 'a child card can point the composer at one child');
  assert.match(source, /idilewa:task-for-child/, 'the event the cards fire is the one it hears');
  assert.match(source, /Your children could not be loaded just now/, 'a failed load is not dressed up as an empty family');
});

test('sending a task is worded as sending, everywhere it can be done', async () => {
  const studio = await readFile(new URL('../src/familyTaskStudio.js', import.meta.url), 'utf8');
  const page = await readFile(new URL('../src/familyTasks.js', import.meta.url), 'utf8');

  assert.match(studio, /class="fts-primary"\$\{disabled\}>/, 'the composer still has one primary action');
  assert.match(studio, /\$\{busy \? 'Sending…' : 'Send task'\}/, 'and it sends');
  assert.doesNotMatch(studio, /'Set task'/, 'a parent is not asked to set work aside');
  assert.match(studio, /live\.textContent = 'Send task';/, 'the button returns to the same words after a send');

  assert.match(page, /\$\{editing \? 'Save changes' : 'Send task'\}/, 'the page button sends a new task and saves an edit');
  assert.doesNotMatch(page, /'Save task'/, 'the old words are gone');

  assert.match(studio, /setStatus\(result\.message \|\| 'Task sent\.', 'success'\)/, 'the composer repeats what the server reported');
  assert.match(page, /setMessage\(typeof result\?\.message === 'string' \? result\.message : 'Task sent\.'\)/, 'and so does the page');
});
