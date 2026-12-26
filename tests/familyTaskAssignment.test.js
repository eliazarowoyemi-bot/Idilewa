import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  FAMILY_TASK_DEGREES,
  FAMILY_TASK_MODULES,
  MAX_TASK_TITLE_LENGTH,
  composeTaskTitle,
  defaultPointsFor,
  draftFor,
  parseTaskTitle,
  renderTaskRow,
  taskDegree,
  taskModule,
} from '../src/familyTaskModules.js';
import { createTask } from '../src/server/familyTasksHandler.js';

import { createFamilyTaskEmail, formatTaskDue } from '../src/server/familyTaskEmail.js';

const CHILD_ID = '123e4567-e89b-42d3-a456-426614174100';
const PARENT_ID = '123e4567-e89b-42d3-a456-426614174101';
const TUTOR_ID = '123e4567-e89b-42d3-a456-426614174102';

function fakeAdmin({ notifyError = null, profileEmails = {} } = {}) {
  const inserted = { tasks: [], notifications: [] };
  let sequence = 0;
  return {
    inserted,
    from(table) {
      let payload = null;
      const filters = {};
      const query = {
        insert(rows) { payload = rows; return query; },
        select() { return query; },
        eq(column, value) { filters[column] = value; return query; },
        maybeSingle() {
          if (table === 'profiles') {
            const email = profileEmails[filters.id];
            return Promise.resolve({ data: email ? { email } : null, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        single() {
          sequence += 1;
          const row = {
            id: `123e4567-e89b-42d3-a456-42661417420${sequence % 10}`,
            status: 'assigned',
            created_at: new Date().toISOString(),
            ...payload,
          };
          inserted.tasks.push(row);
          return Promise.resolve({ data: row, error: null });
        },
        then(resolve) {
          if (table === 'family_task_notifications') {
            for (const row of Array.isArray(payload) ? payload : [payload]) inserted.notifications.push(row);
            return Promise.resolve({ data: null, error: notifyError }).then(resolve);
          }
          return Promise.resolve({ data: null, error: null }).then(resolve);
        },
      };
      return query;
    },
  };
}

function tutorContext(overrides = {}) {
  return {
    parentId: null,
    tutorId: TUTOR_ID,
    children: [{
      id: CHILD_ID,
      name: 'Ada',
      email: 'ada@example.com',
      points: 0,
      parentId: PARENT_ID,
      parentName: 'Mrs Okafor',
      parentEmail: 'parent@example.com',
      ...overrides,
    }],
  };
}

function captureEmails() {
  const sent = [];
  return {
    sent,
    send: async (payload) => {
      sent.push(payload);
      return true;
    },
  };
}

test('a tutor task reaches the child and the guardian, on the dashboard and by email', async () => {
  const admin = fakeAdmin();
  const mail = captureEmails();

  const result = await createTask(
    admin,
    { id: TUTOR_ID, role: 'educator', name: 'Tutor Kásàlí' },
    tutorContext(),
    {
      type: 'task',
      childId: CHILD_ID,
      module: 'speaking',
      degree: 'confident',
      title: 'Greet an elder with both hands',
      description: 'Practise it three times, then use it tonight.',
      language: 'Yorùbá',
      dueAt: '2027-01-08T17:00:00.000Z',
    },
    { sendEmail: mail.send },
  );

  assert.equal(admin.inserted.tasks.length, 1);
  const row = admin.inserted.tasks[0];
  assert.equal(row.parent_id, PARENT_ID, 'the task belongs to the family account');
  assert.equal(row.child_id, CHILD_ID);
  assert.equal(row.owner_role, 'child');
  assert.match(row.title, /^Speaking · Confident — Greet an elder with both hands$/);
  assert.equal(row.points, defaultPointsFor('speaking', 'confident'));
  assert.equal(result.delivery.notifications, 2, 'the learner and the guardian both get a dashboard card');
  assert.equal(result.delivery.emails, 2, 'and both get an email');

  const recipients = admin.inserted.notifications.map((notice) => notice.recipient_id).sort();
  assert.deepEqual(recipients, [CHILD_ID, PARENT_ID].sort());
  for (const notice of admin.inserted.notifications) {
    assert.equal(notice.category, 'task-assigned');
    assert.equal(notice.task_id, row.id);
    assert.equal(notice.parent_id, PARENT_ID);
    assert.equal(notice.child_id, CHILD_ID);
    assert.equal(notice.url, '/family-tasks');
    assert.ok(notice.title.length <= 120);
    assert.ok(notice.body.length <= 240);
  }

  const audiences = mail.sent.map((message) => message.audience).sort();
  assert.deepEqual(audiences, ['guardian', 'learner']);
  const guardian = mail.sent.find((message) => message.audience === 'guardian');
  assert.equal(guardian.to, 'parent@example.com');
  assert.equal(guardian.recipientName, 'Mrs Okafor');
  assert.equal(guardian.childName, 'Ada');
  assert.equal(guardian.assignerName, 'Tutor Kásàlí');
  const learner = mail.sent.find((message) => message.audience === 'learner');
  assert.equal(learner.to, 'ada@example.com');
});

test('a parent task is emailed to the child, and the parent is not emailed their own action', async () => {
  const admin = fakeAdmin();
  const mail = captureEmails();

  const result = await createTask(
    admin,
    { id: PARENT_ID, role: 'parent', name: 'Mrs Okafor' },
    { parentId: PARENT_ID, children: tutorContext().children },
    { type: 'task', childId: CHILD_ID, module: 'reading', degree: 'starter', title: 'Read one page aloud' },
    { sendEmail: mail.send },
  );

  assert.equal(result.delivery.notifications, 1, 'the child still gets a dashboard card');
  assert.equal(admin.inserted.notifications[0].recipient_id, CHILD_ID);
  assert.equal(result.delivery.emails, 1, 'and the child gets the task by email');
  assert.equal(mail.sent.length, 1, 'one email, not two');

  const [message] = mail.sent;
  assert.equal(message.audience, 'learner');
  assert.equal(message.to, 'ada@example.com');
  assert.equal(message.recipientName, 'Ada');
  assert.equal(message.assignerName, 'Mrs Okafor');
  assert.equal(message.taskTitle, 'Reading · Starter — Read one page aloud');
});

test('a child with no email address keeps the task and its dashboard card', async () => {
  const admin = fakeAdmin();
  const mail = captureEmails();

  const result = await createTask(
    admin,
    { id: PARENT_ID, role: 'parent', name: 'Mrs Okafor' },
    { parentId: PARENT_ID, children: tutorContext({ email: '' }).children },
    { type: 'task', childId: CHILD_ID, module: 'reading', degree: 'starter', title: 'Read one page aloud' },
    { sendEmail: mail.send },
  );

  assert.equal(admin.inserted.tasks.length, 1, 'the task is never lost to a missing mailbox');
  assert.equal(result.delivery.notifications, 1);
  assert.equal(result.delivery.emails, 0);
});

test('the child address is read from their profile, because the guardian roster has none', async () => {
  const admin = fakeAdmin({ profileEmails: { [CHILD_ID]: 'Ada@Example.com' } });
  const mail = captureEmails();

  const result = await createTask(
    admin,
    { id: PARENT_ID, role: 'parent', name: 'Mrs Okafor' },
    { parentId: PARENT_ID, children: [{ id: CHILD_ID, name: 'Ada', signedIn: true }] },
    { type: 'task', childId: CHILD_ID, module: 'reading', degree: 'starter', title: 'Read one page aloud' },
    { sendEmail: mail.send },
  );

  assert.equal(result.delivery.emails, 1);
  assert.equal(mail.sent[0].to, 'ada@example.com', 'the address is normalised before it is sent');
  assert.equal(mail.sent[0].audience, 'learner');
});

test('a tutor cannot set work for a child the family has not approved', async () => {
  const admin = fakeAdmin();
  await assert.rejects(
    () => createTask(
      admin,
      { id: TUTOR_ID, role: 'educator', name: 'Tutor K' },
      { parentId: null, tutorId: TUTOR_ID, children: [] },
      { type: 'task', childId: CHILD_ID, module: 'reading', title: 'Read one page' },
      { sendEmail: async () => true },
    ),
    (error) => error.statusCode === 404,
  );
  assert.equal(admin.inserted.tasks.length, 0);
});

test('a tutor task says so plainly when the guardian link is missing', async () => {
  const admin = fakeAdmin();
  await assert.rejects(
    () => createTask(
      admin,
      { id: TUTOR_ID, role: 'educator', name: 'Tutor K' },
      tutorContext({ parentId: '' }),
      { type: 'task', childId: CHILD_ID, module: 'reading', title: 'Read one page' },
      { sendEmail: async () => true },
    ),
    (error) => error.statusCode === 409 && /guardian/.test(error.message),
  );
  assert.equal(admin.inserted.tasks.length, 0);
});

test('a failed email never loses the task or the dashboard card', async () => {
  const admin = fakeAdmin({ notifyError: { message: 'notifications down' } });
  const result = await createTask(
    admin,
    { id: TUTOR_ID, role: 'educator', name: 'Tutor K' },
    tutorContext(),
    { type: 'task', childId: CHILD_ID, module: 'quiz', degree: 'growing', title: 'Ten questions' },
    {
      sendEmail: async () => false,
    },
  );
  assert.equal(admin.inserted.tasks.length, 1);
  assert.equal(result.delivery.notifications, 0);
  assert.equal(result.delivery.emails, 0);
});

test('a family can set as many tasks as it likes', async () => {
  const admin = fakeAdmin();
  for (let index = 0; index < 25; index += 1) {
    await createTask(
      admin,
      { id: PARENT_ID, role: 'parent', name: 'Mrs Okafor' },
      { parentId: PARENT_ID, children: tutorContext().children },
      { type: 'task', childId: CHILD_ID, module: 'vocabulary', degree: 'growing', title: `Word set ${index + 1}` },
      { sendEmail: async () => true },
    );
  }
  assert.equal(admin.inserted.tasks.length, 25, 'nothing counts or caps the twenty-sixth task');
});

test('every module and every degree survives the round trip through the stored title', () => {
  for (const module of FAMILY_TASK_MODULES) {
    for (const degree of FAMILY_TASK_DEGREES) {
      const title = composeTaskTitle({ moduleCode: module.code, degreeCode: degree.code, title: 'Try this at home' });
      assert.ok(title.length <= MAX_TASK_TITLE_LENGTH, `${module.code}/${degree.code} must fit a 120 character title`);
      const parsed = parseTaskTitle(title);
      assert.equal(parsed.moduleCode, module.code);
      assert.equal(parsed.degreeCode, degree.code);
      assert.equal(parsed.title, 'Try this at home');
    }
  }
});

test('a title typed before the library existed still reads as a custom task', () => {
  assert.deepEqual(parseTaskTitle('Read a story with Grandma'), {
    moduleCode: 'custom',
    degreeCode: 'growing',
    title: 'Read a story with Grandma',
  });
});

test('unknown choices fall back instead of refusing the family', () => {
  assert.equal(taskModule('nonsense').code, 'custom');
  assert.equal(taskDegree('nonsense').code, 'growing');
  const points = defaultPointsFor('nonsense', 'nonsense');
  assert.ok(points >= 0 && points <= 500);
});

test('the composer opens with a filled draft for each module', () => {
  const draft = draftFor('culture', 'stretch');
  assert.equal(draft.moduleCode, 'culture');
  assert.equal(draft.degreeCode, 'stretch');
  assert.ok(draft.title.length > 0);
  assert.ok(draft.notes.length > 0);
  assert.ok(draft.points > 0);
});

test('a task row shows the learner, the module and the stretch', () => {
  const row = renderTaskRow({
    child_name: 'Ada',
    activity: 'Greet an elder',
    module_label: 'Speaking',
    degree_label: 'Confident',
    status: 'assigned',
    points: 35,
    due_at: '2027-01-08T17:00:00.000Z',
  });
  assert.match(row, /Ada/);
  assert.match(row, /Speaking/);
  assert.match(row, /Confident/);
  assert.match(row, /Waiting/);
  assert.match(row, /35 points/);
  assert.match(row, /due 8 Jan/);
});

test('a task row cannot inject markup from a task title', () => {
  const row = renderTaskRow({ child_name: '<b>x</b>', activity: '<img src=x onerror=1>', points: 5 });
  assert.doesNotMatch(row, /<img src=x/);
  assert.match(row, /&lt;img src=x/);
});

test('the guardian email names the learner, the tutor and the task', () => {
  const email = createFamilyTaskEmail({
    audience: 'guardian',
    recipientName: 'Mrs Okafor',
    assignerName: 'Tutor Kásàlí',
    childName: 'Ada',
    taskTitle: 'Speaking · Confident — Greet an elder',
    taskNotes: 'Practise three times.',
    points: 35,
    dueLabel: formatTaskDue('2027-01-08T17:00:00.000Z'),
  });
  assert.match(email.subject, /New task for Ada from Tutor Kásàlí/);
  assert.match(email.text, /Greet an elder/);
  assert.match(email.text, /not tied to a subscription/);
  assert.match(email.html, /Open family tasks/);
  assert.doesNotMatch(email.html, /<script/i);
});

test('the learner email is written for the child, in their own words', () => {
  const email = createFamilyTaskEmail({
    audience: 'learner',
    recipientName: 'Ada',
    assignerName: 'Tutor Kásàlí',
    taskTitle: 'Quiz · Growing — Ten quick questions',
  });
  assert.match(email.subject, /New task from Tutor Kásàlí/);
  assert.match(email.text, /Ask your parent or guardian if you need help/);
});

test('an unsafe task title cannot break out of the email markup', () => {
  const email = createFamilyTaskEmail({
    audience: 'guardian',
    recipientName: '<b>Mrs</b>',
    taskTitle: '<img src=x onerror=alert(1)>',
  });
  assert.doesNotMatch(email.html, /<img src=x/);
  assert.match(email.html, /&lt;img src=x/);
});

test('both dashboards mount the same composer, with no plan check around it', async () => {
  const [parentUi, tutorUi, studio] = await Promise.all([
    readFile(new URL('../app.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/tutorWorkspace.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/familyTaskStudio.js', import.meta.url), 'utf8'),
  ]);

  assert.match(parentUi, /import \{ mountFamilyTaskStudio \} from '\.\/src\/familyTaskStudio\.js'/);
  assert.match(parentUi, /id="parentTaskStudio"/, 'the dashboard has a place for it');
  assert.match(parentUi, /mountParentTaskStudio\(\);/, 'and mounts it after the page is painted');
  assert.match(parentUi, /role: 'parent'/, 'as the parent');

  assert.match(tutorUi, /import \{ mountFamilyTaskStudio \} from '\.\/familyTaskStudio\.js'/);
  assert.match(tutorUi, /id="tutorTaskStudio"/, 'the Homework page has a place for it');
  assert.match(tutorUi, /role: 'educator'/, 'as the tutor');
  assert.match(tutorUi, /getSessionAccessToken/);

  assert.doesNotMatch(studio, /planRequired|Family plan|Upgrade to|subscription required/i,
    'nothing in the composer asks for a paid plan');
  assert.match(studio, /type: 'task'/, 'it posts a task to the existing endpoint');
  assert.match(studio, /FAMILY_TASK_MODULES/, 'the module list is shared, not copied');
});
