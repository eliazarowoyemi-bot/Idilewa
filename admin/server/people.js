import { SENSITIVE_ROLES } from './constants.js';
import { countRows, selectRows } from './supabase.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PEOPLE_ROLES = new Set(['all', 'learner', 'child', 'adult', 'parent', 'educator', 'tutor', 'institution']);
const MONEY_ROLES = new Set(['super_admin', 'finance']);
const PROFILE_COLUMNS = 'id,email,name,role,avatar_url,points,streak,parent_consent_request_id,created_at,updated_at';

export function isPersonId(value) {
  return UUID_PATTERN.test(String(value || ''));
}

export function canSeeEmail(role) {
  return SENSITIVE_ROLES.includes(role);
}

export function canSeeMoney(role) {
  return MONEY_ROLES.has(role);
}

export function maskEmail(value) {
  const email = String(value || '').trim();
  const at = email.lastIndexOf('@');
  if (at < 1 || at === email.length - 1) return '';
  const local = email.slice(0, at);
  return `${local.slice(0, 1)}${local.length > 1 ? '***' : ''}@${email.slice(at + 1)}`;
}

export function sanitizeSearch(value) {
  return String(value ?? '')
    .trim()
    .slice(0, 80)
    .replace(/[%_*(),\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function peopleRoleFilter(role) {
  const value = String(role || 'all').toLowerCase();
  if (!PEOPLE_ROLES.has(value) || value === 'all') return '';
  if (value === 'learner') return 'role=in.(child,adult)';
  if (value === 'tutor') return 'role=eq.educator';
  return `role=eq.${value}`;
}

export function publicPerson(row, viewerRole) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name || 'Unnamed person',
    role: row.role || 'unknown',
    email: canSeeEmail(viewerRole) ? row.email : null,
    emailMasked: maskEmail(row.email),
    avatarUrl: row.avatar_url || '',
    points: Number(row.points) || 0,
    streak: Number(row.streak) || 0,
    gender: row.gender || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function profileSearchFilter(search, includeEmail) {
  const term = sanitizeSearch(search);
  if (!term) return '';
  const encoded = encodeURIComponent(term);
  return includeEmail
    ? `or=(name.ilike.*${encoded}*,email.ilike.*${encoded}*)`
    : `name.ilike.*${encoded}*`;
}

export async function listPeople({ role = 'all', search = '', limit = 50, offset = 0, viewerRole = '' } = {}) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const filters = [peopleRoleFilter(role), profileSearchFilter(search, canSeeEmail(viewerRole))].filter(Boolean);
  const filterQuery = filters.join('&');
  const [rows, total, all, learners, children, adults, parents, educators, institutions] = await Promise.all([
    selectRows('profiles', `${filterQuery ? `${filterQuery}&` : ''}select=${PROFILE_COLUMNS}&order=created_at.desc&limit=${safeLimit}&offset=${safeOffset}`),
    countRows('profiles', filterQuery, 'id'),
    countRows('profiles', '', 'id'),
    countRows('profiles', 'role=in.(child,adult)', 'id'),
    countRows('profiles', 'role=eq.child', 'id'),
    countRows('profiles', 'role=eq.adult', 'id'),
    countRows('profiles', 'role=eq.parent', 'id'),
    countRows('profiles', 'role=eq.educator', 'id'),
    countRows('profiles', 'role=eq.institution', 'id'),
  ]);
  return {
    people: (rows || []).map((row) => publicPerson(row, viewerRole)),
    total,
    limit: safeLimit,
    offset: safeOffset,
    counts: { all, learners, children, adults, parents, educators, institutions },
  };
}

function lessonFilterFor(person) {
  const id = encodeURIComponent(person.id);
  if (person.role === 'parent' && person.email) {
    return `guardian_email=eq.${encodeURIComponent(person.email)}`;
  }
  if (person.role === 'educator' || person.role === 'tutor') return `educator_id=eq.${id}`;
  return `or=(learner_id.eq.${id},educator_id.eq.${id})`;
}

export async function getPersonDetail(id, viewerRole) {
  if (!isPersonId(id)) return null;
  const rows = await selectRows('profiles', `select=${PROFILE_COLUMNS}&id=eq.${encodeURIComponent(id)}&limit=1`);
  const person = rows?.[0];
  if (!person) return null;

  const isParent = person.role === 'parent';
  const isLearner = person.role === 'child' || person.role === 'adult';
  const isTutor = person.role === 'educator' || person.role === 'tutor';
  const connectionQuery = `select=id,educator_id,child_id,status,created_at,decided_at&or=(educator_id.eq.${encodeURIComponent(id)},child_id.eq.${encodeURIComponent(id)})&order=created_at.desc&limit=30`;

  const [
    children,
    guardianRows,
    connections,
    subscriptions,
    payments,
    lessons,
    activity,
    progressCount,
  ] = await Promise.all([
    isParent
      ? selectRows('children', `select=id,name,age_group,gender,avatar,status,preferred_languages,learning_interests,created_at,updated_at&parent_user_id=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=50`)
      : Promise.resolve([]),
    person.parent_consent_request_id
      ? selectRows('guardian_access_requests', `select=id,learner_alias,child_email,parent_email,status,created_at,claimed_by&id=eq.${encodeURIComponent(person.parent_consent_request_id)}&limit=1`)
      : Promise.resolve([]),
    selectRows('educator_connection_requests', connectionQuery),
    isParent
      ? selectRows('subscriptions', `select=plan,billing_period,status,currency,current_period_end,cancel_at_period_end&parent_user_id=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=5`)
      : Promise.resolve([]),
    isParent && canSeeMoney(viewerRole)
      ? selectRows('payments', `select=id,plan,billing_period,amount_minor_units,currency,status,paid_at,created_at&parent_user_id=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=10`)
      : Promise.resolve([]),
    selectRows('lesson_bookings', `select=id,learner_id,educator_id,subject,starts_at,duration_minutes,status&${lessonFilterFor(person)}&order=starts_at.desc&limit=12`),
    selectRows('activity_events', `select=id,occurred_at,event_type,actor_role,route,source,metadata&actor_id=eq.${encodeURIComponent(id)}&order=occurred_at.desc&limit=15`),
    isLearner ? countRows('progress', `user_id=eq.${encodeURIComponent(id)}`, 'id') : Promise.resolve(0),
  ]);

  const counterpartIds = [...new Set((connections || [])
    .flatMap((row) => [row.educator_id, row.child_id])
    .filter((value) => value && value !== id))];
  const counterparts = counterpartIds.length
    ? await selectRows('profiles', `select=${PROFILE_COLUMNS}&id=in.(${counterpartIds.map(encodeURIComponent).join(',')})`)
    : [];
  const counterpartById = new Map((counterparts || []).map((row) => [row.id, row]));

  const guardian = guardianRows?.[0] || null;
  const parentRows = guardian?.parent_email
    ? await selectRows('profiles', `select=${PROFILE_COLUMNS}&email=eq.${encodeURIComponent(guardian.parent_email)}&limit=1`)
    : [];

  return {
    person: publicPerson(person, viewerRole),
    guardian: guardian ? {
      id: guardian.id,
      learnerAlias: guardian.learner_alias,
      childEmail: canSeeEmail(viewerRole) ? guardian.child_email : null,
      childEmailMasked: maskEmail(guardian.child_email),
      parentEmail: canSeeEmail(viewerRole) ? guardian.parent_email : null,
      parentEmailMasked: maskEmail(guardian.parent_email),
      status: guardian.status,
      claimedBy: guardian.claimed_by,
      createdAt: guardian.created_at,
    } : null,
    parent: publicPerson(parentRows?.[0], viewerRole),
    children: (children || []).map((child) => ({
      id: child.id,
      name: child.name,
      ageGroup: child.age_group,
      gender: child.gender,
      avatar: child.avatar,
      status: child.status,
      preferredLanguages: child.preferred_languages || [],
      learningInterests: child.learning_interests || [],
      createdAt: child.created_at,
      updatedAt: child.updated_at,
    })),
    connections: (connections || []).map((row) => {
      const otherId = row.educator_id === id ? row.child_id : row.educator_id;
      return {
        id: row.id,
        status: row.status,
        direction: row.educator_id === id ? 'tutor' : 'learner',
        createdAt: row.created_at,
        decidedAt: row.decided_at,
        person: publicPerson(counterpartById.get(otherId), viewerRole),
      };
    }),
    subscriptions: (subscriptions || []).map((row) => ({
      plan: row.plan,
      billingPeriod: row.billing_period,
      status: row.status,
      currency: row.currency,
      currentPeriodEnd: row.current_period_end,
      cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    })),
    payments: (payments || []).map((row) => ({
      id: row.id,
      plan: row.plan,
      billingPeriod: row.billing_period,
      amount: Number(row.amount_minor_units || 0) / 100,
      currency: String(row.currency || '').toUpperCase(),
      status: row.status,
      paidAt: row.paid_at,
      createdAt: row.created_at,
    })),
    lessons: (lessons || []).map((row) => ({
      id: row.id,
      subject: row.subject,
      startsAt: row.starts_at,
      durationMinutes: row.duration_minutes,
      status: row.status,
      role: row.learner_id === id ? 'learner' : row.educator_id === id ? 'tutor' : 'guardian',
    })),
    activity: activity || [],
    progressCount: Number(progressCount) || 0,
    capabilities: {
      canSeeEmail: canSeeEmail(viewerRole),
      canSeeMoney: canSeeMoney(viewerRole),
      isLearner,
      isParent,
      isTutor,
    },
  };
}
