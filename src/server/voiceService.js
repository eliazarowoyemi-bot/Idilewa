/**
 * Ìdíléwa voice service: speech synthesis, transcription and translation.
 *
 * Runs on the Gemini API key the AI chat already uses, so voice features do
 * not need a second paid account. The Plotweaver proxy stays available as the
 * first choice for callers that have it enabled; this module is the free
 * fallback and the default when no Plotweaver entitlement exists.
 */
import { AiServiceError, GEMINI_FALLBACK_MODELS, getGeminiConfig } from './aiConversation.js';
import { isYorubaLanguage, needsYorubaToneMarks } from '../yorubaToneMarks.js';

const DEFAULT_TTS_MODEL = 'gemini-3.8-flash-tts';
const DEFAULT_TTS_VOICE = 'Kore';
const DEFAULT_AUDIO_MODEL = 'gemini-flash-lite-latest';
const MAX_TEXT_LENGTH = 1_000;
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const PCM_SAMPLE_RATE = 24_000;
// Retired speech models answer 404, so the current family leads and the older
// names stay at the end for deployments that still hold access to them.
const TTS_MODEL_FALLBACKS = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
  'gemini-3.1-flash-tts-preview',
  'gemini-2.5-pro-preview-tts',
  'gemini-2.5-flash-preview-tts',
];
const AUDIO_MODEL_FALLBACKS = ['gemini-3-flash-preview', ...GEMINI_FALLBACK_MODELS];

// A retired or overloaded model can accept the connection and then never
// answer. Waiting on it again for every phrase is minutes of a child's lesson,
// so a model that times out is skipped for a while.
const SLOW_MODEL_TTL_MS = 10 * 60 * 1000;
const slowModels = new Map();

function isSlowModel(model) {
  const until = slowModels.get(model) || 0;
  if (until > Date.now()) return true;
  slowModels.delete(model);
  return false;
}

function markSlowModel(model) {
  if (model) slowModels.set(model, Date.now() + SLOW_MODEL_TTL_MS);
}

export function forgetSlowModels() {
  slowModels.clear();
}

const LANGUAGE_NAMES = Object.freeze({
  en: 'English',
  yo: 'Yorùbá',
  ig: 'Igbo',
  ha: 'Hausa',
  sw: 'Kiswahili',
  pcm: 'Nigerian Pidgin',
  fr: 'French',
  ar: 'Arabic',
  pt: 'Portuguese',
  es: 'Spanish',
});

export function languageNameFor(code) {
  const key = String(code ?? '').trim().toLowerCase().split('-')[0];
  return LANGUAGE_NAMES[key] || 'the requested language';
}

/**
 * Wrap raw 16-bit PCM in a WAV container so every browser can play it.
 */
export function pcmToWav(pcm, { sampleRate = PCM_SAMPLE_RATE, channels = 1, bitDepth = 16 } = {}) {
  if (!Buffer.isBuffer(pcm) || !pcm.length) {
    throw new AiServiceError('The voice service returned no audio.', 502);
  }
  const byteRate = (sampleRate * channels * bitDepth) / 8;
  const blockAlign = (channels * bitDepth) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function sampleRateFromMime(mimeType) {
  const match = /rate=(\d{4,6})/i.exec(String(mimeType || ''));
  const rate = match ? Number(match[1]) : PCM_SAMPLE_RATE;
  return Number.isFinite(rate) && rate >= 8_000 && rate <= 48_000 ? rate : PCM_SAMPLE_RATE;
}

function geminiEndpoint(config, model) {
  return `${config.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
}

async function callGemini({ config, model, body, fetchImpl, timeoutMs = 30_000 }) {
  let response;
  try {
    response = await fetchImpl(geminiEndpoint(config, model), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-goog-api-key': config.apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    if (timedOut) markSlowModel(model);
    const failure = new AiServiceError(
      timedOut
        ? 'The voice service took too long to respond. Try a shorter phrase.'
        : 'The voice service could not be reached. Try again shortly.',
      503,
      { cause: error },
    );
    failure.retryWithNextModel = timedOut;
    failure.url = geminiEndpoint(config, model);
    throw failure;
  }

  if (!response.ok) {
    const url = geminiEndpoint(config, model);
    if (response.status === 401 || response.status === 403) {
      const error = new AiServiceError('The voice service rejected this deployment\u2019s credentials.', 503);
      error.url = url;
      throw error;
    }
    if (response.status === 429) {
      const error = new AiServiceError('The voice service is busy. Wait a moment and try again.', 429);
      // A quota is counted per model, so another model may still answer.
      error.retryWithNextModel = true;
      error.url = url;
      throw error;
    }
    if (response.status === 404) {
      const error = new AiServiceError('The configured voice model is unavailable on this deployment.', 503);
      error.modelUnavailable = true;
      error.url = url;
      throw error;
    }
    if (response.status === 400) {
      const error = new AiServiceError('The voice service rejected that request. Try a shorter phrase.', 400);
      error.modelUnavailable = true;
      error.url = url;
      throw error;
    }
    const error = new AiServiceError('The voice service could not complete this request. Try again shortly.', 503);
    error.url = url;
    throw error;
  }

  try {
    return await response.json();
  } catch (error) {
    throw new AiServiceError('The voice service returned an unreadable response.', 502, { cause: error });
  }
}

/**
 * Try each model in turn. A model-level failure, a per-model quota or a timeout
 * moves to the next name; a credential failure stops immediately. The whole
 * chain keeps to a budget so the route can still answer inside its time limit.
 */
async function callGeminiChain({ config, models, body, fetchImpl, timeoutMs, budgetMs = 40_000 }) {
  const deadline = Date.now() + budgetMs;
  const ordered = [...new Set(models.filter(Boolean))]
    .sort((first, second) => Number(isSlowModel(first)) - Number(isSlowModel(second)));
  const perModelMs = Number.isFinite(timeoutMs) ? timeoutMs : 30_000;
  let lastError;
  for (const model of ordered) {
    const remaining = deadline - Date.now();
    if (remaining < 3_000) break;
    try {
      const result = await callGemini({
        config,
        model,
        body,
        fetchImpl,
        timeoutMs: Math.max(3_000, Math.min(perModelMs, remaining)),
      });
      return { result, model };
    } catch (error) {
      lastError = error;
      if (!error.modelUnavailable && !error.retryWithNextModel) throw error;
    }
  }
  throw lastError || new AiServiceError('The voice service took too long to respond. Try a shorter phrase.', 503);
}

function collectText(result) {
  const parts = result?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
}

export function voiceConfig(env = process.env) {
  const gemini = getGeminiConfig(env);
  return {
    ...gemini,
    ttsModel: env.GEMINI_TTS_MODEL?.trim() || DEFAULT_TTS_MODEL,
    ttsVoice: env.GEMINI_TTS_VOICE?.trim() || DEFAULT_TTS_VOICE,
    audioModel: env.GEMINI_AUDIO_MODEL?.trim() || gemini.model || DEFAULT_AUDIO_MODEL,
  };
}

/**
 * Unmarked Yorùbá is read flat, so the marks are restored before the voice
 * reads the phrase. A failure here keeps the learner's own wording; it never
 * blocks the audio.
 */
async function markYorubaForSpeech({ phrase, language, config, fetchImpl }) {
  if (!isYorubaLanguage(language) || !needsYorubaToneMarks(phrase)) return phrase;
  try {
    const { result } = await callGeminiChain({
      config,
      models: [config.audioModel, ...(config.fallbackModels || []), ...AUDIO_MODEL_FALLBACKS],
      fetchImpl,
      timeoutMs: 12_000,
      // Marking is a nicety; the phrase must still be spoken inside the budget.
      budgetMs: 12_000,
      body: {
        contents: [{
          role: 'user',
          parts: [{
            text: 'Add the correct Yorùbá tone marks and sub-dots to the text below: '
              + 'à á è é ẹ̀ ẹ́ ì í ò ó ọ̀ ọ́ ù ú, ṣ, ń, ǹ. Change no words, no letters and no punctuation. '
              + 'Return only the marked text on one line.\n\n'
              + phrase,
          }],
        }],
        generationConfig: { temperature: 0, maxOutputTokens: 256 },
      },
    });
    const marked = collectText(result).split('\n')[0].trim();
    const usable = marked
      && marked.length <= phrase.length * 2
      && !needsYorubaToneMarks(marked);
    return usable ? marked : phrase;
  } catch {
    return phrase;
  }
}

/**
 * Speak `text` in `language`. Returns a WAV buffer the browser can play.
 */
export async function synthesizeSpeech({
  text, language = 'en', voiceName, config = voiceConfig(), fetchImpl = globalThis.fetch,
}) {
  const phrase = String(text ?? '').trim();
  if (!phrase) throw new AiServiceError('Add a phrase before playing audio.', 400);
  if (phrase.length > MAX_TEXT_LENGTH) {
    throw new AiServiceError(`Speech is limited to ${MAX_TEXT_LENGTH.toLocaleString('en-US')} characters.`, 400);
  }

  const languageLabel = languageNameFor(language);
  const spoken = await markYorubaForSpeech({ phrase, language, config, fetchImpl });
  const { result, model } = await callGeminiChain({
    config,
    models: [
      config.ttsModel,
      ...(config.fallbackModels || []).filter((name) => /tts/i.test(name)),
      ...TTS_MODEL_FALLBACKS,
    ],
    fetchImpl,
    timeoutMs: 15_000,
    body: {
      contents: [{
        role: 'user',
        parts: [{
          text: `Read the following ${languageLabel} text aloud exactly as written, with natural pronunciation and correct tone. `
            + 'Keep every diacritic, sub-dot and tone mark exactly as printed. '
            + 'Do not translate it, do not add words, do not explain anything.\n\n'
            + spoken,
        }],
      }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName || config.ttsVoice } },
        },
      },
    },
  });

  const parts = result?.candidates?.[0]?.content?.parts;
  const audioPart = Array.isArray(parts)
    ? parts.find((part) => typeof part?.inlineData?.data === 'string' && part.inlineData.data)
    : null;
  if (!audioPart) {
    throw new AiServiceError('The voice service returned no audio for that phrase.', 502);
  }

  const pcm = Buffer.from(audioPart.inlineData.data, 'base64');
  if (!pcm.length || pcm.length > MAX_AUDIO_BYTES) {
    throw new AiServiceError('The voice service returned unusable audio. Try a shorter phrase.', 502);
  }

  return {
    audio: pcmToWav(pcm, { sampleRate: sampleRateFromMime(audioPart.inlineData.mimeType) }),
    mimeType: 'audio/wav',
    model,
    voice: voiceName || config.ttsVoice,
  };
}

/**
 * Transcribe recorded audio. Accepts the raw bytes the browser recorded.
 */
export async function transcribeAudio({
  audio, mimeType = 'audio/webm', language = 'en', config = voiceConfig(), fetchImpl = globalThis.fetch,
}) {
  if (!Buffer.isBuffer(audio) || !audio.length) {
    throw new AiServiceError('Record a phrase before asking for a transcription.', 400);
  }
  if (audio.length > MAX_AUDIO_BYTES) {
    throw new AiServiceError('That recording is too large. Record a shorter phrase.', 413);
  }

  const { result, model } = await callGeminiChain({
    config,
    models: [config.audioModel, ...(config.fallbackModels || []), ...AUDIO_MODEL_FALLBACKS],
    fetchImpl,
    body: {
      contents: [{
        role: 'user',
        parts: [
          {
            text: `Transcribe this ${languageNameFor(language)} recording exactly as spoken. `
              + 'Return only the transcribed words, with no translation, punctuation commentary or notes. '
              + 'If you hear no speech, return nothing.',
          },
          { inlineData: { mimeType, data: audio.toString('base64') } },
        ],
      }],
      generationConfig: { temperature: 0, maxOutputTokens: 512 },
    },
  });

  const text = collectText(result);
  if (!text) throw new AiServiceError('No speech was recognised in that recording. Try again.', 422);
  return { text, model };
}

/**
 * Translate text between English and a Nigerian language.
 */
export async function translateText({
  text, sourceLanguage = 'en', targetLanguage = 'yo', config = voiceConfig(), fetchImpl = globalThis.fetch,
}) {
  const phrase = String(text ?? '').trim();
  if (!phrase) throw new AiServiceError('Add text to translate.', 400);
  if (phrase.length > MAX_TEXT_LENGTH) {
    throw new AiServiceError(`Translation is limited to ${MAX_TEXT_LENGTH.toLocaleString('en-US')} characters.`, 400);
  }

  const { result, model } = await callGeminiChain({
    config,
    models: [config.audioModel, ...(config.fallbackModels || []), ...AUDIO_MODEL_FALLBACKS],
    fetchImpl,
    body: {
      contents: [{
        role: 'user',
        parts: [{
          text: `Translate the text below from ${languageNameFor(sourceLanguage)} to ${languageNameFor(targetLanguage)}. `
            + 'Keep Yorùbá tone marks and diacritics. Return only the translation, without quotes, notes or explanations.\n\n'
            + phrase,
        }],
      }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 1_024 },
    },
  });

  const translated = collectText(result).replace(/^["'“”](.*)["'“”]$/s, '$1').trim();
  if (!translated) throw new AiServiceError('The translation service returned no text.', 502);
  return {
    translatedText: translated,
    sourceLanguage,
    targetLanguage,
    provider: 'Gemini',
    model,
  };
}
