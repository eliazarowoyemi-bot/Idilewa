import { randomInt } from 'node:crypto';

import {
  createAccessCode,
  createApprovalToken,
  escapeEmailHtml,
  GuardianConsentError,
  hashGuardianValue,
  sendGuardianEmail,
} from './guardianConsent.js';

// No 0/O/1/I so a child can read the code off a screen without guessing.
const PERMANENT_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PERMANENT_LENGTH = 8;

export const ONE_TIME_CODE_TTL_MS = 24 * 60 * 60 * 1000;
export const PERMANENT_CODE_TTL_MS = 10 * 365 * 24 * 60 * 60 * 1000;
const APPROVAL_TTL_MS = 24 * 60 * 60 * 1000;

export function createPermanentCode() {
  let code = '';
  for (let index = 0; index < PERMANENT_LENGTH; index += 1) {
    code += PERMANENT_ALPHABET[randomInt(0, PERMANENT_ALPHABET.length)];
  }
  return code;
}

export function createOneTimeCode() {
  return createAccessCode();
}

export function normalizeChildCode(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashChildCode(value) {
  return hashGuardianValue(`child-code:${normalizeChildCode(value)}`);
}

function groupCode(code) {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

function learnerAliasFor(name) {
  const alias = String(name || '').trim().slice(0, 28);
  if (alias.length >= 2) return alias;
  return `${alias || 'Learner'}`.padEnd(2, '.');
}

/**
 * A guardian creating a child profile is the approval the schema expects, so the
 * record is written as already approved and verified. The signup trigger consumes
 * it when the child sign-in is created, which links the profile to the guardian
 * and lets child_guardian_is_approved() pass at sign-in.
 */
export async function createGuardianApproval(admin, {
  childEmail,
  parentEmail,
  learnerAlias,
}) {
  if (!admin?.from) {
    throw new GuardianConsentError(503, 'Child sign-in is not available right now. Please try again.');
  }
  const permanentCode = createPermanentCode();
  const now = Date.now();
  const { data, error } = await admin
    .from('guardian_access_requests')
    .insert({
      child_email: childEmail,
      parent_email: parentEmail,
      learner_alias: learnerAliasFor(learnerAlias),
      approval_token_hash: hashGuardianValue(createApprovalToken()),
      status: 'approved',
      request_expires_at: new Date(now + APPROVAL_TTL_MS).toISOString(),
      approved_at: new Date(now).toISOString(),
      access_code_hash: hashChildCode(permanentCode),
      access_code_expires_at: new Date(now + PERMANENT_CODE_TTL_MS).toISOString(),
      access_code_verified_at: new Date(now).toISOString(),
      code_sent_at: new Date(now).toISOString(),
    })
    .select('id')
    .single();
  if (error || typeof data?.id !== 'string') {
    console.error('[guardian/children] The guardian approval record could not be written.', { code: error?.code });
    throw new GuardianConsentError(503, 'The child sign-in could not be prepared. Please try again.');
  }
  return { id: data.id, permanentCode };
}

export async function deleteGuardianApproval(admin, approvalId) {
  if (!admin?.from || !approvalId) return;
  try {
    await admin.from('guardian_access_requests').delete().eq('id', approvalId);
  } catch {
    console.error('[guardian/children] The guardian approval record could not be removed.');
  }
}

/**
 * The child keeps this email: it names the address they sign in with, the code
 * that never expires, and the code that works once for the next day.
 */
export function createChildSignInEmail({
  childName,
  parentName,
  signInEmail,
  permanentCode,
  oneTimeCode,
  oneTimeExpiresAt,
  origin,
}) {
  const safeChild = escapeEmailHtml(childName);
  const safeParent = escapeEmailHtml(parentName);
  const safeEmail = escapeEmailHtml(signInEmail);
  const permanent = escapeEmailHtml(groupCode(permanentCode));
  const oneTime = escapeEmailHtml(oneTimeCode);
  const expires = new Date(oneTimeExpiresAt).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
  const signInUrl = `${origin}/learner-login`;
  return {
    subject: 'Your Idilewa sign-in codes',
    text: [
      `Hello ${childName},`,
      '',
      `${parentName} set up your Idilewa account.`,
      `Sign-in email: ${signInEmail}`,
      `Permanent family code: ${groupCode(permanentCode)}`,
      `One-time code: ${oneTimeCode} (works once, until ${expires} UTC)`,
      '',
      `Sign in at ${signInUrl} with your email, your password and one of these codes.`,
      'Keep this email safe. The permanent code does not expire.',
      '',
      'If you did not expect this, ask your parent or guardian.',
    ].join('\n'),
    html: `<p>Hello <strong>${safeChild}</strong>,</p>
<p><strong>${safeParent}</strong> set up your Idilewa account.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:16px 0">
  <tr><td style="padding:6px 12px;border:1px solid #dce9df;border-radius:8px 0 0 8px;background:#f5fbf6"><strong>Sign-in email</strong></td><td style="padding:6px 12px;border:1px solid #dce9df;border-left:0">${safeEmail}</td></tr>
  <tr><td style="padding:6px 12px;border:1px solid #dce9df;border-top:0;background:#f5fbf6"><strong>Permanent code</strong></td><td style="padding:6px 12px;border:1px solid #dce9df;border-top:0;border-left:0;font-family:ui-monospace,monospace;letter-spacing:.12em">${permanent}</td></tr>
  <tr><td style="padding:6px 12px;border:1px solid #dce9df;border-top:0;background:#f5fbf6"><strong>One-time code</strong></td><td style="padding:6px 12px;border:1px solid #dce9df;border-top:0;border-left:0;font-family:ui-monospace,monospace;letter-spacing:.12em">${oneTime}</td></tr>
</table>
<p>The permanent code never expires. The one-time code works once, until <strong>${escapeEmailHtml(expires)} UTC</strong>.</p>
<p><a href="${escapeEmailHtml(signInUrl)}">Sign in to Idilewa</a> with your email, your password and one of these codes.</p>
<p>Keep this email safe. If you did not expect it, ask your parent or guardian.</p>`,
  };
}

export async function sendChildSignInEmail({ send = sendGuardianEmail, ...details }) {
  await send({ to: details.signInEmail, ...createChildSignInEmail(details) });
}

async function readOneTimeCode(admin, userId) {
  if (!admin?.auth?.admin?.getUserById || !userId) return null;
  try {
    const { data } = await admin.auth.admin.getUserById(userId);
    const meta = data?.user?.user_metadata || {};
    if (typeof meta.child_one_time_code_hash !== 'string' || !meta.child_one_time_code_hash) return null;
    return {
      hash: meta.child_one_time_code_hash,
      expiresAt: typeof meta.child_one_time_code_expires_at === 'string' ? meta.child_one_time_code_expires_at : '',
    };
  } catch {
    return null;
  }
}

async function retireOneTimeCode(admin, userId) {
  if (!admin?.auth?.admin?.updateUserById || !userId) return;
  try {
    await admin.auth.admin.updateUserById(userId, {
      user_metadata: { child_one_time_code_hash: '', child_one_time_code_expires_at: '' },
    });
  } catch {
    console.error('[guardian/child-code] The one-time code could not be retired.');
  }
}

/**
 * Returns whether the account carries codes at all, and whether this one matches.
 * An account with no codes (created before this flow) is never blocked.
 */
export async function verifyChildAccessCode(admin, { userId, email, code }) {
  const oneTime = await readOneTimeCode(admin, userId);
  let permanent = null;
  if (admin?.from && typeof email === 'string' && email) {
    try {
      const { data } = await admin
        .from('guardian_access_requests')
        .select('id,access_code_hash,access_code_expires_at')
        .eq('child_email', email.toLowerCase())
        .not('access_code_hash', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data?.access_code_hash) permanent = data;
    } catch {
      permanent = null;
    }
  }
  const required = Boolean(oneTime?.hash || permanent?.access_code_hash);
  const normalized = normalizeChildCode(code);
  if (!required) return { required: false, valid: true, kind: '' };
  if (!normalized) return { required: true, valid: false, kind: '' };

  const hash = hashChildCode(normalized);
  if (oneTime?.hash) {
    const expiresAt = Date.parse(oneTime.expiresAt);
    if (Number.isFinite(expiresAt) && expiresAt > Date.now() && oneTime.hash === hash) {
      await retireOneTimeCode(admin, userId);
      return { required: true, valid: true, kind: 'one-time' };
    }
  }
  if (permanent?.access_code_hash) {
    const expiresAt = Date.parse(permanent.access_code_expires_at);
    const live = !Number.isFinite(expiresAt) || expiresAt > Date.now();
    if (live && permanent.access_code_hash === hash) {
      return { required: true, valid: true, kind: 'permanent' };
    }
  }
  return { required: true, valid: false, kind: '' };
}
