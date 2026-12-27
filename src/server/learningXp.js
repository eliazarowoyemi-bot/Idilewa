import { createClient } from '@supabase/supabase-js';
import { resolveSupabaseSettings } from './supabaseEnv.js';

/** One passing pronunciation check is worth this many points. */
export const SPEECH_XP = 10;

function bearerToken(req) {
  const header = req?.headers?.authorization;
  if (typeof header !== 'string') return '';
  return header.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || '';
}

function serviceClient() {
  const { url, key } = resolveSupabaseSettings();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

/**
 * Award XP for one passed lesson, once. The ledger's unique key is the
 * idempotency guard; a repeat pass returns zero instead of farming points.
 * Only the server decides this, and only after it has checked the recording.
 */
export async function awardSpeechXp({ req, lessonId, score, language, points = SPEECH_XP } = {}) {
  const token = bearerToken(req);
  if (!token) return { awarded: 0, total: null, note: 'Sign in to earn XP.' };
  if (lessonId === null || lessonId === undefined || String(lessonId).trim() === '') {
    return { awarded: 0, total: null, note: 'XP is saved after a lesson check.' };
  }
  const admin = serviceClient();
  if (!admin) return { awarded: 0, total: null, note: 'XP could not be saved yet.' };

  let userId = '';
  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user?.id) return { awarded: 0, total: null, note: 'Sign in to earn XP.' };
    userId = data.user.id;
  } catch (error) {
    console.error('[xp] The learner session could not be checked.', {
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    return { awarded: 0, total: null, note: 'XP could not be saved yet.' };
  }

  try {
    const { data, error } = await admin.rpc('award_speech_xp', {
      p_user_id: userId,
      p_lesson_id: String(lessonId).slice(0, 80),
      p_points: Math.max(1, Math.min(100, Math.round(Number(points) || SPEECH_XP))),
      p_score: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : null,
      p_language: String(language || '').slice(0, 12),
    });
    if (error) {
      console.error('[xp] The XP ledger did not accept this award.', { message: error.message });
      return { awarded: 0, total: null, note: 'XP could not be saved yet.' };
    }
    const awarded = Number(data?.awarded) || 0;
    return {
      awarded,
      total: Number.isFinite(Number(data?.points)) ? Number(data.points) : null,
      note: awarded ? '' : 'XP already earned for this lesson.',
    };
  } catch (error) {
    console.error('[xp] The XP award failed.', {
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    return { awarded: 0, total: null, note: 'XP could not be saved yet.' };
  }
}
