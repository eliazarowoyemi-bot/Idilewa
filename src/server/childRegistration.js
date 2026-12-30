import {
  createGuardianAdmin,
  enforceGuardianRateLimit,
  escapeEmailHtml,
  getClientAddress,
  getProductionOrigin,
  GuardianConsentError,
  normalizeEmail,
  readJsonBody,
  sendGuardianEmail,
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
const CHILD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
 * Creates the learner's own sign-in together with the guardian approval record
 * the signup trigger and the sign-in check both read, so a parent-created child
 * is approved and can sign in straight away.
 */
export async function createChildLearnerAccount(admin, {
  email,
  password,
  childName,
  parentUserId,
  parentEmail,
  parentPhone = '',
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
      ...(parentPhone ? { phone: parentPhone } : {}),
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
  };
}

async function removeUnsentChildProfile(admin, childId) {
  const { error } = await admin.from('children').delete().eq('id', childId);
  if (error) console.error('[guardian/children] An unsent child profile could not be removed.');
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
 * Puts a deleted profile back the way it was: the child row becomes active again
 * and the learner sign-in is unblocked.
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
    return { name: childRow.name || 'The child profile', alreadyActive: true };
  }

  const { error: childError } = await admin.from('children')
    .update({ status: 'active', updated_at: new Date().toISOString() })
    .eq('id', childId)
    .eq('parent_user_id', parentUserId);
  if (childError) throw new GuardianConsentError(503, 'The child profile could not be restored. Please try again.');

  await setChildSignInBlocked(admin, childId, false);
  return { name: childRow.name || 'The child profile', alreadyActive: false };
}

/**
 * Removes a child profile for good: the profile row first, then the learner
 * sign-in created for it.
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

  // Profiles created before the consent gate was retired may still carry a record.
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
      .update({ status: 'withdrawn' })
      .eq('id', childId)
      .eq('parent_user_id', parentUserId);
    if (retireError) {
      throw new GuardianConsentError(503, 'The child profile could not be deleted. Please try again.');
    }
  }

  await deleteChildLearnerAccountByChildId(admin, childId);
  return { name: childRow.name || 'The child profile' };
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
        try {
          await sendGuardianEmail({
            to: profile.email,
            subject: 'Idilewa child profile deleted',
            text: `You deleted ${removed.name}’s Idilewa child profile. The profile and the child sign-in have been removed. Contact Idilewa support if you also want stored learning records erased.`,
            html: `<p>You deleted <strong>${escapeEmailHtml(removed.name)}</strong>’s Idilewa child profile. The profile and the child sign-in have been removed.</p><p>Contact <a href="mailto:idilewa2026@gmail.com?subject=Child%20profile%20deletion%20request">Idilewa support</a> if you also want stored learning records erased.</p>`,
          });
        } catch {
          message += ' The confirmation email could not be delivered.';
        }
        return sendGuardianJson(res, 200, { message, deleted: true });
      }

      const { data: childRow, error: lookupError } = await admin.from('children')
        .select('id,name,status')
        .eq('id', body.childId)
        .eq('parent_user_id', profile.id)
        .maybeSingle();
      if (lookupError) throw new GuardianConsentError(503, 'The child profile could not be looked up. Please try again.');
      if (!childRow?.id || childRow.status === 'withdrawn') {
        throw new GuardianConsentError(404, 'That child profile is not on your account.');
      }
      const { error: withdrawError } = await admin.from('children')
        .update({ status: 'withdrawn', updated_at: new Date().toISOString() })
        .eq('id', childRow.id)
        .eq('parent_user_id', profile.id);
      if (withdrawError) throw new GuardianConsentError(503, 'The profile could not be deleted. Please try again.');

      const signInBlocked = await setChildSignInBlocked(admin, childRow.id, true);
      const childName = childRow.name || 'The child profile';
      let message = `${childName}’s profile is deleted and their sign-in is blocked. Restore the profile from this dashboard whenever you want them to sign in again.`;
      if (!signInBlocked) {
        message += ' The learner sign-in could not be blocked, so contact Idilewa support if they can still open their lessons.';
      }
      try {
        await sendGuardianEmail({
          to: profile.email,
          subject: 'Idilewa child profile deleted',
          text: `You deleted ${childName}’s Idilewa child profile. Their sign-in is blocked and they cannot open lessons. You can restore the profile from your family dashboard at any time. Contact Idilewa if you also want its stored profile information erased.`,
          html: `<p>You deleted <strong>${escapeEmailHtml(childName)}</strong>’s Idilewa child profile. Their sign-in is blocked and they cannot open lessons.</p><p>You can <a href="${getProductionOrigin()}/parents.html#/parent-dashboard">restore the profile from your family dashboard</a> at any time.</p><p>Contact <a href="mailto:idilewa2026@gmail.com?subject=Child%20profile%20deletion%20request">Idilewa support</a> if you also want its stored profile information erased.</p>`,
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
      if (restoreProfile.email) {
        try {
          await sendGuardianEmail({
            to: restoreProfile.email,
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
      parentPhone: profile.phone || '',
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
        status: 'active',
      })
      .select('id')
      .single();
    if (createError || typeof createdChild?.id !== 'string') {
      throw new GuardianConsentError(503, 'The child profile could not be saved. Please try again.');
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
      await removeUnsentChildProfile(admin, childId);
      childId = null;
      throw new GuardianConsentError(409, childProfileLimitMessage(entitlement));
    }

    try {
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
      // No sign-in codes means no usable profile, so take it back and let the
      // guardian try again rather than leaving a dead end.
      await removeUnsentChildProfile(admin, childId);
      childId = null;
      await deleteChildLearnerAccount(admin, learnerUserId);
      learnerUserId = '';
      await deleteGuardianApproval(admin, approvalId);
      approvalId = '';
      throw error;
    }

    return sendApiJson(res, 201, {
      message: `${input.childName}’s profile is active. The permanent family code and a one-time sign-in code are on their way to ${input.childEmail}.`,
      childId,
      childEmail: input.childEmail,
      parentEmail: input.parentEmail,
      emails: { childCodes: true },
    });
  } catch (error) {
    if (admin && childId && error instanceof GuardianConsentError && error.statusCode >= 500) {
      await removeUnsentChildProfile(admin, childId);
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
