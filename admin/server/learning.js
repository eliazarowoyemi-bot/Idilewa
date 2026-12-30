import { countRows, selectRows } from './supabase.js';

const RANGE_DAYS = new Set([1, 7, 30, 90]);
const LEARNING_EVENTS = [
  'learning.lesson_started',
  'learning.lesson_completed',
  'learning.voice_attempted',
  'learning.voice_passed',
  'learning.voice_failed',
  'learning.ai_conversation',
];
const LANGUAGE_NAMES = Object.freeze({
  yo: 'Yorùbá',
  ig: 'Igbo',
  ha: 'Hausa',
  sw: 'Kiswahili',
  pcm: 'Pidgin',
  en: 'English',
});

export function normalizeLearningDays(value) {
  const days = Number(value);
  return RANGE_DAYS.has(days) ? days : 7;
}

export function learningSince(days, now = new Date()) {
  return new Date(now.getTime() - normalizeLearningDays(days) * 24 * 60 * 60 * 1000).toISOString();
}

export function languageLabel(code) {
  const key = String(code || '').toLowerCase();
  return LANGUAGE_NAMES[key] || key || 'Unknown';
}

export function countLanguages(voiceRows = [], aiRows = [], progressRows = []) {
  const counts = new Map();
  const add = (code) => {
    const key = String(code || '').toLowerCase();
    if (!key) return;
    counts.set(key, (counts.get(key) || 0) + 1);
  };
  for (const row of voiceRows) add(row.target_lang);
  for (const row of aiRows) add(row.language_code);
  for (const row of progressRows) add(row.meta?.language);
  return [...counts.entries()]
    .map(([code, count]) => ({ code, label: languageLabel(code), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function uniqueActorCount(rows = []) {
  return new Set(rows.map((row) => row.actor_id).filter(Boolean)).size;
}

export function publicLearner(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name || 'Unnamed learner',
    role: row.role || 'learner',
    points: Number(row.points) || 0,
    streak: Number(row.streak) || 0,
  };
}

export async function getLearningOverview({ days = 7 } = {}) {
  const safeDays = normalizeLearningDays(days);
  const since = learningSince(safeDays);
  const sinceQuery = encodeURIComponent(since);

  const [
    lessonsCompleted,
    voiceAttempts,
    xpAwards,
    aiConversations,
    activeRows,
    xpRows,
    progressRows,
    voiceRows,
    aiRows,
    topLearnerRows,
    activityRows,
  ] = await Promise.all([
    countRows('progress', `completed_at=gte.${sinceQuery}`),
    countRows('voice_submissions', `created_at=gte.${sinceQuery}`),
    countRows('speech_xp_awards', `awarded_at=gte.${sinceQuery}`),
    countRows('ai_conversations', `updated_at=gte.${sinceQuery}`),
    selectRows('activity_events', `select=actor_id&event_type=in.(${LEARNING_EVENTS.slice(0, 3).join(',')})&occurred_at=gte.${sinceQuery}&limit=1000`),
    selectRows('speech_xp_awards', `select=points&awarded_at=gte.${sinceQuery}&limit=1000`),
    selectRows('progress', `select=id,user_id,lesson_type,lesson_id,meta,completed_at&completed_at=gte.${sinceQuery}&order=completed_at.desc&limit=20`),
    selectRows('voice_submissions', `select=id,user_id,target_lang,audio_score,pitch_hz,lesson_id,created_at&created_at=gte.${sinceQuery}&order=created_at.desc&limit=20`),
    selectRows('ai_conversations', `select=id,user_id,language_code,updated_at&updated_at=gte.${sinceQuery}&order=updated_at.desc&limit=20`),
    selectRows('profiles', 'select=id,name,role,points,streak&role=in.(child,adult)&order=points.desc&limit=8'),
    selectRows('activity_events', `select=id,occurred_at,event_type,actor_role,route,source,metadata&event_type=in.(${LEARNING_EVENTS.join(',')})&occurred_at=gte.${sinceQuery}&order=occurred_at.desc&limit=30`),
  ]);

  const userIds = [...new Set([
    ...(progressRows || []).map((row) => row.user_id),
    ...(voiceRows || []).map((row) => row.user_id),
    ...(aiRows || []).map((row) => row.user_id),
  ].filter(Boolean))];
  const profiles = userIds.length
    ? await selectRows('profiles', `select=id,name,role,points,streak&id=in.(${userIds.map(encodeURIComponent).join(',')})`)
    : [];
  const profileById = new Map((profiles || []).map((row) => [row.id, row]));

  return {
    range: { days: safeDays, since },
    stats: {
      lessonsCompleted,
      activeLearners: uniqueActorCount(activeRows),
      voiceAttempts,
      xpAwards,
      xpPoints: (xpRows || []).reduce((total, row) => total + (Number(row.points) || 0), 0),
      aiConversations,
    },
    languages: countLanguages(voiceRows, aiRows, progressRows),
    recentProgress: (progressRows || []).map((row) => ({
      id: row.id,
      learner: publicLearner(profileById.get(row.user_id)),
      lessonType: row.lesson_type,
      lessonId: row.lesson_id,
      completedAt: row.completed_at,
    })),
    recentVoice: (voiceRows || []).map((row) => ({
      id: row.id,
      learner: publicLearner(profileById.get(row.user_id)),
      languageCode: row.target_lang,
      language: languageLabel(row.target_lang),
      score: row.audio_score === null || row.audio_score === undefined ? null : Number(row.audio_score),
      pitchHz: row.pitch_hz === null || row.pitch_hz === undefined ? null : Number(row.pitch_hz),
      lessonId: row.lesson_id,
      createdAt: row.created_at,
    })),
    recentAi: (aiRows || []).map((row) => ({
      id: row.id,
      learner: publicLearner(profileById.get(row.user_id)),
      languageCode: row.language_code,
      language: languageLabel(row.language_code),
      updatedAt: row.updated_at,
    })),
    topLearners: (topLearnerRows || []).map(publicLearner),
    activity: activityRows || [],
  };
}
