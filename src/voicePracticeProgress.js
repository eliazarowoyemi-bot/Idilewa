const LANGUAGE_CODES = {
  yoruba: 'yo',
  igbo: 'ig',
  hausa: 'ha',
  swahili: 'sw',
};

const LEVELS = new Set(['beginner', 'intermediate', 'advanced']);

export function getVoicePracticeCompletionKey({ language, level, grade = '', lessonId }) {
  if (!LANGUAGE_CODES[language] || !LEVELS.has(level) || !Number.isInteger(Number(lessonId)) || Number(lessonId) < 1) {
    throw new TypeError('Voice lesson completion requires a supported language, level, and lesson.');
  }
  return `voice:${language}:${level}:${grade || 'all'}:${Number(lessonId)}`;
}

export function hasVoicePracticeCompletion(completed, context) {
  const record = completed?.[getVoicePracticeCompletionKey(context)];
  if (typeof record?.transcript === 'string' && record.transcript.trim()) return true;

  const legacyRecord = completed?.[context.lessonId];
  return legacyRecord?.language === LANGUAGE_CODES[context.language]
    && typeof legacyRecord.transcript === 'string'
    && Boolean(legacyRecord.transcript.trim());
}

export function recordVoicePracticeCompletion(completed, context, transcript, completedAt = new Date().toISOString()) {
  const text = typeof transcript === 'string' ? transcript.trim().slice(0, 500) : '';
  if (!text) return completed;

  return {
    ...completed,
    [getVoicePracticeCompletionKey(context)]: {
      completedAt,
      language: LANGUAGE_CODES[context.language],
      transcript: text,
      method: 'transcription',
    },
  };
}
