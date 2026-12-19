import {
  createApprovalToken,
  createGuardianAdmin,
  enforceGuardianRateLimit,
  escapeEmailHtml,
  getClientAddress,
  getProductionOrigin,
  GuardianConsentError,
  hashGuardianValue,
  normalizeEmail,
  readFormBody,
  readJsonBody,
  sendGuardianEmail,
  sendGuardianHtml,
  sendGuardianJson,
} from './guardianConsent.js';
import {
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import {
  childProfileLimitMessage,
  countChildProfiles,
  resolveParentEntitlement,
} from './planEntitlements.js';
import {
  createGuardianApproval,
  createOneTimeCode,
  deleteGuardianApproval,
  hashChildCode,
  ONE_TIME_CODE_TTL_MS,
  sendChildSignInEmail,
} from './childAccessCodes.js';
import { createFamilyVerificationEmail, createFamilyWelcomeEmail } from './welcomeEmail.js';

const AGE_GROUPS = new Set(['under_6', '6_8', '9_12', '13_17']);
const GENDERS = new Set(['boy', 'girl', 'not_specified']);
const AVATARS = new Set(['a1', 'a2', 'a3', 'a4']);
const LANGUAGES = new Set(['yoruba', 'igbo', 'hausa', 'pidgin', 'kiswahili', 'other']);
// 'songs' is kept only so older profiles still validate; the form no longer offers it.
const INTERESTS = new Set(['stories', 'games', 'arts_crafts', 'proverbs', 'oriki', 'voices', 'coding', 'songs']);
const ALL_INTERESTS = ['stories', 'games', 'arts_crafts', 'proverbs', 'oriki', 'voices', 'coding'];
const RELATIONSHIPS = new Set(['parent', 'legal_guardian', 'authorized_caregiver']);
// A paid plan has no profile cap, so this hourly ceiling is the only guard
// against scripted creation. It is set far above any real family.
export const CHILD_PROFILE_HOURLY_LIMIT = 20;
export const CHILD_PROFILE_HOURLY_IP_LIMIT = CHILD_PROFILE_HOURLY_LIMIT * 2;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,50}$/;
const CHILD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRIVACY_POLICY_VERSION = '2026-11-19';
const TERMS_VERSION = '2026-11-19';

/**
 * Child creation keeps its own buckets. It used to share the 'request' bucket
 * with the tutor-connection consent flow, so using that flow three times locked
 * the parent out of adding a child for the rest of the hour.
 */
export async function enforceChildCreationRateLimit(admin, { parentEmail, clientAddress }) {
  await enforceGuardianRateLimit(admin, parentEmail, 'child-profile', CHILD_PROFILE_HOURLY_LIMIT, 3_600);
  if (clientAddress) {
    await enforceGuardianRateLimit(admin, clientAddress, 'child-profile_ip', CHILD_PROFILE_HOURLY_IP_LIMIT, 3_600);
  }
}

function boundedText(value, maxLength, label) {
  if (typeof value !== 'string') throw new GuardianConsentError(400, `Enter a valid ${label}.`);
  const text = value.trim();
  if (!text || text.length > maxLength || /[\u0000-\u001f\u007f]/u.test(text)) {
    throw new GuardianConsentError(400, `Enter a valid ${label}.`);
  }
  return text;
}

function normalizeSelection(value, allowed, label, { required = false, max = allowed.size } = {}) {
  if (!Array.isArray(value) || value.length > max
    || value.some((entry) => typeof entry !== 'string' || !allowed.has(entry))) {
    throw new GuardianConsentError(400, `Choose valid ${label}.`);
  }
  const selection = [...new Set(value)];
  if (required && !selection.length) throw new GuardianConsentError(400, `Choose at least one ${label}.`);
  return selection;
}

const CHILD_PASSWORD_MIN = 10;
const CHILD_PASSWORD_MAX = 72;

/** The child signs in with their own email, so it has to be a real, distinct address. */
export function validateChildEmail(value, parentEmail) {
  let email;
  try {
    email = normalizeEmail(value);
  } catch {
    throw new GuardianConsentError(400, 'Enter a valid email address for your child.');
  }
  if (email.length > 120) {
    throw new GuardianConsentError(400, 'Use an email address shorter than 120 characters for your child.');
  }
  if (email === normalizeEmail(parentEmail)) {
    throw new GuardianConsentError(400, 'Use a different email address for your child than the one you sign in with.');
  }
  return email;
}

export function validateChildPassword(value) {
  if (typeof value !== 'string' || !value.length) {
    throw new GuardianConsentError(400, 'Choose a password your child will use to sign in.');
  }
  if (value !== value.trim()) {
    throw new GuardianConsentError(400, 'The child password cannot start or end with a space.');
  }
  if (value.length < CHILD_PASSWORD_MIN) {
    throw new GuardianConsentError(400, `Use at least ${CHILD_PASSWORD_MIN} characters for the child password.`);
  }
  if (value.length > CHILD_PASSWORD_MAX) {
    throw new GuardianConsentError(400, `Keep the child password to ${CHILD_PASSWORD_MAX} characters or fewer.`);
  }
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    throw new GuardianConsentError(400, 'The child password needs at least one letter and one number.');
  }
  return value;
}

/**
 * Creates the learner's own sign-in. The profile still waits for the consent
 * link, but the credentials exist so the child can sign in once it activates.
 * The guardian approval record is what the signup trigger and the sign-in check
 * both read, so a parent-created child is approved without a separate request.
 */
export async function createChildLearnerAccount(admin, {
  email,
  password,
  childName,
  parentUserId,
  parentEmail,
}) {
  if (!admin?.auth?.admin?.createUser) {
    throw new GuardianConsentError(503, 'Child sign-in is not available right now. Please try again.');
  }
  const approval = await createGuardianApproval(admin, {
    childEmail: email,
    parentEmail,
    learnerAlias: childName,
  });
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      role: 'child',
      name: childName,
      display_name: childName,
      parent_user_id: parentUserId,
      managed_by: 'guardian',
      guardian_access_request_id: approval.id,
    },
  });
  if (error) {
    const message = String(error.message || '');
    if (error.status === 422 || /already|exist|registered|duplicate/i.test(message)) {
      const existing = await findAuthUserByEmail(admin, email);
      if (existing && await isOrphanedChildSignIn(admin, existing)) {
        const adopted = await adoptChildSignIn(admin, {
          user: existing,
          email,
          password,
          childName,
          parentUserId,
          approvalId: approval.id,
        });
        if (adopted) return { user: adopted, permanentCode: approval.permanentCode, approvalId: approval.id, adopted: true };
      }
    }
    await deleteGuardianApproval(admin, approval.id);
    if (error.status === 422 || /already|exist|registered|duplicate/i.test(message)) {
      throw new GuardianConsentError(409, 'That email already has an Idilewa sign-in. If it belongs to a child profile you deleted, restore that profile from your family dashboard instead of adding a new one — otherwise use a different email address.');
    }
    console.error('[guardian/children] The learner sign-in could not be created.', { status: error.status, message: message.slice(0, 200) });
    throw new GuardianConsentError(502, 'The child sign-in could not be created. Please try again.');
  }
  return { user: data?.user || null, permanentCode: approval.permanentCode, approvalId: approval.id };
}

async function deleteChildLearnerAccount(admin, userId) {
  if (!admin || !userId) return;
  try {
    await admin.auth.admin.deleteUser(userId);
  } catch {
    console.error('[guardian/children] The learner sign-in could not be removed after a failed request.');
  }
}

export function validateChildRegistration(body, authenticatedEmail) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new GuardianConsentError(400, 'A child profile request is required.');
  }
  const parentEmail = normalizeEmail(body.parentEmail);
  if (parentEmail !== normalizeEmail(authenticatedEmail)) {
    throw new GuardianConsentError(403, 'The guardian email must match your signed-in parent account.');
  }
  const gender = body.gender === null || body.gender === '' ? null : body.gender;
  if (gender !== null && !GENDERS.has(gender)) throw new GuardianConsentError(400, 'Choose a valid gender option.');
  const avatar = typeof body.avatar === 'string' ? body.avatar : '';
  if (!AVATARS.has(avatar)) throw new GuardianConsentError(400, 'Choose a valid avatar.');
  const ageGroup = typeof body.ageGroup === 'string' ? body.ageGroup : '';
  if (!AGE_GROUPS.has(ageGroup)) throw new GuardianConsentError(400, 'Choose a valid age group.');
  const relationship = typeof body.relationship === 'string' ? body.relationship : '';
  if (!RELATIONSHIPS.has(relationship)) throw new GuardianConsentError(400, 'Choose your relationship to the child.');
  if (body.consent !== true) throw new GuardianConsentError(400, 'Parent or guardian consent is required.');
  if (typeof body.marketingOptIn !== 'boolean') {
    throw new GuardianConsentError(400, 'The optional email preference is not valid.');
  }

  return {
    childName: boundedText(body.childName, 80, 'child name'),
    childEmail: validateChildEmail(body.childEmail, parentEmail),
    childPassword: validateChildPassword(body.childPassword),
    ageGroup,
    gender,
    avatar,
    languages: normalizeSelection(body.languages, LANGUAGES, 'preferred language', { required: true }),
    interests: normalizeSelection(
      Array.isArray(body.interests) && body.interests.includes('all') ? ALL_INTERESTS : body.interests,
      INTERESTS,
      'learning interest',
    ),
    parentName: boundedText(body.parentName, 100, 'parent or guardian name'),
    parentEmail,
    relationship,
    marketingOptIn: body.marketingOptIn,
  };
}

async function deletePendingChild(admin, childId) {
  // The consent row points at the child, so it goes first.
  const { error: consentError } = await admin.from('parent_consents')
    .delete()
    .eq('child_id', childId)
    .eq('status', 'pending');
  if (consentError) console.error('[guardian/children] An unsent consent record could not be removed.');
  const { error } = await admin.from('children')
    .delete()
    .eq('id', childId)
    .eq('status', 'pending_consent');
  if (error) console.error('[guardian/children] An unsent child profile could not be removed.');
}

async function sendWithRetry(send, attempts = 2) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await send();
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/**
 * Creating a child profile always sends two emails to the guardian address used
 * in the form: a welcome, then the verification link that activates the profile.
 * Both are retried once, and a failure is thrown so the caller can undo the
 * profile instead of leaving a guardian with a child that can never be verified.
 */
export async function sendFamilyOnboardingEmails({
  parentEmail,
  parentName,
  childName,
  origin,
  consentUrl,
  send = sendGuardianEmail,
}) {
  const welcome = createFamilyWelcomeEmail({
    parentName,
    childName,
    dashboardUrl: `${origin}/parents.html#/parent-dashboard`,
  });
  await sendWithRetry(() => send({ to: parentEmail, ...welcome }));

  const verification = createFamilyVerificationEmail({ parentName, childName, verifyUrl: consentUrl });
  await sendWithRetry(() => send({ to: parentEmail, ...verification }));

  return { welcome: true, verification: true };
}

async function findAuthUserByEmail(admin, email) {
  if (!admin?.auth?.admin?.listUsers || !email) return null;
  const target = String(email).trim().toLowerCase();
  try {
    for (let page = 1; page <= 20; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) return null;
      const users = data?.users || [];
      const match = users.find((user) => String(user?.email || '').trim().toLowerCase() === target);
      if (match) return match;
      if (users.length < 200) return null;
    }
  } catch {
    console.error('[guardian/children] The sign-in for that email could not be looked up.');
  }
  return null;
}

/**
 * A guardian-managed sign-in whose child profile is gone. That is the state a
 * failed purge leaves behind: the email is taken in auth, but there is no
 * profile left to restore, so "restore it from your dashboard" is a dead end
 * and the family can never add that child again.
 */
async function isOrphanedChildSignIn(admin, user) {
  if (!user?.id) return false;
  if (user.user_metadata?.managed_by !== 'guardian') return false;
  const childId = user.user_metadata?.child_id;
  if (!childId) return true;
  try {
    const { data, error } = await admin.from('children').select('id,status').eq('id', childId).maybeSingle();
    if (error) return false;
    if (!data?.id) return true;
    return data.status === 'deleted';
  } catch {
    return false;
  }
}

/** Reuse that sign-in for the new profile instead of refusing the parent. */
async function adoptChildSignIn(admin, { user, email, password, childName, parentUserId, approvalId }) {
  try {
    const { data, error } = await admin.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
      user_metadata: {
        role: 'child',
        name: childName,
        display_name: childName,
        parent_user_id: parentUserId,
        managed_by: 'guardian',
        guardian_access_request_id: approvalId,
      },
    });
    if (error || !data?.user?.id) return null;
    // The old codes belonged to the profile that no longer exists.
    await admin.from('guardian_access_requests').delete().ilike('child_email', email);
    return data.user;
  } catch {
    console.error('[guardian/children] The existing child sign-in could not be reused.');
    return null;
  }
}

async function findChildLearnerUser(admin, childId) {
  if (!admin?.auth?.admin?.listUsers || !childId) return null;
  try {
    for (let page = 1; page <= 10; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) return null;
      const users = data?.users || [];
      const match = users.find((user) => user?.user_metadata?.child_id === childId);
      if (match) return match;
      if (users.length < 200) return null;
    }
  } catch {
    console.error('[guardian/children] The learner sign-in could not be looked up.');
  }
  return null;
}

async function deleteChildLearnerAccountByChildId(admin, childId) {
  const learner = await findChildLearnerUser(admin, childId);
  if (!learner?.id) return;
  try {
    await admin.auth.admin.deleteUser(learner.id);
  } catch {
    console.error('[guardian/children] The learner sign-in could not be removed with the profile.');
  }
  // The codes only ever belonged to that sign-in, so they go with it.
  if (typeof learner.email === 'string' && learner.email) {
    try {
      await admin.from('guardian_access_requests').delete().eq('child_email', learner.email.toLowerCase());
    } catch {
      console.error('[guardian/children] The guardian approval record could not be removed with the profile.');
    }
  }
}

/**
 * A deleted profile keeps its sign-in so a guardian can restore it, so the
 * account is banned instead of removed: the password stops working until the
 * profile is restored, and the learner API re-checks the status on every call.
 */
async function setChildSignInBlocked(admin, childId, blocked) {
  const learner = await findChildLearnerUser(admin, childId);
  if (!learner?.id) return false;
  try {
    await admin.auth.admin.updateUserById(learner.id, {
      ban_duration: blocked ? '876000h' : 'none',
    });
    return true;
  } catch {
    console.error(`[guardian/children] The learner sign-in could not be ${blocked ? 'blocked' : 'restored'}.`);
    return false;
  }
}

/**
 * Puts a deleted profile back the way it was: the child row and its consent
 * record become active again and the learner sign-in is unblocked.
 */
export async function restoreChildProfile(admin, { childId, parentUserId }) {
  const { data: childRow } = await admin.from('children')
    .select('id,name,status')
    .eq('id', childId)
    .eq('parent_user_id', parentUserId)
    .maybeSingle();
  if (!childRow?.id) {
    throw new GuardianConsentError(404, 'That child profile is not on your account.');
  }
  if (childRow.status === 'active') {
    await setChildSignInBlocked(admin, childId, false);
    return { name: childRow.name || 'The child profile', alreadyActive: true, parentEmail: '' };
  }
  if (childRow.status !== 'withdrawn') {
    throw new GuardianConsentError(409, 'Confirm the consent email before this profile can be restored.');
  }

  const { data: consentRow } = await admin.from('parent_consents')
    .select('id,parent_email')
    .eq('child_id', childId)
    .eq('parent_user_id', parentUserId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!consentRow?.id) {
    throw new GuardianConsentError(409, 'That profile has no consent record to restore. Create a new child profile instead.');
  }

  const now = new Date().toISOString();
  const { error: consentError } = await admin.from('parent_consents')
    .update({ status: 'verified', verified_at: now, withdrawn_at: null })
    .eq('id', consentRow.id);
  if (consentError) throw new GuardianConsentError(503, 'The child profile could not be restored. Please try again.');

  const { error: childError } = await admin.from('children')
    .update({ status: 'active', updated_at: now })
    .eq('id', childId)
    .eq('parent_user_id', parentUserId);
  if (childError) throw new GuardianConsentError(503, 'The child profile could not be restored. Please try again.');

  await setChildSignInBlocked(admin, childId, false);
  return { name: childRow.name || 'The child profile', parentEmail: consentRow.parent_email || '' };
}

/**
 * Removes a child profile for good: consent record first, then the profile row,
 * then the learner sign-in created for it. An active profile is withdrawn first
 * so the guardian gets the usual confirmation email.
 */
export async function deleteChildProfileRecord(admin, { childId, parentUserId }) {
  const { data: childRow } = await admin
    .from('children')
    .select('id,name,status,parent_user_id')
    .eq('id', childId)
    .eq('parent_user_id', parentUserId)
    .maybeSingle();
  if (!childRow?.id) {
    throw new GuardianConsentError(404, 'That child profile is not on your account.');
  }

  let parentEmail = '';
  if (childRow.status === 'active') {
    const { data } = await admin.rpc('withdraw_child_parental_consent', {
      p_child_id: childId,
      p_parent_user_id: parentUserId,
    });
    const withdrawn = Array.isArray(data) ? data[0] : data;
    parentEmail = withdrawn?.parent_email || '';
  }

  await admin.from('parent_consents').delete().eq('child_id', childId);
  const { error: deleteError } = await admin
    .from('children')
    .delete()
    .eq('id', childId)
    .eq('parent_user_id', parentUserId);
  if (deleteError) {
    // A related learning record can block the row delete. Retiring the profile
    // still removes it from the dashboard, so the guardian is never stuck.
    const { error: retireError } = await admin
      .from('children')
      .update({ status: 'deleted' })
      .eq('id', childId)
      .eq('parent_user_id', parentUserId);
    if (retireError) {
      throw new GuardianConsentError(503, 'The child profile could not be deleted. Please try again.');
    }
  }

  await deleteChildLearnerAccountByChildId(admin, childId);
  return { name: childRow.name || 'The child profile', parentEmail };
}

export async function registerChildHandler(req, res) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'POST, DELETE');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  if (req.method === 'DELETE') {
    try {
      const body = readJsonBody(req);
      if (typeof body.childId !== 'string' || !CHILD_ID_PATTERN.test(body.childId)) {
        throw new GuardianConsentError(400, 'Choose a valid child profile.');
      }
      const purge = body.delete === true;
      const { admin, profile } = await requireAuthenticatedProfile(req, ['parent']);

      if (purge) {
        const removed = await deleteChildProfileRecord(admin, {
          childId: body.childId,
          parentUserId: profile.id,
        });
        let message = `${removed.name}’s profile and sign-in have been deleted.`;
        if (removed.parentEmail) {
          try {
            await sendGuardianEmail({
              to: removed.parentEmail,
              subject: 'Idilewa child profile deleted',
              text: `You deleted ${removed.name}’s Idilewa child profile. The profile and the child sign-in have been removed. Contact Idilewa support if you also want stored learning records erased.`,
              html: `<p>You deleted <strong>${escapeEmailHtml(removed.name)}</strong>’s Idilewa child profile. The profile and the child sign-in have been removed.</p><p>Contact <a href="mailto:idilewa2026@gmail.com?subject=Child%20profile%20deletion%20request">Idilewa support</a> if you also want stored learning records erased.</p>`,
            });
          } catch {
            message += ' The confirmation email could not be delivered.';
          }
        }
        return sendGuardianJson(res, 200, { message, deleted: true });
      }

      const { data, error } = await admin.rpc('withdraw_child_parental_consent', {
        p_child_id: body.childId,
        p_parent_user_id: profile.id,
      });
      if (error) throw new GuardianConsentError(503, 'Consent could not be withdrawn. Please try again.');
      const withdrawn = Array.isArray(data) ? data[0] : data;
      if (!withdrawn?.child_id || !withdrawn.parent_email) {
        throw new GuardianConsentError(404, 'That active child profile was not found.');
      }
      const signInBlocked = await setChildSignInBlocked(admin, body.childId, true);
      let message = `${withdrawn.child_name}’s profile is deleted and their sign-in is blocked. Restore the profile from this dashboard whenever you want them to sign in again.`;
      if (!signInBlocked) {
        message += ' The learner sign-in could not be blocked, so contact Idilewa support if they can still open their lessons.';
      }
      try {
        await sendGuardianEmail({
          to: withdrawn.parent_email,
          subject: 'Idilewa child profile deleted',
          text: `You deleted ${withdrawn.child_name}’s Idilewa child profile. Their sign-in is blocked and they cannot open lessons. You can restore the profile from your family dashboard at any time. Contact Idilewa if you also want its stored profile information erased.`,
          html: `<p>You deleted ${escapeEmailHtml(withdrawn.child_name)}’s Idilewa child profile. Their sign-in is blocked and they cannot open lessons.</p><p>You can <a href="${getProductionOrigin()}/parents.html#/parent-dashboard">restore the profile from your family dashboard</a> at any time.</p><p>Contact <a href="mailto:idilewa2026@gmail.com?subject=Child%20profile%20deletion%20request">Idilewa support</a> if you also want its stored profile information erased.</p>`,
        });
      } catch {
        message += ' The profile is deleted, but the confirmation email could not be delivered.';
        console.error('[guardian/children] Profile deleted, but the confirmation email failed.');
      }
      return sendGuardianJson(res, 200, { message, deleted: true, status: 'withdrawn' });
    } catch (error) {
      return sendApiFailure(res, error, 'guardian/children');
    }
  }

  let admin;
  let childId;
  let learnerUserId = '';
  let approvalId = '';
  try {
    const body = readJsonBody(req);
    if (typeof body.website === 'string' && body.website.trim()) {
      throw new GuardianConsentError(400, 'The request could not be completed.');
    }
    if (body.action === 'restore') {
      if (typeof body.childId !== 'string' || !CHILD_ID_PATTERN.test(body.childId)) {
        throw new GuardianConsentError(400, 'Choose a valid child profile.');
      }
      const { admin: restoreAdmin, profile: restoreProfile } = await requireAuthenticatedProfile(req, ['parent']);
      admin = restoreAdmin;
      const restored = await restoreChildProfile(admin, {
        childId: body.childId,
        parentUserId: restoreProfile.id,
      });
      if (restored.alreadyActive) {
        return sendGuardianJson(res, 200, {
          message: `${restored.name}’s profile is already active.`,
          restored: true,
          status: 'active',
        });
      }
      let message = `${restored.name}’s profile is restored and their sign-in works again.`;
      if (restored.parentEmail) {
        try {
          await sendGuardianEmail({
            to: restored.parentEmail,
            subject: 'Your Idilewa child profile is active again',
            text: `${restored.name}’s Idilewa child profile is restored. They can sign in again with the credentials you saved.`,
            html: `<p><strong>${escapeEmailHtml(restored.name)}</strong>’s Idilewa child profile is restored. They can sign in again with the credentials you saved.</p><p><a href="${getProductionOrigin()}/parents.html#/parent-dashboard">Open your family dashboard</a></p>`,
          });
        } catch {
          message += ' The confirmation email could not be delivered.';
          console.error('[guardian/children] Profile restored, but the confirmation email failed.');
        }
      }
      return sendGuardianJson(res, 200, { message, restored: true, status: 'active' });
    }
    const { admin: authenticatedAdmin, profile } = await requireAuthenticatedProfile(req, ['parent']);
    admin = authenticatedAdmin;
    const input = validateChildRegistration(body, profile.email);
    const origin = getProductionOrigin();
    await enforceChildCreationRateLimit(admin, {
      parentEmail: input.parentEmail,
      clientAddress: getClientAddress(req),
    });

    const token = createApprovalToken();
    const tokenHash = hashGuardianValue(token);
    const tokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1_000).toISOString();
    const entitlement = await resolveParentEntitlement(admin, profile.id);
    const alreadyOwned = await countChildProfiles(admin, profile.id, input.parentEmail);
    if (alreadyOwned >= entitlement.profileLimit) {
      throw new GuardianConsentError(409, childProfileLimitMessage(entitlement));
    }

    const learnerAccount = await createChildLearnerAccount(admin, {
      email: input.childEmail,
      password: input.childPassword,
      childName: input.childName,
      parentUserId: profile.id,
      parentEmail: input.parentEmail,
    });
    learnerUserId = learnerAccount?.user?.id || '';
    approvalId = learnerAccount?.approvalId || '';
    const permanentCode = learnerAccount?.permanentCode || '';
    const oneTimeCode = createOneTimeCode();
    const oneTimeExpiresAt = new Date(Date.now() + ONE_TIME_CODE_TTL_MS).toISOString();

    const { data: createdChild, error: createError } = await admin
      .from('children')
      .insert({
        parent_user_id: profile.id,
        name: input.childName,
        age_group: input.ageGroup,
        gender: input.gender,
        avatar: input.avatar,
        preferred_languages: input.languages,
        learning_interests: input.interests,
        status: 'pending_consent',
      })
      .select('id')
      .single();
    if (createError || typeof createdChild?.id !== 'string') {
      throw new GuardianConsentError(503, 'The child profile and consent record could not be saved.');
    }
    childId = createdChild.id;

    if (learnerUserId) {
      try {
        await admin.auth.admin.updateUserById(learnerUserId, {
          user_metadata: {
            role: 'child',
            child_id: childId,
            parent_user_id: profile.id,
            display_name: input.childName,
            managed_by: 'guardian',
            child_one_time_code_hash: hashChildCode(oneTimeCode),
            child_one_time_code_expires_at: oneTimeExpiresAt,
          },
        });
      } catch {
        console.error('[guardian/children] The learner sign-in could not be linked to the child profile.');
      }
    }

    // Two taps can pass the count check together; re-read after the insert so the
    // last one gives its profile back instead of quietly exceeding the plan.
    const ownedAfterInsert = await countChildProfiles(admin, profile.id, input.parentEmail);
    if (ownedAfterInsert > entitlement.profileLimit) {
      await deletePendingChild(admin, childId);
      childId = null;
      throw new GuardianConsentError(409, childProfileLimitMessage(entitlement));
    }

    const { error: consentError } = await admin.from('parent_consents').insert({
      child_id: childId,
      parent_user_id: profile.id,
      parent_name: input.parentName,
      parent_email: input.parentEmail,
      relationship: input.relationship,
      status: 'pending',
      privacy_policy_version: PRIVACY_POLICY_VERSION,
      terms_version: TERMS_VERSION,
      verification_token_hash: tokenHash,
      token_expires_at: tokenExpiresAt,
      marketing_opt_in: input.marketingOptIn,
      marketing_opt_in_at: input.marketingOptIn ? new Date().toISOString() : null,
    });
    if (consentError) {
      await deletePendingChild(admin, childId);
      childId = null;
      throw new GuardianConsentError(503, 'The child profile and consent record could not be saved.');
    }

    const consentUrl = `${origin}/api/guardian/consent?token=${encodeURIComponent(token)}`;
    try {
      await sendFamilyOnboardingEmails({
        parentEmail: input.parentEmail,
        parentName: input.parentName,
        childName: input.childName,
        origin,
        consentUrl,
      });
      await sendChildSignInEmail({
        childName: input.childName,
        parentName: input.parentName,
        signInEmail: input.childEmail,
        permanentCode,
        oneTimeCode,
        oneTimeExpiresAt,
        origin,
      });
    } catch (error) {
      // No welcome and no verification means no usable profile, so take it back
      // and let the guardian try again rather than leaving a silent dead end.
      await deletePendingChild(admin, childId);
      childId = null;
      await deleteChildLearnerAccount(admin, learnerUserId);
      learnerUserId = '';
      await deleteGuardianApproval(admin, approvalId);
      approvalId = '';
      throw error;
    }

    return sendApiJson(res, 202, {
      message: `A welcome email and a verification link are on their way to ${input.parentEmail}, and ${input.childEmail} has the sign-in codes. ${input.childName}’s profile activates once you open the verification link.`,
      childId,
      childEmail: input.childEmail,
      parentEmail: input.parentEmail,
      emails: { welcome: true, verification: true, childCodes: true },
    });
  } catch (error) {
    if (admin && childId && error instanceof GuardianConsentError && error.statusCode >= 500) {
      await deletePendingChild(admin, childId);
    }
    if (admin && learnerUserId && error instanceof GuardianConsentError && error.statusCode >= 500) {
      await deleteChildLearnerAccount(admin, learnerUserId);
    }
    if (admin && approvalId && error instanceof GuardianConsentError && error.statusCode >= 500) {
      await deleteGuardianApproval(admin, approvalId);
    }
    return sendApiFailure(res, error, 'guardian/children');
  }
}

function readConsentToken(req, body = {}) {
  const value = body.token || req.query?.token || new URL(req.url || '/', 'https://idilewa.local').searchParams.get('token') || '';
  if (typeof value !== 'string' || !TOKEN_PATTERN.test(value)) {
    throw new GuardianConsentError(400, 'This consent link is not valid.');
  }
  return value;
}

function renderConsentResult(message, isError = false) {
  const title = isError ? 'Consent not confirmed' : 'Profile activated';
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Idilewa</title><style>:root{font-family:'Nunito',sans-serif;color:#10251b;background:#f5fbf6}*{box-sizing:border-box}body{margin:0;padding:24px;line-height:1.55}.card{max-width:620px;margin:8vh auto;padding:clamp(24px,5vw,42px);border:1px solid #dce9df;border-radius:20px;background:#fff;box-shadow:0 10px 28px #174c2b12}h1{line-height:1.15;color:#075b32}a{color:#075b32;font-weight:700}</style><main class="card"><p>Ìdíléwa · Family approval</p><h1>${title}</h1><p>${escapeEmailHtml(message)}</p><a href="/parents.html#/parent-dashboard">Open your family dashboard</a></main></html>`;
}

async function consentWasVerified(admin, tokenHash) {
  const { data } = await admin.from('parent_consents')
    .select('status')
    .eq('verification_token_hash', tokenHash)
    .maybeSingle();
  return data?.status === 'verified';
}

export async function confirmParentConsent(admin, token) {
  const tokenHash = hashGuardianValue(token);
  const { data, error } = await admin.rpc('confirm_child_parental_consent', {
    p_token_hash: tokenHash,
  });
  if (error) throw new GuardianConsentError(503, 'Consent could not be recorded. Please try again.');
  const confirmed = Array.isArray(data) ? data[0] : data;
  if (!confirmed?.child_id || !confirmed.parent_email) {
    if (await consentWasVerified(admin, tokenHash)) return { alreadyVerified: true };
    throw new GuardianConsentError(410, 'This consent link has expired or has already been used.');
  }
  return { confirmed };
}

async function activationMessage(confirmed) {
  let message = 'Consent is recorded and the child profile is active in your family account.';
  try {
    const safeName = escapeEmailHtml(confirmed.child_name);
    await sendGuardianEmail({
      to: confirmed.parent_email,
      subject: 'Your Idilewa child profile is active',
      text: `Your consent is confirmed and ${confirmed.child_name}’s child profile is active in your Idilewa family account.`,
      html: `<p>Your consent is confirmed and <strong>${safeName}</strong>’s child profile is active in your Idilewa family account.</p><p><a href="${getProductionOrigin()}/parents.html#/parent-dashboard">Open your family dashboard</a></p>`,
    });
  } catch {
    message += ' The profile is active, but the confirmation email could not be delivered.';
    console.error('[guardian/consent] Profile is active, but the confirmation email failed.');
  }
  return message;
}

export async function consentConfirmationHandler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return sendGuardianHtml(res, 405, renderConsentResult('Method not allowed.', true));
  }

  try {
    const admin = createGuardianAdmin();
    const body = req.method === 'POST' ? readFormBody(req) : {};
    const token = readConsentToken(req, body);
    const clientAddress = getClientAddress(req);
    if (clientAddress) await enforceGuardianRateLimit(admin, clientAddress, 'approve_ip', 5, 900);

    const { confirmed, alreadyVerified } = await confirmParentConsent(admin, token);
    if (alreadyVerified) {
      return sendGuardianHtml(res, 200, renderConsentResult(
        'Consent was already confirmed. The child profile is active in your family account.',
      ));
    }

    return sendGuardianHtml(res, 200, renderConsentResult(await activationMessage(confirmed)));
  } catch (error) {
    const statusCode = error instanceof GuardianConsentError ? error.statusCode : 500;
    if (!(error instanceof GuardianConsentError)) console.error('[guardian/consent] Consent confirmation failed.', error);
    return sendGuardianHtml(
      res,
      statusCode,
      renderConsentResult(error instanceof GuardianConsentError
        ? error.message
        : 'The consent request could not be completed. Please try again later.', true),
    );
  }
}
