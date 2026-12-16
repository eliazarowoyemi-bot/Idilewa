import { supabase } from './supabaseClient.js';

/**
 * Who is allowed to see a reward, and with what numbers.
 *
 * A reward belongs to a learner who has actually finished a lesson. Anonymous
 * visitors, tutors, guardians and learners with nothing completed all get null,
 * and every caller treats null as "show nothing". Numbers always come from the
 * learner's own rows, never from a constant or from local storage.
 */

export const LEARNER_ROLES = new Set(['child', 'adult']);
export const EMPTY_STATS = { xp: 0, lessons: 0, streak: 0 };

/**
 * The reward card belongs to a learner who has finished a lesson. Anonymous
 * visitors, tutors, guardians and learners with nothing completed all get null
 * here, and null means the card is never shown.
 */
export async function fetchLearnerRewardStats() {
  if (!supabase) return null;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData?.session?.user?.id;
    if (!userId) return null;

    const [profileResult, progressResult] = await Promise.all([
      supabase.from('profiles').select('role,points,streak').eq('id', userId).maybeSingle(),
      supabase.from('progress').select('lesson_id').eq('user_id', userId).limit(500),
    ]);
    if (profileResult.error || progressResult.error || !profileResult.data) return null;

    const role = String(profileResult.data.role || '').toLowerCase();
    if (!LEARNER_ROLES.has(role)) return null;

    const lessons = new Set((progressResult.data || []).map((row) => row.lesson_id).filter(Boolean)).size;
    if (lessons < 1) return null;

    return {
      xp: Math.max(0, Number(profileResult.data.points) || 0),
      lessons,
      streak: Math.max(0, Number(profileResult.data.streak) || 0),
    };
  } catch (_) {
    return null;
  }
}
