import { countRows, selectRows } from './supabase.js';

const RANGE_DAYS = new Set([1, 7, 30, 90]);
const FAMILY_EVENTS = ['family.task_created', 'family.task_completed', 'family.reward_requested'];

export function normalizeFamilyDays(value) {
  const days = Number(value);
  return RANGE_DAYS.has(days) ? days : 7;
}

export function familySince(days, now = new Date()) {
  return new Date(now.getTime() - normalizeFamilyDays(days) * 24 * 60 * 60 * 1000).toISOString();
}

export function personRef(row) {
  if (!row) return null;
  return { id: row.id, name: row.name || 'Unnamed person', role: row.role || '' };
}

export function groupChildren(rows = [], profileById = new Map()) {
  const families = new Map();
  for (const row of rows) {
    if (!row.parent_user_id) continue;
    if (!families.has(row.parent_user_id)) {
      families.set(row.parent_user_id, {
        parent: personRef(profileById.get(row.parent_user_id)),
        children: [],
      });
    }
    families.get(row.parent_user_id).children.push({
      id: row.id,
      name: row.name || 'Unnamed child',
      ageGroup: row.age_group,
      status: row.status,
    });
  }
  return [...families.values()];
}

export async function getFamiliesOverview({ days = 7 } = {}) {
  const safeDays = normalizeFamilyDays(days);
  const since = familySince(safeDays);
  const now = new Date().toISOString();
  const sinceQuery = encodeURIComponent(since);
  const nowQuery = encodeURIComponent(now);

  const [
    parents,
    activeChildren,
    tasksCreated,
    tasksCompleted,
    tasksAwaiting,
    tasksOverdue,
    rewardsRequested,
    rewardsPending,
    familyPlans,
    taskRows,
    rewardRows,
    planRows,
    childRows,
    activityRows,
  ] = await Promise.all([
    countRows('profiles', 'role=eq.parent'),
    countRows('children', 'status=eq.active'),
    countRows('family_tasks', `created_at=gte.${sinceQuery}`),
    countRows('family_tasks', `status=eq.completed&completed_at=gte.${sinceQuery}`),
    countRows('family_tasks', 'status=eq.submitted'),
    countRows('family_tasks', `due_at=lt.${nowQuery}&status=in.(assigned,in_progress)`),
    countRows('family_reward_requests', `created_at=gte.${sinceQuery}`),
    countRows('family_reward_requests', 'status=eq.pending'),
    countRows('subscriptions', 'plan=eq.family&status=in.(active,trialing)'),
    selectRows('family_tasks', `select=id,parent_id,child_id,owner_role,title,language,points,status,due_at,completed_at,created_at&created_at=gte.${sinceQuery}&order=created_at.desc&limit=25`),
    selectRows('family_reward_requests', `select=id,parent_id,child_id,name,points,status,created_at,decided_at&created_at=gte.${sinceQuery}&order=created_at.desc&limit=25`),
    selectRows('subscriptions', `select=id,parent_user_id,plan,billing_period,currency,status,current_period_end&plan=eq.family&status=in.(active,trialing)&order=created_at.desc&limit=20`),
    selectRows('children', 'select=id,parent_user_id,name,age_group,status,created_at&status=eq.active&order=created_at.desc&limit=50'),
    selectRows('activity_events', `select=id,occurred_at,event_type,actor_role,route,source,metadata&event_type=in.(${FAMILY_EVENTS.join(',')})&occurred_at=gte.${sinceQuery}&order=occurred_at.desc&limit=30`),
  ]);

  const profileIds = [...new Set([
    ...(taskRows || []).flatMap((row) => [row.parent_id, row.child_id]),
    ...(rewardRows || []).flatMap((row) => [row.parent_id, row.child_id]),
    ...(planRows || []).map((row) => row.parent_user_id),
    ...(childRows || []).map((row) => row.parent_user_id),
  ].filter(Boolean))];
  const profiles = profileIds.length
    ? await selectRows('profiles', `select=id,name,role&id=in.(${profileIds.map(encodeURIComponent).join(',')})`)
    : [];
  const profileById = new Map((profiles || []).map((row) => [row.id, row]));

  return {
    range: { days: safeDays, since },
    stats: {
      parents,
      activeChildren,
      tasksCreated,
      tasksCompleted,
      tasksAwaiting,
      tasksOverdue,
      rewardsRequested,
      rewardsPending,
      familyPlans,
    },
    families: groupChildren(childRows, profileById),
    tasks: (taskRows || []).map((row) => ({
      id: row.id,
      parent: personRef(profileById.get(row.parent_id)),
      child: personRef(profileById.get(row.child_id)),
      ownerRole: row.owner_role,
      title: row.title,
      language: row.language,
      points: Number(row.points) || 0,
      status: row.status,
      dueAt: row.due_at,
      completedAt: row.completed_at,
      createdAt: row.created_at,
    })),
    rewards: (rewardRows || []).map((row) => ({
      id: row.id,
      parent: personRef(profileById.get(row.parent_id)),
      child: personRef(profileById.get(row.child_id)),
      name: row.name,
      points: Number(row.points) || 0,
      status: row.status,
      createdAt: row.created_at,
      decidedAt: row.decided_at,
    })),
    plans: (planRows || []).map((row) => ({
      id: row.id,
      parent: personRef(profileById.get(row.parent_user_id)),
      plan: row.plan,
      billingPeriod: row.billing_period,
      currency: String(row.currency || '').toLowerCase(),
      status: row.status,
      currentPeriodEnd: row.current_period_end,
    })),
    activity: activityRows || [],
  };
}
