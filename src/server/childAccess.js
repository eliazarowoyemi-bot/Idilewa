import { GuardianConsentError } from './guardianConsent.js';

const CHILD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Learner sign-ins created by a guardian carry the profile they belong to. */
export function childIdForUser(user) {
  const childId = user?.user_metadata?.child_id;
  return typeof childId === 'string' && CHILD_ID_PATTERN.test(childId) ? childId : '';
}

/**
 * A guardian can delete a child profile, which leaves the sign-in in place so it
 * can be restored. Blocking the account is not enough on its own: a session that
 * was already open keeps its token, so every learner request re-checks the
 * profile status here.
 */
export async function assertChildProfileActive(admin, user) {
  const childId = childIdForUser(user);
  if (!childId) return;
  const { data, error } = await admin.from('children')
    .select('status')
    .eq('id', childId)
    .maybeSingle();
  if (error) throw new GuardianConsentError(503, 'Your learner profile could not be checked right now.');
  if (!data) {
    throw new GuardianConsentError(403, 'This learner profile is no longer available. Ask your guardian for help.');
  }
  if (data.status !== 'active') {
    throw new GuardianConsentError(403, 'Your guardian has deleted this profile, so learning is paused. Ask them to restore it and you can sign in again.');
  }
}
