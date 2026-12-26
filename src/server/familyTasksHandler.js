import {
  GuardianConsentError,
  readJsonBody,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { createFamilyTaskEmail, formatTaskDue } from './familyTaskEmail.js';
import {
  composeTaskTitle,
  defaultPointsFor,
  describeTask,
  isKnownTaskDegree,
  isKnownTaskModule,
} from '../familyTaskModules.js';
import { sendBrevoEmail } from './brevoEmail.js';
import {
  FAMILY_REWARDS,
  FAMILY_TASK_LANGUAGES,
  normalizeFamilyRewardSettings,
  normalizeFamilyTask,
  requireFamilyChildId,
  requireFamilyReward,
  requireFamilyTaskId,
  resolveFamilyContext,
} from './familyTasks.js';

const taskColumns = 'id,parent_id,child_id,owner_role,title,description,language,points,due_at,repeat_rule,status,feedback,minutes_tracked,started_at,created_at,submitted_at,completed_at';
const rewardColumns = 'id,parent_id,child_id,reward_code,name,points,extra_minutes,status,created_at,decided_at';
const alarmColumns = 'task_id,parent_id,child_id,enabled,alarm_at,next_fire_at,repeat_rule,time_zone,alarm_time,advance_minutes,sound,notify_parent,last_fired_at';
const notificationColumns = 'id,category,sound,title,body,url,created_at,read_at,task_id,snooze_count';
const alarmRepeatRules = new Set(['none', 'daily', 'weekdays', 'weekends', 'weekly']);
const alarmSounds = new Set(['chime', 'soft', 'bright', 'none']);
const alarmAdvanceMinutes = new Set([0, 5, 10, 15, 30, 60]);
const pushServiceHosts = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
]);

function failDatabase(error, message) {
  if (error?.message?.includes('FAMILY_TASK_CONFLICT')) {
    throw new GuardianConsentError(409, 'That item has changed. Refresh the page and try again.');
  }
  if (error?.message?.includes('FAMILY_DAILY_LIMIT')) {
    throw new GuardianConsentError(409, 'The daily extra-time limit would be exceeded.');
  }
  if (error?.message?.includes('FAMILY_INSUFFICIENT_POINTS')) {
    throw new GuardianConsentError(409, 'There are not enough available points for that reward.');
  }
  if (error?.message?.includes('FAMILY_ACCESS_DENIED')) {
    throw new GuardianConsentError(403, 'This action is not available for your family account.');
  }
  throw new GuardianConsentError(503, message);
}

function withChildName(row, childrenById) {
  return { ...row, child_name: childrenById.get(row.child_id)?.name || 'Learner' };
}

function withTaskModule(row) {
  const parsed = describeTask(row.title);
  return {
    ...row,
    module_code: parsed.moduleCode,
    degree_code: parsed.degreeCode,
    module_label: parsed.moduleLabel,
    degree_label: parsed.degreeLabel,
    activity: parsed.title,
  };
}

async function loadSnapshot(admin, profile, context) {
  const childrenById = new Map(context.children.map((child) => [child.id, child]));
  const childIds = [...childrenById.keys()];
  const canList = profile.role === 'adult' || childIds.length > 0;
  let tasks = [];
  let rewards = [];
  let alarms = [];
  if (canList) {
    let taskQuery = admin.from('family_tasks').select(taskColumns)
      .order('created_at', { ascending: false })
      .limit(250);
    if (profile.role === 'parent') {
      taskQuery = taskQuery.eq('parent_id', context.parentId).in('child_id', childIds).eq('owner_role', 'child');
    } else if (profile.role === 'educator') {
      // A tutor follows the children whose guardian approved the connection,
      // including the tasks their family set between lessons.
      taskQuery = taskQuery.in('child_id', childIds);
    } else {
      taskQuery = taskQuery.eq('parent_id', context.parentId).eq('child_id', profile.id);
    }
    const { data: taskRows, error: taskError } = await taskQuery;
    if (taskError) throw new GuardianConsentError(503, 'Family tasks could not be loaded.');
    tasks = (taskRows || []).map((row) => withTaskModule(withChildName(row, childrenById)));

    if (profile.role === 'parent' || profile.role === 'child') {
      let rewardQuery = admin.from('family_reward_requests').select(rewardColumns)
        .eq('parent_id', context.parentId)
        .order('created_at', { ascending: false })
        .limit(100);
      rewardQuery = profile.role === 'parent'
        ? rewardQuery.in('child_id', childIds)
        : rewardQuery.eq('child_id', profile.id);
      const { data: rewardRows, error: rewardError } = await rewardQuery;
      if (rewardError) throw new GuardianConsentError(503, 'Family rewards could not be loaded.');
      rewards = (rewardRows || []).map((row) => withChildName(row, childrenById));
    }

    const taskIds = tasks.map((task) => task.id);
    if (taskIds.length) {
      const { data: alarmRows, error: alarmError } = await admin.from('family_task_alarms')
        .select(alarmColumns)
        .in('task_id', taskIds);
      if (alarmError) throw new GuardianConsentError(503, 'Task reminders could not be loaded.');
      alarms = alarmRows || [];
    }
  }

  const { data: notifications, error: notificationError } = await admin
    .from('family_task_notifications')
    .select(notificationColumns)
    .eq('recipient_id', profile.id)
    .order('created_at', { ascending: false })
    .limit(50);
  if (notificationError) {
    throw new GuardianConsentError(503, 'Family notifications could not be loaded.');
  }

  let settings = { points_per_minute: 5, daily_limit: 30 };
  if (profile.role === 'parent' || profile.role === 'child') {
    const { data, error } = await admin.from('family_reward_settings')
      .select('points_per_minute,daily_limit')
      .eq('parent_id', context.parentId)
      .maybeSingle();
    if (error) throw new GuardianConsentError(503, 'Family reward settings could not be loaded.');
    if (data) settings = data;
  }

  return {
    userId: profile.id,
    role: profile.role,
    children: context.children,
    unlinkedChildren: context.unlinked || [],
    points: Number(profile.points) || 0,
    tasks,
    alarms,
    rewards,
    notifications: notifications || [],
    pushPublicKey: process.env.VAPID_PUBLIC_KEY || '',
    settings,
    availableRewards: FAMILY_REWARDS.map((reward) => ({
      ...reward,
      points: reward.minutes ? reward.minutes * settings.points_per_minute : reward.points,
    })),
  };
}

export function validateAlarm(body) {
  const alarmAt = new Date(body.alarmAt);
  if (!Number.isFinite(alarmAt.getTime()) || alarmAt.getTime() < Date.now() - 60_000) {
    throw new GuardianConsentError(400, 'Choose a reminder time that has not passed.');
  }
  const timeZone = typeof body.timeZone === 'string' ? body.timeZone.trim() : '';
  if (!timeZone || timeZone.length > 64) {
    throw new GuardianConsentError(400, 'Choose a valid time zone for this reminder.');
  }
  let timeParts;
  try {
    timeParts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(alarmAt);
  } catch {
    throw new GuardianConsentError(400, 'Choose a valid time zone for this reminder.');
  }
  const part = (type) => timeParts.find((item) => item.type === type)?.value;
  const repeatRule = typeof body.repeatRule === 'string' ? body.repeatRule : '';
  if (!alarmRepeatRules.has(repeatRule)) {
    throw new GuardianConsentError(400, 'Choose a supported reminder repeat schedule.');
  }
  const advanceMinutes = Number(body.advanceMinutes);
  if (!alarmAdvanceMinutes.has(advanceMinutes)) {
    throw new GuardianConsentError(400, 'Choose a supported advance reminder.');
  }
  const sound = typeof body.sound === 'string' ? body.sound : '';
  if (!alarmSounds.has(sound)) {
    throw new GuardianConsentError(400, 'Choose a supported reminder sound.');
  }
  return {
    alarm_at: alarmAt.toISOString(),
    next_fire_at: new Date(alarmAt.getTime() - advanceMinutes * 60_000).toISOString(),
    repeat_rule: repeatRule,
    time_zone: timeZone,
    alarm_time: `${part('hour')}:${part('minute')}:${part('second')}`,
    advance_minutes: advanceMinutes,
    sound,
    notify_parent: body.notifyParent === true,
  };
}

async function saveTaskAlarm(admin, profile, context, body) {
  const taskId = requireFamilyTaskId(body.taskId);
  let query = admin.from('family_tasks')
    .select('id,parent_id,child_id,owner_role,status')
    .eq('id', taskId);
  if (profile.role === 'parent') {
    const childIds = context.children.map((child) => child.id);
    if (!childIds.length) throw new GuardianConsentError(404, 'That family task could not be found.');
    query = query.eq('parent_id', profile.id).in('child_id', childIds).eq('owner_role', 'child');
  } else if (profile.role === 'child') {
    query = query.eq('parent_id', context.parentId).eq('child_id', profile.id).eq('owner_role', 'child');
  } else {
    query = query.eq('parent_id', profile.id).eq('child_id', profile.id).eq('owner_role', 'adult');
  }
  const { data: task, error: taskError } = await query.maybeSingle();
  if (taskError) throw new GuardianConsentError(503, 'The task reminder could not be checked.');
  if (!task) throw new GuardianConsentError(404, 'That family task could not be found.');
  if (['submitted', 'completed'].includes(task.status)) {
    throw new GuardianConsentError(409, 'Reminders are available only for tasks that are still in progress.');
  }

  if (body.enabled === false) {
    const { error } = await admin.from('family_task_alarms')
      .update({
        enabled: false,
        next_fire_at: null,
        configuration_updated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('task_id', taskId);
    if (error) throw new GuardianConsentError(503, 'The task reminder could not be turned off.');
    return;
  }

  const alarm = validateAlarm(body);
  const { error } = await admin.from('family_task_alarms').upsert({
    task_id: task.id,
    parent_id: task.parent_id,
    child_id: task.child_id,
    enabled: true,
    ...alarm,
    configuration_updated_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'task_id' });
  if (error) throw new GuardianConsentError(503, 'The task reminder could not be saved.');
}

export function validatePushSubscription(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || typeof value.endpoint !== 'string'
    || typeof value.keys?.p256dh !== 'string'
    || typeof value.keys?.auth !== 'string') {
    throw new GuardianConsentError(400, 'This device returned an invalid notification subscription.');
  }
  let endpoint;
  try {
    endpoint = new URL(value.endpoint);
  } catch {
    throw new GuardianConsentError(400, 'This device returned an invalid notification subscription.');
  }
  const supportedHost = pushServiceHosts.has(endpoint.hostname)
    || endpoint.hostname.endsWith('.push.apple.com')
    || endpoint.hostname.endsWith('.notify.windows.com');
  const validKey = (key, maxLength) => typeof key === 'string'
    && key.length >= 16
    && key.length <= maxLength
    && /^[A-Za-z0-9_-]+$/.test(key);
  if (endpoint.protocol !== 'https:' || endpoint.port || endpoint.username || endpoint.password
    || !supportedHost || value.endpoint.length > 2048
    || !validKey(value.keys.p256dh, 256) || !validKey(value.keys.auth, 128)) {
    throw new GuardianConsentError(400, 'This device returned an unsupported notification subscription.');
  }
  return {
    endpoint: value.endpoint,
    expirationTime: Number.isFinite(value.expirationTime) ? value.expirationTime : null,
    keys: { p256dh: value.keys.p256dh, auth: value.keys.auth },
  };
}

function requireRole(profile, role) {
  if (profile.role !== role) {
    throw new GuardianConsentError(403, 'This action is not available for your account.');
  }
}

/** The library the dashboards offer, or a plain custom task. */
export function normalizeTaskModuleInput(body = {}) {
  const module = String(body.module ?? body.moduleCode ?? '').trim().toLowerCase();
  const degree = String(body.degree ?? body.degreeCode ?? '').trim().toLowerCase();
  return {
    moduleCode: isKnownTaskModule(module) ? module : 'custom',
    degreeCode: isKnownTaskDegree(degree) ? degree : 'growing',
  };
}

function notificationFor({ recipientId, parentId, childId, taskId, title, body }) {
  return {
    recipient_id: recipientId,
    parent_id: parentId,
    child_id: childId,
    task_id: taskId,
    category: 'task-assigned',
    title: title.slice(0, 120),
    body: body.slice(0, 240),
    url: '/family-tasks',
  };
}

/**
 * The learner's own mailbox, read straight from their profile. The guardian
 * roster carries names and points, not addresses, so a child's email is fetched
 * here and never travels to the dashboard.
 */
async function learnerEmailFor(admin, childId) {
  if (!childId) return '';
  try {
    const { data, error } = await admin.from('profiles')
      .select('email')
      .eq('id', childId)
      .maybeSingle();
    if (error) return '';
    return String(data?.email || '').trim().toLowerCase();
  } catch (error) {
    console.error('[family-tasks] A learner address could not be read.', {
      message: String(error?.message || '').slice(0, 160),
    });
    return '';
  }
}

async function sendAssignmentEmail(payload) {
  const to = String(payload.to || '').trim().toLowerCase();
  if (!to || !process.env.IDILEWA_BREVO) return false;
  try {
    const message = createFamilyTaskEmail(payload);
    await sendBrevoEmail({ to, subject: message.subject, html: message.html, text: message.text });
    return true;
  } catch (error) {
    // A missing mailbox must never lose the task itself.
    console.error('[family-tasks] A task email could not be sent.', {
      audience: payload.audience,
      message: String(error?.message || '').slice(0, 160),
    });
    return false;
  }
}

/**
 * The task is saved first, then delivered. Dashboard notifications are written
 * for every assignment. A task sent from the family dashboard is emailed to the
 * learner, so it lands where they already look; a tutor's task goes to the
 * learner and to their guardian, and never to the parent twice for their own
 * action.
 */
export async function deliverAssignment(admin, {
  task,
  assignerRole,
  assignerName,
  childId,
  childName,
  parentId,
  parentName,
  parentEmail,
  childEmail,
  actorId,
}, sendEmail = sendAssignmentEmail) {
  const dueLabel = formatTaskDue(task.due_at);
  const summary = dueLabel ? `${task.title} · due ${dueLabel}` : task.title;
  const rows = [];

  if (childId && childId !== actorId) {
    rows.push(notificationFor({
      recipientId: childId,
      parentId,
      childId,
      taskId: task.id,
      title: assignerRole === 'tutor' ? `New task from ${assignerName}` : 'A new task is waiting',
      body: summary,
    }));
  }
  if (assignerRole === 'tutor' && parentId && parentId !== actorId) {
    rows.push(notificationFor({
      recipientId: parentId,
      parentId,
      childId,
      taskId: task.id,
      title: `New task for ${childName}`,
      body: `${assignerName} set: ${summary}`,
    }));
  }

  let notifications = 0;
  if (rows.length) {
    const { error } = await admin.from('family_task_notifications').insert(rows);
    if (error) {
      console.error('[family-tasks] Task notifications could not be stored.', {
        message: String(error.message || '').slice(0, 160),
      });
    } else {
      notifications = rows.length;
    }
  }

  if (assignerRole === 'adult') return { notifications, emails: 0 };

  const base = {
    assignerName,
    childName,
    taskTitle: task.title,
    taskNotes: task.description,
    points: task.points,
    language: task.language,
    dueLabel,
  };
  const messages = [];
  if (['tutor', 'parent'].includes(assignerRole) && childEmail) {
    messages.push({ ...base, audience: 'learner', recipientName: childName, to: childEmail });
  }
  if (assignerRole === 'tutor' && parentEmail) {
    messages.push({ ...base, audience: 'guardian', recipientName: parentName, to: parentEmail });
  }
  const delivered = await Promise.all(messages.map((message) => sendEmail(message)));
  return { notifications, emails: delivered.filter(Boolean).length };
}

export async function createTask(admin, profile, context, body, { sendEmail } = {}) {
  const { moduleCode, degreeCode } = normalizeTaskModuleInput(body);
  const task = normalizeFamilyTask({
    ...body,
    language: body.language || FAMILY_TASK_LANGUAGES[0],
    title: composeTaskTitle({ moduleCode, degreeCode, title: body.title }),
    points: body.points ?? defaultPointsFor(moduleCode, degreeCode),
  });

  let childId;
  let ownerRole;
  let parentId;
  let assignerRole;
  let learner = null;

  if (profile.role === 'parent') {
    childId = requireFamilyChildId(body.childId);
    learner = context.children.find((child) => child.id === childId) || null;
    if (!learner) {
      throw new GuardianConsentError(404, 'That learner is not linked to this family account.');
    }
    ownerRole = 'child';
    parentId = context.parentId;
    assignerRole = 'parent';
  } else if (profile.role === 'adult') {
    childId = profile.id;
    ownerRole = 'adult';
    parentId = context.parentId;
    assignerRole = 'adult';
  } else if (profile.role === 'educator') {
    childId = requireFamilyChildId(body.childId);
    learner = context.children.find((child) => child.id === childId) || null;
    if (!learner) {
      throw new GuardianConsentError(404, 'That learner is not connected to your tutor account.');
    }
    if (!learner.parentId) {
      throw new GuardianConsentError(409, 'This learner’s guardian is not linked yet, so the task cannot reach the family. Ask the family to open their dashboard once, then try again.');
    }
    ownerRole = 'child';
    parentId = learner.parentId;
    assignerRole = 'tutor';
  } else {
    throw new GuardianConsentError(403, 'Only a parent, adult or tutor can create family tasks.');
  }

  const { data, error } = await admin.from('family_tasks')
    .insert({
      ...task,
      parent_id: parentId,
      child_id: childId,
      owner_role: ownerRole,
    })
    .select(taskColumns)
    .single();
  if (error || !data) {
    throw new GuardianConsentError(503, 'The family task could not be saved.');
  }

  const childEmail = learner?.email || (assignerRole === 'parent' || assignerRole === 'tutor'
    ? await learnerEmailFor(admin, childId)
    : '');

  const delivery = await deliverAssignment(admin, {
    task: data,
    assignerRole,
    assignerName: String(profile.name || (assignerRole === 'tutor' ? 'Your tutor' : 'Your family')).slice(0, 80),
    childId,
    childName: learner?.name || 'Learner',
    parentId,
    parentName: learner?.parentName || '',
    parentEmail: learner?.parentEmail || '',
    childEmail,
    actorId: profile.id,
  }, sendEmail);

  return { task: withTaskModule({ ...data, child_name: learner?.name || 'Learner' }), delivery };
}

async function updateTask(admin, profile, context, body) {
  const id = requireFamilyTaskId(body.taskId);
  const task = normalizeFamilyTask(body);
  let query = admin.from('family_tasks').update({
    ...task,
    updated_at: new Date().toISOString(),
  })
    .eq('id', id)
    .eq('parent_id', context.parentId)
    .eq('status', 'assigned');
  if (profile.role === 'parent') {
    const childIds = context.children.map((child) => child.id);
    if (!childIds.length) throw new GuardianConsentError(404, 'That family task could not be found.');
    query = query.in('child_id', childIds).eq('owner_role', 'child');
  } else if (profile.role === 'adult') {
    query = query.eq('child_id', profile.id).eq('owner_role', 'adult');
  } else {
    throw new GuardianConsentError(403, 'Only a parent or adult can edit family tasks.');
  }
  const { data, error } = await query.select('id').maybeSingle();
  if (error) throw new GuardianConsentError(503, 'The family task could not be updated.');
  if (!data) throw new GuardianConsentError(409, 'Only an assigned task can be edited.');
}

async function deleteTask(admin, profile, context, body) {
  const id = requireFamilyTaskId(body.taskId);
  let query = admin.from('family_tasks').delete()
    .eq('id', id)
    .eq('parent_id', context.parentId)
    .eq('status', 'assigned');
  if (profile.role === 'parent') {
    const childIds = context.children.map((child) => child.id);
    if (!childIds.length) throw new GuardianConsentError(404, 'That family task could not be found.');
    query = query.in('child_id', childIds).eq('owner_role', 'child');
  } else if (profile.role === 'adult') {
    query = query.eq('child_id', profile.id).eq('owner_role', 'adult');
  } else {
    throw new GuardianConsentError(403, 'Only a parent or adult can delete family tasks.');
  }
  const { data, error } = await query.select('id').maybeSingle();
  if (error) throw new GuardianConsentError(503, 'The family task could not be deleted.');
  if (!data) throw new GuardianConsentError(409, 'Only an assigned task can be deleted.');
}

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const { admin, profile } = await requireAuthenticatedProfile(req, ['parent', 'child', 'adult', 'educator']);
    const context = await resolveFamilyContext(admin, profile);
    if (req.method === 'GET') {
      return sendApiJson(res, 200, await loadSnapshot(admin, profile, context));
    }

    const body = readJsonBody(req);
    if (req.method === 'POST') {
      if (body.type === 'task') {
        const created = await createTask(admin, profile, context, body);
        const emailed = Number(created.delivery?.emails || 0) > 0;
        const message = profile.role === 'educator'
          ? `Task sent to ${created.task.child_name}. The learner and their parent or guardian were notified.`
          : emailed
            ? `Task sent to ${created.task.child_name}. The email is on its way.`
            : `Task sent to ${created.task.child_name}. It is on their dashboard, but they have no email address on file yet.`;
        return sendApiJson(res, 201, { message, task: created.task, delivery: created.delivery });
      }
      if (body.type === 'reward-settings') {
        requireRole(profile, 'parent');
        const settings = normalizeFamilyRewardSettings(body);
        const { error } = await admin.from('family_reward_settings').upsert({
          parent_id: profile.id,
          ...settings,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'parent_id' });
        if (error) throw new GuardianConsentError(503, 'Family reward settings could not be saved.');
        return sendApiJson(res, 200, { message: 'Reward settings saved.' });
      }
      if (body.type === 'reward') {
        requireRole(profile, 'child');
        const reward = requireFamilyReward(body.code);
        const { data, error } = await admin.rpc('request_family_reward', {
          p_parent_id: context.parentId,
          p_child_id: profile.id,
          p_reward_code: reward.code,
        });
        if (error) failDatabase(error, 'The reward request could not be saved.');
        return sendApiJson(res, 201, { reward: data });
      }
      if (body.type === 'task-alarm') {
        await saveTaskAlarm(admin, profile, context, body);
        return sendApiJson(res, 200, { message: body.enabled === false ? 'Reminder turned off.' : 'Reminder saved.' });
      }
      if (body.type === 'push-subscription') {
        if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
          throw new GuardianConsentError(503, 'Device notifications are not configured yet.');
        }
        const subscription = validatePushSubscription(body.subscription);
        const { data: currentSubscription, error: existingError } = await admin
          .from('family_task_push_subscriptions')
          .select('id')
          .eq('profile_id', profile.id)
          .eq('endpoint', subscription.endpoint)
          .maybeSingle();
        if (existingError) {
          throw new GuardianConsentError(503, 'This device notification setting could not be checked.');
        }
        if (!currentSubscription) {
          const { count, error: countError } = await admin
            .from('family_task_push_subscriptions')
            .select('id', { count: 'exact', head: true })
            .eq('profile_id', profile.id);
          if (countError) {
            throw new GuardianConsentError(503, 'This device notification setting could not be checked.');
          }
          if (count >= 5) {
            throw new GuardianConsentError(409, 'This account already has notifications enabled on five devices.');
          }
        }
        const { error } = await admin.from('family_task_push_subscriptions').upsert({
          profile_id: profile.id,
          endpoint: subscription.endpoint,
          subscription,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'profile_id,endpoint' });
        if (error) throw new GuardianConsentError(503, 'This device could not be registered for notifications.');
        return sendApiJson(res, 201, { message: 'This device is ready for notifications.' });
      }
      if (body.type === 'push-unsubscribe') {
        if (typeof body.endpoint !== 'string' || body.endpoint.length > 2048) {
          throw new GuardianConsentError(400, 'This device notification subscription is invalid.');
        }
        const { error } = await admin.from('family_task_push_subscriptions')
          .delete()
          .eq('profile_id', profile.id)
          .eq('endpoint', body.endpoint);
        if (error) throw new GuardianConsentError(503, 'This device could not be removed from notifications.');
        return sendApiJson(res, 200, { message: 'This device was removed from notifications.' });
      }
      if (body.type === 'snooze-notification') {
        const notificationId = requireFamilyTaskId(body.notificationId);
        const { data: notification, error: notificationError } = await admin
          .from('family_task_notifications')
          .select('id,parent_id,child_id,task_id,category,sound,title,body,snooze_count')
          .eq('id', notificationId)
          .eq('recipient_id', profile.id)
          .eq('category', 'alarm')
          .maybeSingle();
        if (notificationError) {
          throw new GuardianConsentError(503, 'The reminder could not be snoozed.');
        }
        if (!notification) throw new GuardianConsentError(404, 'That reminder could not be found.');
        if (notification.snooze_count >= 3) {
          throw new GuardianConsentError(409, 'This reminder has already been snoozed three times.');
        }
        const { error: snoozeError } = await admin.from('family_task_notifications').insert({
          recipient_id: profile.id,
          parent_id: notification.parent_id,
          child_id: notification.child_id,
          task_id: notification.task_id,
          category: 'alarm',
          sound: notification.sound,
          title: notification.title,
          body: notification.body,
          url: '/family-tasks',
          deliver_after: new Date(Date.now() + 10 * 60_000).toISOString(),
          snooze_count: notification.snooze_count + 1,
        });
        if (snoozeError) throw new GuardianConsentError(503, 'The reminder could not be snoozed.');
        const { error: readError } = await admin.from('family_task_notifications')
          .update({ read_at: new Date().toISOString() })
          .eq('id', notification.id)
          .eq('recipient_id', profile.id);
        if (readError) throw new GuardianConsentError(503, 'The reminder could not be snoozed.');
        return sendApiJson(res, 201, { message: 'Reminder snoozed for 10 minutes.' });
      }
      throw new GuardianConsentError(400, 'Choose a supported family task action.');
    }

    if (body.action === 'read-notification') {
      const notificationId = requireFamilyTaskId(body.notificationId);
      const { data, error } = await admin.from('family_task_notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', notificationId)
        .eq('recipient_id', profile.id)
        .select('id')
        .maybeSingle();
      if (error) throw new GuardianConsentError(503, 'The notification could not be updated.');
      if (!data) throw new GuardianConsentError(404, 'That notification could not be found.');
      return sendApiJson(res, 200, { message: 'Notification marked as read.' });
    }
    if (body.action === 'task-alarm') {
      await saveTaskAlarm(admin, profile, context, body);
      return sendApiJson(res, 200, { message: body.enabled === false ? 'Reminder turned off.' : 'Reminder saved.' });
    }
    if (body.action === 'start' || body.action === 'pause' || body.action === 'submit'
      || (profile.role === 'adult' && body.action === 'complete')) {
      if (!['child', 'adult'].includes(profile.role)) {
        throw new GuardianConsentError(403, 'Only the assigned learner can update this task.');
      }
      const { data, error } = await admin.rpc('transition_family_task', {
        p_task_id: requireFamilyTaskId(body.taskId),
        p_user_id: profile.id,
        p_action: body.action,
      });
      if (error) failDatabase(error, 'The task could not be updated.');
      return sendApiJson(res, 200, { task: data });
    }
    if (body.action === 'approve' || body.action === 'revise') {
      requireRole(profile, 'parent');
      const feedback = typeof body.feedback === 'string' ? body.feedback.trim() : '';
      if (body.action === 'revise' && (!feedback || feedback.length > 500)) {
        throw new GuardianConsentError(400, 'Add feedback of 1 to 500 characters.');
      }
      const { data, error } = await admin.rpc('decide_family_task', {
        p_task_id: requireFamilyTaskId(body.taskId),
        p_parent_id: profile.id,
        p_decision: body.action,
        p_feedback: body.action === 'revise' ? feedback : null,
      });
      if (error) failDatabase(error, 'The task decision could not be saved.');
      return sendApiJson(res, 200, { task: data });
    }
    if (body.action === 'edit') {
      await updateTask(admin, profile, context, body);
      return sendApiJson(res, 200, { message: 'Task updated.' });
    }
    if (body.action === 'delete') {
      await deleteTask(admin, profile, context, body);
      return sendApiJson(res, 200, { message: 'Task deleted.' });
    }
    if (body.action === 'decide-reward') {
      requireRole(profile, 'parent');
      if (!['approve', 'reject'].includes(body.decision)) {
        throw new GuardianConsentError(400, 'Choose whether to approve or decline this reward.');
      }
      const { data, error } = await admin.rpc('decide_family_reward', {
        p_reward_id: requireFamilyTaskId(body.rewardId),
        p_parent_id: profile.id,
        p_decision: body.decision,
      });
      if (error) failDatabase(error, 'The reward decision could not be saved.');
      return sendApiJson(res, 200, { reward: data });
    }
    throw new GuardianConsentError(400, 'Choose a supported family task action.');
  } catch (error) {
    return sendApiFailure(res, error, 'family/tasks');
  }
}
