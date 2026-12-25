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
 * Speak `text`. Resolves to an audio Blob carrying `.provider`.
 */
export async function synthesizeSpeech({ text, language = 'en', voiceId, signal } = {}) {
  const phrase = String(text ?? '').trim();
  if (!phrase) throw new Error('Add a phrase before playing audio.');
  return synthesizePlotweaverSpeech({ text: phrase, language, voiceId, signal });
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

  return {
    translated_text: translated,
    translated,
    source_language: sourceLanguage,
    target_language: targetLanguage,
    provider: typeof result?.provider === 'string' ? result.provider : 'Idilewa',
  };
}
