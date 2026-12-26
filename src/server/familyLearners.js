import { GuardianConsentError } from './guardianConsent.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AUTH_PAGE_SIZE = 1000;
const AUTH_PAGE_LIMIT = 5;
const ACTIVE_CHILD_STATUSES = ['pending_consent', 'active'];

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/**
 * Supabase has no "find user by metadata" call, so the child profile id a
 * guardian wrote is matched against the sign-in metadata that was stored with
 * it. Only the first few pages are read: a family dashboard never needs to
 * walk an enormous user table, and the guardian's own children are always
 * created long before that.
 */
async function listAuthUsers(admin) {
  if (typeof admin?.auth?.admin?.listUsers !== 'function') return [];
  const users = [];
  for (let page = 1; page <= AUTH_PAGE_LIMIT; page += 1) {
    let result;
    try {
      result = await admin.auth.admin.listUsers({ page, perPage: AUTH_PAGE_SIZE });
    } catch {
      break;
    }
    if (result?.error) break;
    const batch = Array.isArray(result?.data?.users) ? result.data.users : [];
    users.push(...batch);
    if (batch.length < AUTH_PAGE_SIZE) break;
  }
  return users;
}

/** The sign-in a guardian created for a `children` row, before the child ever signs in. */
function learnerByChildId(users, parentUserId) {
  const map = new Map();
  for (const user of users) {
    const metadata = user?.user_metadata || {};
    if (!isUuid(metadata?.child_id) || !user?.id) continue;
    if (metadata?.parent_user_id && metadata.parent_user_id !== parentUserId) continue;
    map.set(metadata.child_id, user.id);
  }
  return map;
}

/** The guardian behind a learner, from the metadata stored at child creation. */
function parentByLearnerId(users) {
  const map = new Map();
  for (const user of users) {
    const metadata = user?.user_metadata || {};
    if (user?.id && isUuid(metadata?.parent_user_id)) map.set(user.id, metadata.parent_user_id);
  }
  return map;
}

/**
 * Every learner a guardian can hand a task to, plus the children whose sign-in
 * went missing. A child added a minute ago is here too: the sign-in was created
 * with the profile, so it does not have to wait for the child to sign in before
 * schoolwork can be set.
 *
 * A child that shows on the dashboard but has no sign-in used to vanish from
 * this list without a word, so the parent was told "Add a child first" while
 * looking at their children. Those rows now come back as `unlinked` so the
 * task card can say what is actually wrong.
 */
export async function loadGuardianRoster(admin, parent) {
  const parentId = parent.id;
  const learners = new Map();
  const unlinked = [];

  const { data: childRows, error: childError } = await admin
    .from('children')
    .select('id,parent_user_id,name,status')
    .eq('parent_user_id', parentId)
    .in('status', ACTIVE_CHILD_STATUSES)
    .order('created_at', { ascending: true })
    .limit(200);
  if (childError) {
    throw new GuardianConsentError(503, 'Your family learners could not be loaded.');
  }

  let childRowByLearner = new Map();
  if ((childRows || []).length) {
    const users = await listAuthUsers(admin);
    childRowByLearner = learnerByChildId(users, parentId);
  }

  for (const child of childRows || []) {
    const learnerId = childRowByLearner.get(child.id);
    if (!learnerId) {
      unlinked.push({ childRowId: child.id, name: child.name || 'Learner' });
      continue;
    }
    learners.set(learnerId, {
      id: learnerId,
      childRowId: child.id,
      name: child.name || 'Learner',
      points: 0,
      signedIn: null,
      pending: child.status !== 'active',
    });
  }

  const { data: requests, error: requestsError } = await admin
    .from('guardian_access_requests')
    .select('id,learner_alias,claimed_by')
    .eq('parent_email', String(parent.email || '').trim().toLowerCase())
    .eq('status', 'used')
    .not('claimed_by', 'is', null)
    .limit(200);
  if (requestsError) {
    throw new GuardianConsentError(503, 'Your approved family links could not be checked.');
  }

  const requestByChild = new Map(
    (requests || []).filter((request) => request.claimed_by).map((request) => [request.claimed_by, request]),
  );
  const claimedIds = [...requestByChild.keys()];
  if (claimedIds.length) {
    const { data: profiles, error: profilesError } = await admin
      .from('profiles')
      .select('id,role,points,parent_consent_request_id')
      .in('id', claimedIds)
      .eq('role', 'child');
    if (profilesError) {
      throw new GuardianConsentError(503, 'Your approved family learners could not be loaded.');
    }
    for (const child of profiles || []) {
      const request = requestByChild.get(child.id);
      if (request?.id !== child.parent_consent_request_id) continue;
      const existing = learners.get(child.id);
      learners.set(child.id, {
        id: child.id,
        childRowId: existing?.childRowId || null,
        name: existing?.name || request.learner_alias || 'Learner',
        points: Number(child.points) || 0,
        signedIn: true,
        pending: false,
      });
    }
  }

  const linked = new Set([...learners.values()].map((learner) => learner.childRowId).filter(Boolean));
  return {
    children: [...learners.values()],
    unlinked: unlinked.filter((child) => !linked.has(child.childRowId)),
  };
}

/** The learners only, for callers that do not need the unlinked report. */
export async function loadGuardianLearners(admin, parent) {
  const { children } = await loadGuardianRoster(admin, parent);
  return children;
}

/**
 * Every learner a tutor may set work for: the children whose guardian approved
 * the connection. No plan, and no lesson booking, is consulted.
 */
export async function loadTutorLearners(admin, educatorId) {
  const { data: connections, error: connectionError } = await admin
    .from('educator_connection_requests')
    .select('id,child_id,status')
    .eq('educator_id', educatorId)
    .eq('status', 'approved')
    .limit(200);
  if (connectionError) {
    throw new GuardianConsentError(503, 'Your approved learners could not be loaded.');
  }

  const childIds = [...new Set((connections || []).map((row) => row.child_id).filter(isUuid))];
  if (!childIds.length) return [];

  const { data: profiles, error: profileError } = await admin
    .from('profiles')
    .select('id,name,email,role,points')
    .in('id', childIds)
    .eq('role', 'child');
  if (profileError) {
    throw new GuardianConsentError(503, 'Your approved learners could not be loaded.');
  }

  const users = await listAuthUsers(admin);
  const parentsByLearner = parentByLearnerId(users);
  const parentIds = [...new Set(childIds.map((id) => parentsByLearner.get(id)).filter(isUuid))];
  const parents = new Map();
  if (parentIds.length) {
    const { data: parentRows, error: parentError } = await admin
      .from('profiles')
      .select('id,name,email,role')
      .in('id', parentIds)
      .eq('role', 'parent');
    if (parentError) {
      throw new GuardianConsentError(503, 'The guardians for your learners could not be loaded.');
    }
    for (const parent of parentRows || []) parents.set(parent.id, parent);
  }

  return (profiles || []).map((child) => {
    const parent = parents.get(parentsByLearner.get(child.id)) || null;
    return {
      id: child.id,
      name: child.name || 'Learner',
      email: child.email || '',
      points: Number(child.points) || 0,
      parentId: parent?.id || '',
      parentName: parent?.name || 'Parent or guardian',
      parentEmail: parent?.email || '',
    };
  });
}

export { isUuid };
