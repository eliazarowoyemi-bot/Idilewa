import { countRows, selectRows } from './supabase.js';
import { countLanguages, languageLabel } from './learning.js';

const RANGE_DAYS = new Set([1, 7, 30, 90]);
const AI_VOICE_EVENTS = [
  'learning.voice_attempted',
  'learning.voice_passed',
  'learning.voice_failed',
  'learning.ai_conversation',
];

export function normalizeAiVoiceDays(value) {
  const days = Number(value);
  return RANGE_DAYS.has(days) ? days : 7;
}

export function aiVoiceSince(days, now = new Date()) {
  return new Date(now.getTime() - normalizeAiVoiceDays(days) * 24 * 60 * 60 * 1000).toISOString();
}

export function averageVoiceScore(rows = []) {
  const scores = rows
    .map((row) => row.audio_score)
    .filter((score) => score !== null && score !== undefined && score !== '')
    .map(Number)
    .filter((score) => Number.isFinite(score));
  if (!scores.length) return null;
  return Math.round(scores.reduce((total, score) => total + score, 0) / scores.length);
}

export function personRef(row) {
  if (!row) return null;
  return { id: row.id, name: row.name || 'Unnamed person', role: row.role || '' };
}

export async function getAiVoiceOverview({ days = 7 } = {}) {
  const safeDays = normalizeAiVoiceDays(days);
  const since = aiVoiceSince(safeDays);
  const sinceQuery = encodeURIComponent(since);

  const [
    aiConversations,
    aiMessages,
    knowledgePending,
    knowledgeApproved,
    knowledgeRejected,
    voiceAttempts,
    voiceAwards,
    scoreRows,
    conversationRows,
    voiceRows,
    xpRows,
    knowledgeRows,
    activityRows,
  ] = await Promise.all([
    countRows('ai_conversations', `updated_at=gte.${sinceQuery}`),
    countRows('ai_conversation_messages', `created_at=gte.${sinceQuery}`),
    countRows('ai_language_knowledge', 'review_status=eq.pending'),
    countRows('ai_language_knowledge', 'review_status=eq.approved'),
    countRows('ai_language_knowledge', 'review_status=eq.rejected'),
    countRows('voice_submissions', `created_at=gte.${sinceQuery}`),
    countRows('speech_xp_awards', `awarded_at=gte.${sinceQuery}`),
    selectRows('voice_submissions', `select=audio_score&created_at=gte.${sinceQuery}&limit=1000`),
    selectRows('ai_conversations', `select=id,user_id,language_code,updated_at&updated_at=gte.${sinceQuery}&order=updated_at.desc&limit=20`),
    selectRows('voice_submissions', `select=id,user_id,target_lang,audio_score,pitch_hz,lesson_id,created_at&created_at=gte.${sinceQuery}&order=created_at.desc&limit=20`),
    selectRows('speech_xp_awards', `select=id,user_id,lesson_id,language,points,overall,awarded_at&awarded_at=gte.${sinceQuery}&order=awarded_at.desc&limit=20`),
    selectRows('ai_language_knowledge', 'select=id,language_code,category,title,review_status,created_at&review_status=eq.pending&order=created_at.asc&limit=10'),
    selectRows('activity_events', `select=id,occurred_at,event_type,actor_role,route,source,metadata&event_type=in.(${AI_VOICE_EVENTS.join(',')})&occurred_at=gte.${sinceQuery}&order=occurred_at.desc&limit=30`),
  ]);

  const userIds = [...new Set([
    ...(conversationRows || []).map((row) => row.user_id),
    ...(voiceRows || []).map((row) => row.user_id),
    ...(xpRows || []).map((row) => row.user_id),
  ].filter(Boolean))];
  const profiles = userIds.length
    ? await selectRows('profiles', `select=id,name,role&id=in.(${userIds.map(encodeURIComponent).join(',')})`)
    : [];
  const profileById = new Map((profiles || []).map((row) => [row.id, row]));

  const languageRows = [
    ...(voiceRows || []).map((row) => ({ target_lang: row.target_lang })),
    ...(conversationRows || []).map((row) => ({ language_code: row.language_code })),
    ...(xpRows || []).map((row) => ({ target_lang: row.language })),
  ];

  return {
    range: { days: safeDays, since },
    stats: {
      aiConversations,
      aiMessages,
      knowledgePending,
      knowledgeApproved,
      knowledgeRejected,
      voiceAttempts,
      voiceAwards,
      averageVoiceScore: averageVoiceScore(scoreRows),
      voiceSampled: voiceAttempts > (scoreRows || []).length,
    },
    languages: countLanguages(languageRows, [], []),
    reviewQueue: (knowledgeRows || []).map((row) => ({
      id: row.id,
      languageCode: row.language_code,
      language: languageLabel(row.language_code),
      category: row.category,
      title: row.title,
      status: row.review_status,
      createdAt: row.created_at,
    })),
    recentAi: (conversationRows || []).map((row) => ({
      id: row.id,
      learner: personRef(profileById.get(row.user_id)),
      languageCode: row.language_code,
      language: languageLabel(row.language_code),
      updatedAt: row.updated_at,
    })),
    recentVoice: (voiceRows || []).map((row) => ({
      id: row.id,
      learner: personRef(profileById.get(row.user_id)),
      languageCode: row.target_lang,
      language: languageLabel(row.target_lang),
      score: row.audio_score === null || row.audio_score === undefined ? null : Number(row.audio_score),
      pitchHz: row.pitch_hz === null || row.pitch_hz === undefined ? null : Number(row.pitch_hz),
      lessonId: row.lesson_id,
      createdAt: row.created_at,
    })),
    recentXp: (xpRows || []).map((row) => ({
      id: row.id,
      learner: personRef(profileById.get(row.user_id)),
      languageCode: row.language,
      language: languageLabel(row.language),
      points: Number(row.points) || 0,
      overall: row.overall === null || row.overall === undefined ? null : Number(row.overall),
      awardedAt: row.awarded_at,
    })),
    activity: activityRows || [],
  };
}
