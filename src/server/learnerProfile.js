/**
 * Learner category, learning profile and permission rules for the Ìdíléwa
 * learner workflow (stages 2, 3, 6, 9, 10 and 15).
 *
 * Category is never taken from the browser: it is derived from the account
 * role in `profiles`, which only the service role can write. That is what
 * keeps a child session from ever presenting itself as an adult one.
 */

export const CATEGORY_BY_ROLE = { child: 'child', adult: 'adult' };

export const LEVELS = ['beginner', 'intermediate', 'advanced'];

export const TIME_SLOTS = ['weekday_morning', 'weekday_afternoon', 'weekday_evening', 'weekend_morning', 'weekend_afternoon'];

const MAX = { subject: 60, language: 40, goal: 140 };

export function categoryForRole(role) {
  return CATEGORY_BY_ROLE[role] || null;
}

/**
 * Permissions that follow from the category. A child needs a guardian before
 * anything leaves the family: tutor contact, bookings and classroom entry.
 */
export function permissionsFor(category) {
  const child = category === 'child';
  return {
    category,
    requiresGuardianApproval: child,
    canContactTutorsDirectly: !child,
    canBookIndependently: !child,
    canJoinWithoutApproval: !child,
    guardianManagedMessaging: child,
  };
}

const clean = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * Validate and normalise the stage 3 learning profile.
 * Returns every problem at once so the form can show them together.
 */
export function normalizeLearnerProfile(input = {}) {
  const errors = {};
  const subject = clean(input.subject).slice(0, MAX.subject);
  const language = clean(input.language).slice(0, MAX.language);
  const level = clean(input.level).toLowerCase();
  const goal = clean(input.goal).slice(0, MAX.goal);

  if (subject.length < 2) errors.subject = 'Tell us which subject you want to focus on.';
  if (language.length < 2) errors.language = 'Choose the language you want to learn.';
  if (!LEVELS.includes(level)) errors.level = 'Choose your starting level.';

  const objectives = Array.isArray(input.objectives)
    ? [...new Set(input.objectives.map(clean).filter(Boolean))].slice(0, 6)
    : [];
  const preferredTimes = Array.isArray(input.preferredTimes)
    ? [...new Set(input.preferredTimes.map(clean).filter((slot) => TIME_SLOTS.includes(slot)))]
    : [];
  if (!preferredTimes.length) errors.preferredTimes = 'Pick at least one time that suits you.';

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: { subject, language, level, goal, objectives, preferredTimes, complete: true },
  };
}

/** A stored profile is only "complete" when every required field survived validation. */
export function isProfileComplete(profile) {
  if (!profile || typeof profile !== 'object') return false;
  return Boolean(
    clean(profile.subject)
    && clean(profile.language)
    && LEVELS.includes(clean(profile.level).toLowerCase())
    && Array.isArray(profile.preferredTimes)
    && profile.preferredTimes.length > 0,
  );
}

export function describeProfile(profile) {
  return {
    subject: clean(profile?.subject),
    language: clean(profile?.language),
    level: LEVELS.includes(clean(profile?.level).toLowerCase()) ? clean(profile.level).toLowerCase() : '',
    goal: clean(profile?.goal),
    objectives: Array.isArray(profile?.objectives) ? profile.objectives.filter(Boolean).slice(0, 6) : [],
    preferredTimes: Array.isArray(profile?.preferredTimes)
      ? profile.preferredTimes.filter((slot) => TIME_SLOTS.includes(slot))
      : [],
    complete: isProfileComplete(profile),
  };
}

/**
 * Stage 15. A profile switch is allowed only when the actor is linked to the
 * target. A child session can never switch to an adult profile, and an adult
 * can never switch into a child profile without a guardian link.
 */
export function canSwitchTo({ actorRole, targetCategory, linked = false }) {
  if (!targetCategory) return false;
  if (actorRole === 'child' && targetCategory === 'adult') return false;
  if (actorRole === 'parent') return linked && (targetCategory === 'child' || targetCategory === 'adult');
  if (actorRole === 'adult') return linked && targetCategory === 'adult';
  return false;
}
