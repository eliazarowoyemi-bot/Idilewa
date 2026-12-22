/**
 * The browser's voice calls, in one place.
 *
 * Provider choice happens on the server: /api/plotweaver/speech and
 * /api/plotweaver/transcriptions try the free Ìdíléwa voice service first and
 * fall back to the configured studio provider, and /api/translate does the
 * same for translation. The browser only needs to know that these three
 * functions exist, so swapping providers never touches a page again.
 */
import { reportCreditExhaustion } from './creditsClient.js';
import { synthesizePlotweaverSpeech, transcribeWithPlotweaver } from './plotweaverClient.js';

/**
 * Speak `text`. Resolves to an audio Blob.
 */
export async function synthesizeSpeech({ text, language = 'en', voiceId, signal } = {}) {
  const phrase = String(text ?? '').trim();
  if (!phrase) throw new Error('Add A Phrase Before Playing Audio.');
  return synthesizePlotweaverSpeech({ text: phrase, language, voiceId, signal });
}

/**
 * Transcribe a recorded Blob. Resolves to `{ text }`, the shape callers expect.
 */
export async function transcribeSpeech(audio, language = 'en') {
  if (!audio || !audio.size) throw new Error('Record A Phrase Before Asking For A Transcription.');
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
  if (!phrase) throw new Error('Add Text To Translate.');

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
    throw new Error('The Translation Service Returned An Invalid Response. Try Again.');
  }

  if (!response.ok) {
    if (response.status === 402 && result?.code === 'credits_exhausted') {
      reportCreditExhaustion(result);
    }
    const error = new Error(
      typeof result?.error === 'string' ? result.error : 'The Translation Service Could Not Translate That Text.',
    );
    error.status = response.status;
    throw error;
  }

  const translated = typeof result?.translated === 'string' ? result.translated.trim() : '';
  if (!translated) throw new Error('The Translation Service Returned No Text.');

  return {
    translated_text: translated,
    translated,
    source_language: sourceLanguage,
    target_language: targetLanguage,
    provider: typeof result?.provider === 'string' ? result.provider : 'Idilewa',
  };
}
