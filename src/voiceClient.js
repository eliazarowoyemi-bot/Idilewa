/**
 * The browser's voice calls, in one place.
 *
 * Provider choice happens on the server. /api/plotweaver/speech and
 * /api/plotweaver/transcriptions ask the paid Plotweaver studio first, because
 * that is what carries the native voices, voice cloning and STORM
 * transcription, and fall back to the Ìdíléwa voice service on the chat key only
 * when Plotweaver cannot answer. /api/translate keeps the same order. Pages call
 * these three functions and never name a provider, so a page cannot go silent
 * when one service is down.
 */
import { reportCreditExhaustion } from './creditsClient.js';
import { synthesizePlotweaverSpeech, transcribeWithPlotweaver } from './plotweaverClient.js';

const VOICE_CACHE_MS = 30 * 60 * 1000;
const SPEECH_CACHE_LIMIT = 30;
const TRANSLATION_CACHE_LIMIT = 60;
const speechCache = new Map();
const speechInflight = new Map();
const translationCache = new Map();

function readCache(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > VOICE_CACHE_MS) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache(cache, key, value, limit) {
  if (cache.size >= limit) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), value });
}

/** Test hook: one conversation should start with fresh caches. */
export function clearVoiceCaches() {
  speechCache.clear();
  speechInflight.clear();
  translationCache.clear();
}

/**
 * A parent-friendly name for whoever answered a voice call, so a page can say
 * whose voice the learner is hearing.
 */
export function voiceProviderLabel(provider) {
  if (provider === 'idilewa') return 'Idilewa backup voice';
  if (provider === 'device') return 'this device\u2019s voice';
  return 'Idilewa studio voice';
}

/**
 * Why a phrase sounds different. A learner who hears the backup voice must be
 * told it is a stand-in, because its Yorùbá tones are an approximation and a
 * wrong tone teaches the wrong word.
 */
export function voiceProviderNote(provider, language = '') {
  if (provider === 'idilewa') {
    return String(language).toLowerCase().startsWith('yo')
      ? 'The studio voice is offline, so this is the backup voice and its Yorùbá tones are approximate.'
      : 'The studio voice is offline, so this is the backup voice.';
  }
  if (provider === 'device') {
    return 'The device is reading it because the studio voice is offline.';
  }
  return '';
}

/**
 * Speak `text`. Resolves to an audio Blob carrying `.provider`. A repeated
 * phrase uses the in-memory copy, because a learner taps Listen many times.
 */
export async function synthesizeSpeech({ text, language = 'en', voiceId, signal } = {}) {
  const phrase = String(text ?? '').trim();
  if (!phrase) throw new Error('Add a phrase before playing audio.');
  const key = [phrase, language, voiceId || ''].join('\u0001');
  const cached = readCache(speechCache, key);
  if (cached) return cached;
  const pending = speechInflight.get(key);
  if (pending) return pending;
  const request = synthesizePlotweaverSpeech({ text: phrase, language, voiceId, signal })
    .then((blob) => {
      writeCache(speechCache, key, blob, SPEECH_CACHE_LIMIT);
      return blob;
    })
    .finally(() => {
      speechInflight.delete(key);
    });
  speechInflight.set(key, request);
  return request;
}

/**
 * Transcribe a recorded Blob. Resolves to `{ text, provider }`.
 */
export async function transcribeSpeech(audio, language = 'en') {
  if (!audio || !audio.size) throw new Error('Record a phrase before asking for a transcription.');
  return transcribeWithPlotweaver(audio, language);
}

/**
 * Translate through the server. Resolves to
 * `{ translated_text, translated, provider }`. Named apart from the offline
 * phrasebook `translateText` so call sites read unambiguously.
 */
export async function translateWithService({
  text, sourceLanguage = 'en', targetLanguage = 'yo', signal,
} = {}) {
  const phrase = String(text ?? '').trim();
  if (!phrase) throw new Error('Add text to translate.');
  const cacheKey = [phrase, sourceLanguage, targetLanguage].join('\u0001');
  const cached = readCache(translationCache, cacheKey);
  if (cached) return cached;

  const response = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ text: phrase, source: sourceLanguage, target: targetLanguage }),
    cache: 'no-store',
    signal,
  });

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The translation service returned an invalid response. Try again.');
  }

  if (!response.ok) {
    if (response.status === 402 && result?.code === 'credits_exhausted') {
      reportCreditExhaustion(result);
    }
    const error = new Error(
      typeof result?.error === 'string' ? result.error : 'The translation service could not translate that text.',
    );
    error.status = response.status;
    throw error;
  }

  const translated = typeof result?.translated === 'string' ? result.translated.trim() : '';
  if (!translated) throw new Error('The translation service returned no text.');

  const output = {
    translated_text: translated,
    translated,
    source_language: sourceLanguage,
    target_language: targetLanguage,
    provider: typeof result?.provider === 'string' ? result.provider : 'Idilewa',
  };
  writeCache(translationCache, cacheKey, output, TRANSLATION_CACHE_LIMIT);
  return output;
}
