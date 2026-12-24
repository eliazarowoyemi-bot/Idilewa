/**
 * Who a tutor can invite to a live lesson.
 *
 * Every child profile on Idilewa is listed, because a tutor has to pick the
 * child the lesson is for, and a guardian-created child account is the only
 * proof that the child is real. What leaves the server is a display name, the
 * guardian's name, the connection state and a masked delivery hint — never a
 * full email address, following the rule the family directory already sets.
 * The addresses stay here, on the server, and are used to send the meeting
 * link to the child's own inbox.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DIRECTORY_LIMIT = 300;
const AUDIENCE_LIMIT = 25;
const IN_CHUNK = 100;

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

async function readRows(query) {
  const { data, error } = await query;
  if (error) return [];
  return Array.isArray(data) ? data : [];
}

/**
 * Guardian email per child. A child profile carries the guardian approval it
 * was created with; older rows only carry the claim on the approval itself, so
 * both routes are read.
 */
async function readGuardianEmails(admin, children) {
  const byChild = new Map();
  const approvalIds = [...new Set(children.map((child) => child.parent_consent_request_id).filter(Boolean))];
  const childIds = children.map((child) => child.id);

  const approvalRows = approvalIds.length
    ? (await Promise.all(chunks(approvalIds).map((part) => readRows(
      admin.from('guardian_access_requests').select('id,parent_email,claimed_by').in('id', part),
    )))).flat()
    : [];
  const claimedRows = childIds.length
    ? (await Promise.all(chunks(childIds).map((part) => readRows(
      admin.from('guardian_access_requests').select('id,parent_email,claimed_by').in('claimed_by', part),
    )))).flat()
    : [];

  const approvalById = new Map(approvalRows.map((row) => [row.id, row]));
  const claimByChild = new Map(claimedRows.filter((row) => row.claimed_by).map((row) => [row.claimed_by, row]));

  for (const child of children) {
    const guardian = approvalById.get(child.parent_consent_request_id) || claimByChild.get(child.id);
    const email = typeof guardian?.parent_email === 'string' ? guardian.parent_email.trim().toLowerCase() : '';
    byChild.set(child.id, isEmail(email) ? email : '');
  }
  return byChild;
}

async function readGuardianNames(admin, emails) {
  if (!emails.length) return new Map();
  const rows = (await Promise.all(chunks(emails).map((part) => readRows(
    admin.from('profiles').select('name,email').in('email', part).eq('role', 'parent'),
  )))).flat();
  return new Map(rows.map((row) => [
    String(row.email || '').trim().toLowerCase(),
    typeof row.name === 'string' ? row.name.trim() : '',
  ]));
}

async function readConnectionStates(admin, educatorId, childIds) {
  const states = new Map();
  if (!childIds.length) return states;
  const rows = (await Promise.all(chunks(childIds).map((part) => readRows(
    admin.from('educator_connection_requests')
      .select('child_id,status,created_at')
      .eq('educator_id', educatorId)
      .in('child_id', part),
  )))).flat();
  const rank = { approved: 4, pending: 3, pending_guardian: 3, declined: 2, withdrawn: 2, expired: 1 };
  for (const row of rows) {
    if (!row.child_id) continue;
    const current = states.get(row.child_id);
    if (!current || (rank[row.status] || 0) > (rank[current] || 0)) states.set(row.child_id, row.status);
  }
  return states;
}

/** The picker the tutor sees while creating a meeting. */
export async function listChildDirectory(admin, educatorId) {
  const children = await readRows(
    admin.from('profiles')
      .select('id,name,email,parent_consent_request_id,created_at')
      .eq('role', 'child')
      .order('name', { ascending: true })
      .limit(DIRECTORY_LIMIT),
  );
  if (!children.length) return [];

  const childIds = children.map((child) => child.id);
  const [guardianByChild, connectionByChild] = await Promise.all([
    readGuardianEmails(admin, children),
    readConnectionStates(admin, educatorId, childIds),
  ]);
  const guardianNames = await readGuardianNames(
    admin,
    [...new Set([...guardianByChild.values()].filter(Boolean))],
  );

  return children.map((child) => {
    const email = typeof child.email === 'string' ? child.email.trim().toLowerCase() : '';
    const guardianEmail = guardianByChild.get(child.id) || '';
    const connectionStatus = connectionByChild.get(child.id) || 'none';
    return {
      id: child.id,
      name: (typeof child.name === 'string' && child.name.trim()) || 'Learner',
      guardianName: guardianNames.get(guardianEmail) || '',
      connectionStatus,
      connected: connectionStatus === 'approved',
      deliveryHint: maskEmail(email),
      guardianHint: maskEmail(guardianEmail),
      canEmail: isEmail(email),
    };
  });
}

/**
 * Turns the picked child ids into the addresses the meeting link goes to. A
 * child whose account has no usable address is reported back so the tutor is
 * told, rather than silently left out.
 */
export async function resolveLessonAudience(admin, childIds, { educatorId = '' } = {}) {
  const wanted = [...new Set(
    (Array.isArray(childIds) ? childIds : [])
      .map((value) => (typeof value === 'string' ? value.trim() : ''))
      .filter((value) => UUID_PATTERN.test(value)),
  )].slice(0, AUDIENCE_LIMIT);
  if (!wanted.length) return { audience: [], withoutEmail: [], unknown: [], truncated: false };

  const rows = (await Promise.all(chunks(wanted).map((part) => readRows(
    admin.from('profiles')
      .select('id,name,email,parent_consent_request_id')
      .in('id', part)
      .eq('role', 'child'),
  )))).flat();

  const byId = new Map(rows.map((row) => [row.id, row]));
  const [guardianByChild, connectionByChild] = await Promise.all([
    readGuardianEmails(admin, rows),
    readConnectionStates(admin, educatorId, rows.map((row) => row.id)),
  ]);
  const audience = [];
  const withoutEmail = [];
  for (const id of wanted) {
    const child = byId.get(id);
    if (!child) continue;
    const email = typeof child.email === 'string' ? child.email.trim().toLowerCase() : '';
    const guardianEmail = guardianByChild.get(id) || '';
    if (!isEmail(email) && !isEmail(guardianEmail)) {
      withoutEmail.push({ childId: id, name: (child.name || 'Learner').trim() });
      continue;
    }
    audience.push({
      childId: id,
      name: (typeof child.name === 'string' && child.name.trim()) || 'Learner',
      email: isEmail(email) ? email : '',
      guardianEmail,
      connected: connectionByChild.get(id) === 'approved',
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
