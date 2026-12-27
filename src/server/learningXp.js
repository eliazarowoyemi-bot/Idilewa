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

function isMissingFunctionError(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '').toLowerCase();
  return code === 'PGRST202'
    || code === '42883'
    || message.includes('could not find the function')
    || message.includes('function') && message.includes('does not exist');
}

async function profilePoints(admin, userId) {
  const { data, error } = await admin.from('profiles').select('points').eq('id', userId).maybeSingle();
  if (error) throw error;
  return Number.isFinite(Number(data?.points)) ? Number(data.points) : null;
}

/**
 * Fallback ledger for deployments where the SQL migration has not landed yet.
 * It uses the existing voice_submissions table, with a reserved `[xp]` text so
 * a normal voice record can never be mistaken for an award.
 */
async function awardThroughVoiceLedger(admin, { userId, lessonId, points, score, language }) {
  const awardText = '[xp] Pronunciation pass';
  const { data: existing, error: readError } = await admin.from('voice_submissions')
    .select('id')
    .eq('user_id', userId)
    .eq('lesson_id', lessonId)
    .eq('text', awardText)
    .limit(1)
    .maybeSingle();
  if (readError) throw readError;
  if (existing) {
    return { awarded: 0, total: await profilePoints(admin, userId), note: 'XP already earned for this lesson.' };
  }

  const { error: insertError } = await admin.from('voice_submissions').insert({
    user_id: userId,
    text: awardText,
    target_lang: String(language || 'yo').slice(0, 12),
    audio_score: Number.isFinite(score) ? score : 100,
    pitch_hz: 0,
    lesson_id: lessonId,
  });
  if (insertError) throw insertError;

  const current = await profilePoints(admin, userId);
  const next = (current || 0) + points;
  const { error: updateError } = await admin.from('profiles')
    .update({ points: next, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (updateError) throw updateError;
  return { awarded: points, total: next, note: '' };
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
    if (error && isMissingFunctionError(error)) {
      return await awardThroughVoiceLedger(admin, {
        userId,
        lessonId: String(lessonId).slice(0, 80),
        points: Math.max(1, Math.min(100, Math.round(Number(points) || SPEECH_XP))),
        score: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 100,
        language,
      });
    }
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
