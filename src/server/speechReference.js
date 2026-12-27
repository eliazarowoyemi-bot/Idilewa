import { assessPronunciation, normalizeLanguageCode } from '../speechAssessment.js';
import { acousticProfileFromWav } from './wavAcoustic.js';

export const REFERENCE_TONE_MIN = 70;
export const REFERENCE_WORD_MIN = 80;
const TONAL_LANGUAGES = new Set(['yo', 'ig', 'ha']);
const VOICE_CACHE_MS = 6 * 60 * 60 * 1000;
const VOICE_CACHE_LIMIT = 200;
const voiceCache = new Map();

// Voices that were checked by hand against the same recogniser and tone
// engine the learner uses. They skip the extra reference calls on every tap.
const PHRASE_VOICE_OVERRIDES = new Map([
  ['yo:ilé', 'ayomide'],
  ['yo:ọjà', 'ayomide'],
  ['yo:rìn', 'aderonke'],
  ['yo:ẹ káàsán', 'ayomide'],
  ['yo:ìtàn', 'ayomide'],
  ['yo:orúkọ mi ni adé', 'aderonke'],
  // No Plotweaver voice clears the word check for Pupa yet; keep the voice
  // that at least holds the level tones instead of retrying on every tap.
  ['yo:pupa', 'folake'],
]);

export function referenceVoiceOverride(language, text) {
  return PHRASE_VOICE_OVERRIDES.get(cacheKey(language, text)) || '';
}

export function isTonalLanguage(language) {
  return TONAL_LANGUAGES.has(normalizeLanguageCode(language));
}

/**
 * Score a generated reference against the written tones. A reference that
 * cannot be read, or has no pitched frames, returns null rather than guessing.
 */
export function scoreReference({ audio, text, language, recognised = text }) {
  if (!Buffer.isBuffer(audio) || !audio.length || typeof text !== 'string' || !text.trim()) return null;
  if (!isTonalLanguage(language)) return null;
  const acoustic = acousticProfileFromWav(audio);
  if (!acoustic || !acoustic.pitchSamples.length) return null;
  const result = assessPronunciation({
    expected: text,
    recognised,
    language: normalizeLanguageCode(language),
    acoustic,
  });
  return {
    score: Number.isFinite(result.toneAccuracy) ? result.toneAccuracy : null,
    verified: result.toneVerified === true,
    wordAccuracy: result.wordAccuracy,
    status: result.status,
  };
}

function cacheKey(language, text) {
  return `${normalizeLanguageCode(language)}:${String(text || '').trim().normalize('NFC').toLowerCase()}`;
}

export function cachedReferenceVoice(language, text) {
  const entry = voiceCache.get(cacheKey(language, text));
  if (!entry) return '';
  if (Date.now() - entry.at > VOICE_CACHE_MS) {
    voiceCache.delete(cacheKey(language, text));
    return '';
  }
  return entry.voiceId;
}

export function rememberReferenceVoice(language, text, voiceId) {
  if (!voiceId) return;
  if (voiceCache.size >= VOICE_CACHE_LIMIT) {
    voiceCache.delete(voiceCache.keys().next().value);
  }
  voiceCache.set(cacheKey(language, text), { voiceId, at: Date.now() });
}

/** Test hook: one deployment should start with no learned voice choices. */
export function clearReferenceVoiceCache() {
  voiceCache.clear();
}
