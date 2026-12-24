/**
 * Who a tutor can invite to a live lesson.
 *
 * The list is the `children` table: every profile a parent created on their own
 * dashboard. That is the record a guardian manages, so a child who has not been
 * given a sign-in yet still appears and can still be sent a meeting link through
 * their guardian's address.
 *
 * What leaves the server is a display name, the guardian's name, the connection
 * state and a masked delivery hint — never a full email address, following the
 * rule the family directory already sets. The addresses stay here, on the
 * server, and are used to send the meeting link.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DIRECTORY_LIMIT = 300;
const AUDIENCE_LIMIT = 25;
const IN_CHUNK = 100;
const CHILD_STATUSES = ['active', 'pending_consent'];

export function isEmail(value) {
  return typeof value === 'string' && EMAIL_PATTERN.test(value.trim());
}

/** `ada.okafor@gmail.com` becomes `a•••@gmail.com`: enough to recognise, not enough to reuse. */
export function maskEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  const at = email.lastIndexOf('@');
  if (at < 1) return '';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const dots = Math.min(3, Math.max(1, local.length - 1));
  return `${local.slice(0, 1)}${'•'.repeat(dots)}@${domain}`;
}

export function splitEmails(value) {
  const text = typeof value === 'string' ? value : '';
  const found = text.split(/[,;\s]+/).map((item) => item.trim().toLowerCase()).filter(isEmail);
  return [...new Set(found)];
}

/**
 * PostgREST filters that match a whole address inside a comma-separated column.
 * A plain substring match would show one family another family's lesson, so the
 * separators are part of the pattern, and values containing commas are quoted
 * because PostgREST splits `or` on commas.
 */
export function emailMatchPatterns(emails, { column = 'child_email', limit = 6 } = {}) {
  return (Array.isArray(emails) ? emails : [])
    .map((value) => String(value || '').trim().toLowerCase())
    .filter(isEmail)
    .slice(0, limit)
    .flatMap((email) => [
      `${column}.eq.${email}`,
      `${column}.ilike."${email}, %"`,
      `${column}.ilike."%, ${email}"`,
      `${column}.ilike."%, ${email}, %"`,
    ]);
}

function chunks(list) {
  const out = [];
  for (let index = 0; index < list.length; index += IN_CHUNK) out.push(list.slice(index, index + IN_CHUNK));
  return out;
}

function unique(list) {
  return [...new Set(list.filter(Boolean))];
}

async function readRows(query) {
  const { data, error } = await query;
  if (error) return [];
  return Array.isArray(data) ? data : [];
}

async function readIn(admin, table, columns, column, values) {
  const wanted = unique(values);
  if (!wanted.length) return [];
  return (await Promise.all(chunks(wanted).map((part) => readRows(
    admin.from(table).select(columns).in(column, part),
  )))).flat();
}

/** Guardian name and address for each parent account. */
async function readGuardians(admin, parentIds) {
  const rows = await readIn(admin, 'profiles', 'id,name,email,role', 'id', parentIds);
  const byId = new Map();
  for (const row of rows) {
    if (row.role && row.role !== 'parent') continue;
    const email = typeof row.email === 'string' ? row.email.trim().toLowerCase() : '';
    byId.set(row.id, {
      name: typeof row.name === 'string' ? row.name.trim() : '',
      email: isEmail(email) ? email : '',
    });
  }
  return byId;
}

/**
 * The child's own sign-in address, when one was created. A guardian approval
 * carries the address the learner claimed, and the family directory already
 * matches it to the child by guardian address plus learner name.
 */
async function readChildAccounts(admin, guardians) {
  const emails = unique([...guardians.values()].map((guardian) => guardian.email));
  const rows = await readIn(admin, 'guardian_access_requests', 'parent_email,learner_alias,child_email,claimed_by,status', 'parent_email', emails);
  const byKey = new Map();
  for (const row of rows) {
    if (row.status && row.status !== 'used') continue;
    const parentEmail = String(row.parent_email || '').trim().toLowerCase();
    const alias = String(row.learner_alias || '').trim().toLowerCase();
    const childEmail = String(row.child_email || '').trim().toLowerCase();
    if (!parentEmail || !alias) continue;
    byKey.set(`${parentEmail}|${alias}`, {
      email: isEmail(childEmail) ? childEmail : '',
      learnerUserId: typeof row.claimed_by === 'string' ? row.claimed_by : '',
    });
  }
  return byKey;
}

/** How this tutor already stands with each learner sign-in. */
async function readConnectionStates(admin, educatorId, learnerUserIds) {
  const states = new Map();
  if (!educatorId) return states;
  const rows = await readIn(admin, 'educator_connection_requests', 'child_id,status,created_at', 'child_id', learnerUserIds);
  const rank = { approved: 4, pending: 3, pending_guardian: 3, declined: 2, withdrawn: 2, expired: 1 };
  for (const row of rows) {
    if (!row.child_id) continue;
    const current = states.get(row.child_id);
    if (!current || (rank[row.status] || 0) > (rank[current] || 0)) states.set(row.child_id, row.status);
  }
  return states;
}

/**
 * Joins the parent-managed child rows onto the guardian account and, where one
 * exists, the child's own sign-in. Both the directory and the audience read
 * through here, so the two can never disagree about who a child is.
 */
async function readChildrenWithContacts(admin, educatorId, { ids = [], limit = DIRECTORY_LIMIT } = {}) {
  const query = admin
    .from('children')
    .select('id,name,age_group,status,parent_user_id,created_at')
    .in('status', CHILD_STATUSES);
  const rows = ids.length
    ? await readRows(query.in('id', ids.slice(0, AUDIENCE_LIMIT)))
    : await readRows(query.order('created_at', { ascending: false }).limit(limit));
  if (!rows.length) return [];

  const guardians = await readGuardians(admin, rows.map((row) => row.parent_user_id));
  const accounts = await readChildAccounts(admin, guardians);
  const accountFor = (row) => accounts.get(
    `${guardians.get(row.parent_user_id)?.email || ''}|${String(row.name || '').trim().toLowerCase()}`,
  ) || { email: '', learnerUserId: '' };
  const connections = await readConnectionStates(
    admin,
    educatorId,
    rows.map((row) => accountFor(row).learnerUserId),
  );

  return rows.map((row) => {
    const guardian = guardians.get(row.parent_user_id) || { name: '', email: '' };
    const account = accountFor(row);
    const connectionStatus = (account.learnerUserId && connections.get(account.learnerUserId)) || 'none';
    return {
      childId: row.id,
      learnerUserId: account.learnerUserId || '',
      name: (typeof row.name === 'string' && row.name.trim()) || 'Learner',
      ageGroup: typeof row.age_group === 'string' ? row.age_group : '',
      email: account.email,
      guardianName: guardian.name,
      guardianEmail: guardian.email,
      connectionStatus,
      connected: connectionStatus === 'approved',
    };
  });
}

/** The picker the tutor sees while creating a meeting. */
export async function listChildDirectory(admin, educatorId) {
  const children = await readChildrenWithContacts(admin, educatorId);
  return children.map((child) => ({
    id: child.childId,
    name: child.name,
    ageGroup: child.ageGroup,
    guardianName: child.guardianName,
    connectionStatus: child.connectionStatus,
    connected: child.connected,
    deliveryHint: maskEmail(child.email),
    guardianHint: maskEmail(child.guardianEmail),
    canEmail: isEmail(child.email) || isEmail(child.guardianEmail),
  }));
}

/**
 * Turns the picked child ids into the addresses the meeting link goes to. A
 * child with no address at all is reported back so the tutor is told, rather
 * than silently left out.
 */
export async function resolveLessonAudience(admin, childIds, { educatorId = '' } = {}) {
  const wanted = unique(
    (Array.isArray(childIds) ? childIds : [])
      .map((value) => (typeof value === 'string' ? value.trim() : ''))
      .filter((value) => UUID_PATTERN.test(value)),
  ).slice(0, AUDIENCE_LIMIT);
  if (!wanted.length) return { audience: [], withoutEmail: [], unknown: [], truncated: false };

  const rows = await readChildrenWithContacts(admin, educatorId, { ids: wanted });
  const byId = new Map(rows.map((row) => [row.childId, row]));
  const audience = [];
  const withoutEmail = [];
  for (const id of wanted) {
    const child = byId.get(id);
    if (!child) continue;
    if (!isEmail(child.email) && !isEmail(child.guardianEmail)) {
      withoutEmail.push({ childId: id, name: child.name });
      continue;
    }
    audience.push({
      childId: child.childId,
      learnerUserId: child.learnerUserId,
      name: child.name,
      email: child.email,
      guardianEmail: child.guardianEmail,
      connected: child.connected,
    });
  }
  return {
    audience,
    withoutEmail,
    unknown: wanted.filter((id) => !byId.has(id)),
    truncated: Array.isArray(childIds) && childIds.length > AUDIENCE_LIMIT,
  };
}

/** One private copy per address: a child never sees another family's inbox. */
export function audienceRecipients(audience, learnerName = '') {
  const recipients = [];
  for (const entry of audience) {
    if (isEmail(entry.email)) recipients.push({ email: entry.email, name: entry.name, role: 'child' });
    if (isEmail(entry.guardianEmail)) {
      recipients.push({ email: entry.guardianEmail, name: entry.name, role: 'guardian' });
    }
  }
  if (!recipients.length && isEmail(learnerName)) {
    recipients.push({ email: learnerName, name: 'Guardian', role: 'guardian' });
  }
  const seen = new Set();
  return recipients.filter((recipient) => {
    if (seen.has(recipient.email)) return false;
    seen.add(recipient.email);
    return true;
  });
}
