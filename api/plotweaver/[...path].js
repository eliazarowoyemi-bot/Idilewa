import { createHash } from 'node:crypto';
import { guardApiRequest, isSameOrigin } from '../../src/server/requestGuard.js';
import { chargeAndRespond } from '../../src/server/learningCredits.js';
import { getGeminiConfig } from '../../src/server/aiConversation.js';
import { synthesizeSpeech, transcribeAudio, translateText as translateWithBackup } from '../../src/server/voiceService.js';
import { assessPronunciation, normalizeLanguageCode } from '../../src/speechAssessment.js';
import { awardSpeechXp } from '../../src/server/learningXp.js';
import {
  cachedReferenceVoice,
  isTonalLanguage,
  REFERENCE_TONE_MIN,
  REFERENCE_WORD_MIN,
  referenceVoiceOverride,
  rememberReferenceVoice,
  scoreReference,
} from '../../src/server/speechReference.js';
const PLOTWEAVER_BASE_URL = 'https://api.plotweaver.app/v1';
const MAX_REQUEST_BYTES = 4 * 1024 * 1024;
const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i;
// Only the fields each Plotweaver endpoint documents travel upstream.
const MULTIPART_FIELDS = {
  voices: new Set(['name', 'description', 'language', 'reference_text', 'start_s', 'end_s', 'consent_prompt_id', 'file']),
  'speech/clone': new Set(['text', 'language', 'reference_text', 'model', 'fast', 'normalize', 'reference_audio']),
  transcriptions: new Set(['language', 'timestamps', 'response_format', 'keyterms', 'domain', 'format', 'file']),
  assess: new Set(['audio', 'file', 'expected', 'language', 'lessonId', 'lessonKey', 'translation', 'acoustic']),
};
const ALLOWED_ORIGINS = new Set([
  'https://www.idilewa.com',
  'https://idilewa.com',
  'https://tpsalm.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
  'http://localhost:8001',
  'http://127.0.0.1:8001',
]);

export const config = {
  api: { bodyParser: false },
  maxDuration: 60,
};

function sendJson(res, statusCode, body, headers = {}) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  return res.status(statusCode).json(body);
}

function getApiKey() {
  return process.env.PLOTWEAVER_API_KEY?.trim()
    || process.env.Idilewa?.trim()
    || null;
}

function applyCors(req, res) {
  const origin = req.headers?.origin;
  const configuredOrigins = (process.env.IDILEWA_ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!origin) return true;
  // isSameOrigin covers idilewa.com, every Vercel preview of this project and
  // the deployment's own host, so a preview build is never locked out.
  const allowed = ALLOWED_ORIGINS.has(origin)
    || configuredOrigins.includes(origin)
    || isSameOrigin(req);
  if (!allowed) return false;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');
  return true;
}

function getRoute(req) {
  const url = new URL(req.url || '/', 'https://idilewa.local');
  if (url.pathname === '/api/assess-speech') {
    return { path: 'assess', searchParams: url.searchParams };
  }
  const prefix = '/api/plotweaver';
  const path = url.pathname.startsWith(prefix)
    ? url.pathname.slice(prefix.length).replace(/^\/+|\/+$/g, '')
    : '';
  return { path, searchParams: url.searchParams };
}

async function readRequestBody(req) {
  const contentLength = Number(req.headers?.['content-length'] || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return { error: { status: 413, message: 'Audio uploads must be 4 MB or smaller.' } };
  }

  if (Buffer.isBuffer(req.body)) return { body: req.body };
  if (typeof req.body === 'string') return { body: Buffer.from(req.body) };

  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > MAX_REQUEST_BYTES) {
        return { error: { status: 413, message: 'Audio uploads must be 4 MB or smaller.' } };
      }
      chunks.push(buffer);
    }
  } catch {
    return { error: { status: 400, message: 'The request body could not be read.' } };
  }
  return { body: Buffer.concat(chunks) };
}

function parseJsonBody(body) {
  try {
    const value = JSON.parse(body.toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { error: { status: 400, message: 'A JSON request body is required.' } };
    }
    return { value };
  } catch {
    return { error: { status: 400, message: 'The request body must contain valid JSON.' } };
  }
}

function validateJsonRequest(path, value) {
  if (path === 'speech') {
    if (typeof value.text !== 'string' || !value.text.trim() || value.text.length > 1_000) {
      return { status: 400, message: 'Speech text must contain 1–1,000 characters.' };
    }
    if (typeof value.language !== 'string' || !LANGUAGE_CODE_PATTERN.test(value.language)) {
      return { status: 400, message: 'Choose a supported speech language.' };
    }
    if (value.voice_id !== undefined
      && (typeof value.voice_id !== 'string' || value.voice_id.length > 120)) {
      return { status: 400, message: 'Choose a valid voice.' };
    }
    return null;
  }

  if (path === 'translations') {
    if (typeof value.text !== 'string' || !value.text.trim() || value.text.length > 2_000) {
      return { status: 400, message: 'Translation text must contain 1–2,000 characters.' };
    }
    if (typeof value.source_language !== 'string'
      || !LANGUAGE_CODE_PATTERN.test(value.source_language)
      || typeof value.target_language !== 'string'
      || !LANGUAGE_CODE_PATTERN.test(value.target_language)) {
      return { status: 400, message: 'Choose supported source and target languages.' };
    }
    return null;
  }

  return { status: 400, message: 'Unsupported Idilewa voice service request.' };
}

async function parseMultipart(body, contentType, path) {
  if (!contentType?.toLowerCase().startsWith('multipart/form-data;')) {
    return { error: { status: 400, message: 'An audio upload is required.' } };
  }

  let incoming;
  try {
    incoming = await new Request('https://idilewa.local/upload', {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body,
    }).formData();
  } catch {
    return { error: { status: 400, message: 'The audio upload is not valid multipart data.' } };
  }

  const isClone = path === 'voices' || path === 'speech/clone';
  const isAssess = path === 'assess';
  if (isClone && incoming.get('consent') !== 'yes') {
    return { error: { status: 400, message: 'Confirm that you own the voice or have permission to clone it.' } };
  }

  const file = incoming.get(isAssess ? 'audio' : path === 'speech/clone' ? 'reference_audio' : 'file')
    || (isAssess ? incoming.get('file') : null);
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_REQUEST_BYTES) {
    return { error: { status: 400, message: 'Choose an audio file no larger than 4 MB.' } };
  }
  const allowedFile = isClone
    ? /\.(wav|mp3|flac|ogg|m4a)$/i.test(file.name)
    : /\.(wav|mp3|flac|ogg|m4a|webm|mp4)$/i.test(file.name);
  if (!allowedFile) {
    return { error: { status: 400, message: isClone
      ? 'Use a WAV, MP3, FLAC, OGG, or M4A voice sample.'
      : 'Use a WAV, MP3, FLAC, OGG, M4A, MP4, or WebM recording.' } };
  }

  const language = incoming.get('language');
  if (typeof language !== 'string' || !LANGUAGE_CODE_PATTERN.test(language)) {
    return { error: { status: 400, message: 'Choose a supported audio language.' } };
  }
  if (isAssess) {
    const expected = incoming.get('expected');
    if (typeof expected !== 'string' || !expected.trim() || expected.trim().length > 300) {
      return { error: { status: 400, message: 'Send the expected phrase, up to 300 characters, with the recording.' } };
    }
  }
  if (isClone) {
    const voiceName = incoming.get('name');
    const referenceText = incoming.get('reference_text');
    if (path === 'voices' && (typeof voiceName !== 'string' || !voiceName.trim() || voiceName.length > 80)) {
      return { error: { status: 400, message: 'Enter a voice name of 80 characters or fewer.' } };
    }
    if (!['yo', 'ha', 'ig', 'pcm', 'en'].includes(language) && !referenceText?.trim()) {
      return { error: { status: 400, message: 'A transcript is required for this language.' } };
    }
  }

  const allowedFields = MULTIPART_FIELDS[path] || new Set(['file', 'language']);
  const outgoing = new FormData();
  for (const [name, value] of incoming.entries()) {
    if (!allowedFields.has(name)) continue;
    if (value instanceof File) {
      outgoing.append(name, value, value.name);
    } else {
      outgoing.append(name, value);
    }
  }
  // Plotweaver records the permission on the voice itself; the browser's
  // consent checkbox is the same promise, so it travels as rights_confirmed.
  if (isClone) outgoing.append('rights_confirmed', 'true');
  return { formData: outgoing };
}

function errorForUpstreamStatus(status) {
  if (status === 401) return 'Idilewa voice service rejected the configured account credentials.';
  if (status === 402) return 'Idilewa voice service billing or account setup is required.';
  if (status === 403) return 'The Plotweaver studio refused this request for the configured account. Check the Plotweaver dashboard, because access may have lapsed; lessons use the backup voice meanwhile.';
  if (status === 404) return 'The requested Idilewa voice or resource was not found.';
  if (status === 413) return 'The audio upload is too large for this deployment.';
  if (status === 429) return 'Idilewa reached a rate or usage limit. Try again later.';
  if (status >= 500) return 'Idilewa is temporarily unavailable. Try again later.';
  return 'Idilewa could not complete this request. Check the selected language and input.';
}


/**
 * The Ìdíléwa voice service runs on the Gemini key the chat already uses. It is
 * the safety net for the paid Plotweaver studio: a subscriber's voice, cloning
 * and transcription calls go to Plotweaver first, and this answers only when
 * Plotweaver cannot (no key, outage, exhausted quota) so a lesson never goes
 * silent.
 */
async function serveWithFallbackVoiceService({ path, body, res }) {
  if (path === 'speech') {
    const payload = typeof body === 'string' ? JSON.parse(body) : null;
    if (!payload?.text) return false;
    const result = await synthesizeSpeech({
      text: payload.text,
      language: payload.language || 'en',
      voiceName: typeof payload.voice === 'string' ? payload.voice : undefined,
    });
    res.setHeader('Content-Type', result.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Voice-Provider', 'idilewa');
    // Which model answered, so a slow or retired one can be seen from a browser.
    if (result.model) res.setHeader('X-Voice-Model', result.model);
    res.status(200).send(result.audio);
    return true;
  }

  if (path === 'transcriptions') {
    const file = body?.get?.('file');
    if (!file || typeof file.arrayBuffer !== 'function') return false;
    const language = body.get('language') || 'en';
    const result = await transcribeAudio({
      audio: Buffer.from(await file.arrayBuffer()),
      mimeType: file.type || 'audio/webm',
      language,
    });
    sendJson(res, 200, { text: result.text, model: result.model, provider: 'idilewa' });
    return true;
  }

  return false;
}

function acousticFromField(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > 20_000) return null;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const numbers = (input, limit, min, max) => (Array.isArray(input)
    ? input
      .map(Number)
      .filter((entry) => Number.isFinite(entry) && entry >= min && entry <= max)
      .slice(0, limit)
    : []);
  return {
    durationMs: Math.max(0, Number(value.durationMs) || 0),
    voicedRatio: Math.min(1, Math.max(0, Number(value.voicedRatio) || 0)),
    averageRms: Math.max(0, Number(value.averageRms) || 0),
    peakRms: Math.max(0, Number(value.peakRms) || 0),
    pitchSamples: numbers(value.pitchSamples, 500, 50, 1_200),
  };
}

function transcriptionTextFrom(payload) {
  const candidates = [
    payload?.text,
    payload?.transcript,
    payload?.transcription,
    payload?.data?.text,
    payload?.result?.text,
    payload?.segments?.[0]?.text,
  ];
  const text = candidates.find((entry) => typeof entry === 'string' && entry.trim());
  return text ? text.trim() : '';
}

/**
 * One recording in, three facts out. Plotweaver transcribes first because the
 * subscription pays for its STORM model; the Ìdíléwa backup only answers when
 * the studio cannot. A silent clip is a valid result, not a provider failure,
 * so it still reaches the assessment as "no speech".
 */
async function serveAssessment({ req, body, apiKey, searchParams, res }) {
  const file = body.get('audio') || body.get('file');
  const expected = String(body.get('expected') || '').trim();
  const language = normalizeLanguageCode(String(body.get('language') || 'en'));
  const lessonId = String(body.get('lessonId') || '').slice(0, 40) || null;
  const lessonKey = String(body.get('lessonKey') || '').trim().slice(0, 120);
  const translation = String(body.get('translation') || '').trim().slice(0, 500);
  const acoustic = acousticFromField(body.get('acoustic'));
  const audio = Buffer.from(await file.arrayBuffer());
  const mimeType = file.type || 'audio/webm';
  const filename = String(file.name || 'practice.webm').slice(0, 80);

  let recognised = '';
  let provider = '';
  let upstreamFailure = null;
  let studioAnswered = false;

  if (apiKey) {
    const form = new FormData();
    form.append('file', new File([audio], filename, { type: mimeType }), filename);
    form.append('language', language);
    const upstream = await callUpstream({
      path: 'transcriptions',
      method: 'POST',
      apiKey,
      body: form,
      contentType: '',
      searchParams,
    });
    rememberStudioCall(apiKey, upstream);
    if (upstream.ok) {
      studioAnswered = true;
      recognised = transcriptionTextFrom(upstream.json);
      provider = 'plotweaver';
    } else {
      upstreamFailure = upstream;
    }
  }

  // A 200 with no words is a silent clip, not a reason to try another provider.
  if (!studioAnswered) {
    try {
      const fallback = await transcribeAudio({ audio, mimeType, language });
      recognised = fallback.text;
      provider = 'idilewa';
    } catch (error) {
      if (error?.statusCode !== 422) {
        if (upstreamFailure) {
          const failure = sendCombinedFailure(upstreamFailure, error, res);
          return failure;
        }
        throw error;
      }
      provider = provider || 'idilewa';
    }
  }

  const grade = (text, resultProvider) => {
    const graded = assessPronunciation({
      expected,
      recognised: text,
      language,
      acoustic,
      lessonId,
      translation,
    });
    graded.provider = resultProvider;
    return graded;
  };

  let result = grade(recognised, provider);
  // STORM can drop or reshape a short Yorùbá word. When its transcript does not
  // line up, ask the Gemini audio model once and keep the transcript that
  // actually matches. A different word still fails; only a real match passes.
  if (recognised && result.wordAccuracy < 85) {
    try {
      const backup = await transcribeAudio({ audio, mimeType, language });
      if (backup?.text) {
        const backupResult = grade(backup.text, 'idilewa');
        if (backupResult.wordAccuracy >= 80 && backupResult.wordAccuracy > result.wordAccuracy + 10) {
          console.info('[assess] The backup transcription matched the target better.', {
            from: result.wordAccuracy,
            to: backupResult.wordAccuracy,
          });
          result = backupResult;
          provider = 'idilewa';
        }
      }
    } catch {
      // The first transcript still stands when the backup is unavailable.
    }
  }
  if (result.status === 'passed') {
    const award = await awardSpeechXp({
      req,
      lessonId: lessonKey || result.lessonId,
      score: result.overall,
      language: result.language,
      points: result.xpAwarded,
    });
    result.xpAwarded = award.awarded;
    result.xpTotal = award.total;
    result.xpNote = award.note;
  }
  if (!result.translation && language !== 'en') {
    try {
      const translated = await translateWithBackup({
        text: expected,
        sourceLanguage: language,
        targetLanguage: 'en',
      });
      result.translation = translated.translatedText;
    } catch {
      // A translation is a bonus; the scorecard still shows the target phrase.
    }
  }
  return sendJson(res, 200, result, {
    'Cache-Control': 'no-store',
    ...(provider ? { 'X-Voice-Provider': provider } : {}),
  });
}

function upstreamUrlFor(path, searchParams) {
  const upstreamUrl = new URL(`${PLOTWEAVER_BASE_URL}/${path}`);
  if (path === 'languages') {
    const service = searchParams.get('service');
    if (service) upstreamUrl.searchParams.set('service', service);
  }
  if (path === 'voices') {
    for (const name of ['language', 'type']) {
      const value = searchParams.get(name);
      if (value) upstreamUrl.searchParams.set(name, value);
    }
  }
  return upstreamUrl;
}

let languageDefaults = { at: 0, byLanguage: new Map() };

// The provider default for Yorùbá, aderonke, renders the final high of
// "Ẹ káàsán" too low for the tone checker. Folake keeps a measurable rise on
// the phrases used to verify the assessment engine.
const LANGUAGE_VOICE_OVERRIDES = Object.freeze({ yo: 'folake' });

/**
 * The voice Plotweaver recommends for a language. Speech without a voice_id is
 * read by the account default, which is an English voice, so a Yorùbá phrase
 * came back sounding like English read by a stranger.
 */
async function defaultVoiceIdFor(language, apiKey) {
  if (!language) return '';
  if (Date.now() - languageDefaults.at > 10 * 60 * 1000) {
    try {
      const response = await fetch(`${PLOTWEAVER_BASE_URL}/languages`, {
        headers: { Accept: 'application/json', ...(apiKey ? { 'X-API-Key': apiKey } : {}) },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return '';
      const list = await response.json();
      if (!Array.isArray(list)) return '';
      const byLanguage = new Map();
      for (const entry of list) {
        if (typeof entry?.code === 'string' && typeof entry?.default_voice_id === 'string') {
          byLanguage.set(entry.code, entry.default_voice_id);
        }
      }
      languageDefaults = { at: Date.now(), byLanguage };
    } catch {
      return '';
    }
  }
  return LANGUAGE_VOICE_OVERRIDES[language]
    || languageDefaults.byLanguage.get(language)
    || '';
}

let voiceCatalog = { at: 0, byLanguage: new Map() };
const REFERENCE_VOICE_PREFERENCE = ['ayomide', 'folake', 'aderonke', 'abiola'];

/** Built-in voices that actually speak a tonal language, best first. */
async function nativeVoiceIdsFor(language, apiKey) {
  if (!language || !apiKey) return [];
  if (Date.now() - voiceCatalog.at > 10 * 60 * 1000) {
    voiceCatalog = { at: Date.now(), byLanguage: new Map() };
  }
  if (voiceCatalog.byLanguage.has(language)) return voiceCatalog.byLanguage.get(language);
  try {
    const url = new URL(`${PLOTWEAVER_BASE_URL}/voices`);
    url.searchParams.set('language', language);
    url.searchParams.set('type', 'builtin');
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'X-API-Key': apiKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return [];
    const list = await response.json();
    if (!Array.isArray(list)) return [];
    const ids = list
      .filter((voice) => typeof voice?.voice_id === 'string' && voice.voice_id)
      .filter((voice) => {
        if (voice.is_native === false) return false;
        const native = Array.isArray(voice.native_languages) ? voice.native_languages : [];
        if (native.length) return native.includes(language);
        return Array.isArray(voice.languages) && voice.languages.includes(language);
      })
      .map((voice) => voice.voice_id);
    ids.sort((a, b) => {
      const first = REFERENCE_VOICE_PREFERENCE.indexOf(a);
      const second = REFERENCE_VOICE_PREFERENCE.indexOf(b);
      return (first < 0 ? 99 : first) - (second < 0 ? 99 : second);
    });
    voiceCatalog.byLanguage.set(language, ids);
    return ids;
  } catch {
    return [];
  }
}

/**
 * What the studio's own recogniser hears in a short reference clip. It is the
 * same recogniser the learner is graded with, so a dropped consonant is caught
 * before the clip reaches a lesson.
 */
async function transcribeReferenceAudio({ audio, language, apiKey }) {
  if (!Buffer.isBuffer(audio) || !audio.length || !apiKey) return '';
  const form = new FormData();
  form.append('file', new File([audio], 'reference.wav', { type: 'audio/wav' }), 'reference.wav');
  form.append('language', language);
  const result = await callUpstream({
    path: 'transcriptions',
    method: 'POST',
    apiKey,
    body: form,
    contentType: '',
    searchParams: new URLSearchParams(),
  });
  rememberStudioCall(apiKey, result);
  return result.ok ? transcriptionTextFrom(result.json) : '';
}

function isShortReference(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  return words.length <= 2 && String(text).length <= 24;
}

export async function improveToneReference({ upstream, apiKey, language, text, body }) {
  if (!isTonalLanguage(language) || !text || text.length > 80) return null;
  const checkWords = isShortReference(text);
  const grade = async (result) => {
    const transcript = checkWords
      ? await transcribeReferenceAudio({ audio: result.audio, language, apiKey })
      : text;
    const scored = scoreReference({
      audio: result.audio,
      text,
      language,
      recognised: transcript || '',
    });
    return scored ? { ...scored, wordAccuracy: checkWords ? scored.wordAccuracy : 100 } : null;
  };
  const combined = (score) => (Number.isFinite(score?.score) ? score.score : 0) * 0.6
    + (Number.isFinite(score?.wordAccuracy) ? score.wordAccuracy : 0) * 0.4;

  const current = await grade(upstream);
  const currentVoice = upstream.headers?.get?.('x-voice') || '';
  if (current?.score >= REFERENCE_TONE_MIN && current.wordAccuracy >= REFERENCE_WORD_MIN) {
    rememberReferenceVoice(language, text, currentVoice);
    return null;
  }

  // A clip with no readable contour still deserves a different voice: another
  // voice may produce a trace the checker can score. The same is true when the
  // clip has the right contour but the word itself was dropped by the voice.
  let best = { result: upstream, score: current, voice: currentVoice };
  const candidates = await nativeVoiceIdsFor(language, apiKey);
  for (const voiceId of candidates.filter((id) => id !== currentVoice).slice(0, 2)) {
    let attemptBody;
    try {
      attemptBody = JSON.stringify({ ...JSON.parse(body), voice_id: voiceId });
    } catch {
      break;
    }
    const attempt = await callUpstream({
      path: 'speech',
      method: 'POST',
      apiKey,
      body: attemptBody,
      contentType: 'application/json',
      searchParams: new URLSearchParams(),
    });
    if (!attempt.ok || !attempt.audio) continue;
    const scored = await grade(attempt);
    if (!scored) continue;
    if (combined(scored) > combined(best.score)) best = { result: attempt, score: scored, voice: voiceId };
    if (scored.score >= REFERENCE_TONE_MIN && scored.wordAccuracy >= REFERENCE_WORD_MIN) break;
  }

  if (best.result === upstream) {
    // Keep the best available voice even when it is imperfect. Otherwise every
    // Listen for that phrase repeats two transcriptions and two extra voices.
    if (best.score) rememberReferenceVoice(language, text, currentVoice);
    return null;
  }
  rememberReferenceVoice(language, text, best.voice);
  console.info('[plotweaver] Chose a tone-consistent reference voice.', {
    language,
    from: currentVoice,
    to: best.voice,
    score: best.score?.score ?? null,
    words: best.score?.wordAccuracy ?? null,
  });
  return best.result;
}

function jsonField(body, field) {
  if (typeof body !== 'string') return '';
  try {
    const value = JSON.parse(body);
    return typeof value?.[field] === 'string' ? value[field].trim() : '';
  } catch {
    return '';
  }
}

/** Add a default voice only when the caller did not name one. */
function withVoiceForLanguage(body, voiceId) {
  if (!voiceId || typeof body !== 'string') return body;
  try {
    const value = JSON.parse(body);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return body;
    if (typeof value.voice_id === 'string' && value.voice_id.trim()) return body;
    return JSON.stringify({ ...value, voice_id: voiceId });
  } catch {
    return body;
  }
}

/**
 * One Plotweaver call. Resolves to `{ ok: true, status, contentType, audio, json }`
 * or `{ ok: false, status, retryAfter }` so the caller can decide between
 * reporting the failure and falling back.
 */
async function callUpstream({ path, method, apiKey, body, contentType, searchParams }) {
  const headers = { Accept: 'application/json' };
  if (apiKey) headers['X-API-Key'] = apiKey;
  if (contentType && !(body instanceof FormData)) headers['Content-Type'] = contentType;
  const options = { method, headers, signal: AbortSignal.timeout(55_000) };
  if (body !== undefined) options.body = body;

  const url = upstreamUrlFor(path, searchParams);
  let upstream;
  try {
    upstream = await fetch(url, options);
  } catch (error) {
    console.error('[plotweaver] Upstream request failed.', {
      url: String(url),
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    return { ok: false, status: 502, url: String(url) };
  }

  if (!upstream.ok) {
    // Plotweaver explains gated plans and rejected keys in the body; keep it so
    // the owner sees the real reason instead of a generic message.
    let detail = '';
    try {
      detail = (await upstream.text()).slice(0, 400);
    } catch {
      detail = '';
    }
    console.error('[plotweaver] Upstream rejected a request.', {
      path,
      url: String(url),
      upstreamStatus: upstream.status,
      upstreamDetail: detail,
    });
    return {
      ok: false,
      status: upstream.status,
      url: String(url),
      retryAfter: upstream.headers.get('retry-after') || '',
      detail,
    };
  }

  const responseType = upstream.headers.get('content-type') || '';
  if (responseType.startsWith('audio/')) {
    return {
      ok: true,
      status: upstream.status,
      url: String(url),
      contentType: responseType,
      audio: Buffer.from(await upstream.arrayBuffer()),
      headers: upstream.headers,
    };
  }

  let json;
  try {
    json = await upstream.json();
  } catch {
    return { ok: false, status: 502, url: String(url), invalidResponse: true };
  }
  return { ok: true, status: upstream.status, url: String(url), json };
}

let lastStudioCall = { at: 0, fingerprint: '', ok: null, reason: 'unknown', status: null, detail: '' };

/** Why the studio refused, in the words the owner needs to act on. */
function studioRefusalReason(result) {
  const detail = String(result?.detail || '');
  if (/access_expired|access period/i.test(detail)) return 'access_expired';
  if ([401, 402, 403].includes(result?.status)) return 'refused';
  if (result?.status === 429) return 'quota';
  if (Number(result?.status) >= 500) return 'unreachable';
  return 'rejected';
}

/**
 * Account-level refusals hit every voice, every language and every route, so a
 * caller's named voice cannot be honoured by anyone. Transient errors are not in
 * this set: a busy studio must not silently change whose voice a child hears.
 */
function isAccountLevelRefusal(result) {
  if (!result) return false;
  return ['access_expired', 'refused'].includes(studioRefusalReason(result));
}

/** Tests run several deployments in one process; each starts with no history. */
export function resetStudioMemory() {
  lastStudioCall = { at: 0, fingerprint: '', ok: null, reason: 'unknown', status: null, detail: '' };
}

function rememberStudioCall(apiKey, result) {
  lastStudioCall = {
    at: Date.now(),
    fingerprint: keyFingerprint(apiKey),
    ok: result?.ok === true,
    reason: result?.ok === true ? 'ok' : studioRefusalReason(result),
    status: Number.isInteger(result?.status) ? result.status : null,
    detail: String(result?.detail || '').slice(0, 200),
  };
}

function sendUpstreamResult(result, res, provider) {
  if (result.audio) {
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Voice-Provider', provider);
    for (const name of ['x-model', 'x-voice', 'x-language', 'x-request-id']) {
      const value = result.headers?.get?.(name);
      if (value) res.setHeader(name, value);
    }
    return res.status(result.status).send(result.audio);
  }
  if (provider) res.setHeader('X-Voice-Provider', provider);
  return sendJson(res, result.status, result.json);
}

// Only account-level refusals travel to the browser: they explain a plan or key
// problem the owner can fix. Transient and validation errors stay in the logs.
const EXPLAINED_STATUSES = new Set([401, 402, 403]);

function providerMessageFrom(detail, status) {
  if (!detail || !EXPLAINED_STATUSES.has(status)) return '';
  try {
    const parsed = JSON.parse(detail);
    const message = parsed?.detail ?? parsed?.message ?? parsed?.error;
    if (typeof message === 'string') return message.slice(0, 300);
    // Plotweaver nests the reason: { detail: { code, message } }.
    if (message && typeof message === 'object') {
      const nested = message.message ?? message.error ?? message.detail;
      if (typeof nested === 'string') return nested.slice(0, 300);
    }
    return '';
  } catch {
    return detail.slice(0, 300);
  }
}

function sendUpstreamFailure(result, res) {
  const providerMessage = providerMessageFrom(result.detail, result.status);
  return sendJson(res, result.status, {
    error: result.invalidResponse
      ? 'Idilewa voice service returned an invalid response.'
      : errorForUpstreamStatus(result.status),
    provider: 'plotweaver',
    providerStatus: result.status,
    ...(result.url ? { url: result.url } : {}),
    ...(providerMessage ? { providerMessage } : {}),
  }, {
    ...(result.retryAfter ? { 'Retry-After': result.retryAfter } : {}),
  });
}

/**
 * Both providers refused. Naming only Plotweaver hides a broken backup, and
 * naming only the backup hides the plan problem, so the reply carries both.
 */
function sendCombinedFailure(result, backupError, res) {
  const providerMessage = providerMessageFrom(result.detail, result.status);
  const backupMessage = backupError instanceof Error
    ? backupError.message
    : 'The backup voice service could not complete this request.';
  return sendJson(res, result.status, {
    error: `${errorForUpstreamStatus(result.status)} The Ìdíléwa backup voice also failed: ${backupMessage}`,
    provider: 'plotweaver',
    providerStatus: result.status,
    ...(result.url ? { url: result.url } : {}),
    ...(providerMessage ? { providerMessage } : {}),
    backup: {
      provider: 'idilewa',
      status: Number.isInteger(backupError?.statusCode) ? backupError.statusCode : null,
      ...(backupError?.url ? { url: backupError.url } : {}),
      message: backupMessage,
    },
  }, {
    ...(result.retryAfter ? { 'Retry-After': result.retryAfter } : {}),
  });
}

async function proxyRequest({ path, method, apiKey, body, contentType, searchParams, res }) {
  const result = await callUpstream({ path, method, apiKey, body, contentType, searchParams });
  rememberStudioCall(apiKey, result);
  return result.ok
    ? sendUpstreamResult(result, res, path === 'speech' ? 'plotweaver' : '')
    : sendUpstreamFailure(result, res);
}

function hasFallbackVoiceService() {
  try {
    return Boolean(getGeminiConfig(process.env).apiKey);
  } catch {
    return false;
  }
}

/**
 * A caller that names a voice wants that voice. Falling back to another
 * provider would speak in the wrong voice, so the error is reported instead.
 */
function requestedVoiceId(body) {
  if (typeof body !== 'string') return '';
  try {
    const value = JSON.parse(body);
    return typeof value?.voice_id === 'string' ? value.voice_id.trim() : '';
  } catch {
    return '';
  }
}


/**
 * Every address this proxy calls, so an owner can paste the exact URL into a
 * terminal instead of guessing which route failed.
 */
function serviceMap() {
  return {
    languages: { method: 'GET', url: `${PLOTWEAVER_BASE_URL}/languages` },
    voices: { method: 'GET', url: `${PLOTWEAVER_BASE_URL}/voices` },
    speech: { method: 'POST', url: `${PLOTWEAVER_BASE_URL}/speech` },
    transcriptions: { method: 'POST', url: `${PLOTWEAVER_BASE_URL}/transcriptions` },
    translations: { method: 'POST', url: `${PLOTWEAVER_BASE_URL}/translations` },
  };
}

function keyFingerprint(apiKey) {
  if (!apiKey) return '';
  return createHash('sha256').update(apiKey).digest('hex').slice(0, 10);
}

function keySource() {
  if (process.env.PLOTWEAVER_API_KEY?.trim()) return 'PLOTWEAVER_API_KEY';
  if (process.env.Idilewa?.trim()) return 'Idilewa';
  return '';
}

async function probeService(name, apiKey) {
  const entry = serviceMap()[name];
  const headers = { Accept: 'application/json', ...(apiKey ? { 'X-API-Key': apiKey } : {}) };
  const options = { method: entry.method, headers, signal: AbortSignal.timeout(20_000) };
  if (entry.method === 'POST') {
    headers['Content-Type'] = 'application/json';
    options.body = name === 'translations'
      ? JSON.stringify({ text: 'good morning', source_language: 'en', target_language: 'yo' })
      : JSON.stringify({ text: 'Ẹ káàárọ̀', language: 'yo' });
  }
  try {
    const response = await fetch(entry.url, options);
    let detail = '';
    if (!response.ok) {
      try {
        detail = (await response.text()).slice(0, 300);
      } catch {
        detail = '';
      }
    }
    return {
      url: entry.url,
      method: entry.method,
      status: response.status,
      ok: response.ok,
      contentType: response.headers.get('content-type') || '',
      ...(detail ? { detail } : {}),
    };
  } catch (error) {
    return {
      url: entry.url,
      method: entry.method,
      status: null,
      ok: false,
      detail: error instanceof Error ? error.message : 'The request could not be made.',
    };
  }
}

/**
 * Which speech models the backup key can actually reach. A retired model name
 * answers nothing at all, and a phrase then waits out its timeout, so the owner
 * needs the list rather than a guess.
 */
async function probeBackupModels(config) {
  const url = `${String(config.baseUrl || '').replace(/\/+$/, '')}/models?pageSize=200`;
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'x-goog-api-key': config.apiKey },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return { url, ok: false, status: response.status };
    const payload = await response.json();
    const names = Array.isArray(payload?.models)
      ? payload.models
        .map((entry) => String(entry?.name || '').replace(/^models\//, ''))
        .filter((name) => /tts|audio/i.test(name))
      : [];
    return {
      url,
      ok: true,
      status: response.status,
      configured: config.ttsModel,
      configuredAvailable: names.includes(config.ttsModel),
      ttsModels: names.slice(0, 25),
    };
  } catch (error) {
    return {
      url,
      ok: false,
      status: null,
      detail: error instanceof Error ? error.message : 'The model list could not be read.',
    };
  }
}

async function buildDiagnostics({ probe }) {
  const apiKey = getApiKey();
  const services = serviceMap();
  let backup = { configured: false, ttsModel: '', textModel: '' };
  let ai = { provider: '', model: '', fallbacks: [] };
  try {
    const { describeAiProviderChain } = await import('../../src/server/aiConversation.js');
    ai = describeAiProviderChain(process.env);
  } catch {
    // No chat provider configured.
  }
  try {
    const { voiceConfig } = await import('../../src/server/voiceService.js');
    const config = voiceConfig(process.env);
    backup = { configured: Boolean(config.apiKey), ttsModel: config.ttsModel, textModel: config.audioModel };
  } catch {
    // No Gemini key configured for the backup voice.
  }

  const payload = {
    baseUrl: PLOTWEAVER_BASE_URL,
    key: {
      configured: Boolean(apiKey),
      source: keySource(),
      length: apiKey ? apiKey.length : 0,
      fingerprint: keyFingerprint(apiKey),
    },
    backup: {
      provider: 'idilewa',
      configured: backup.configured,
      ttsModel: backup.ttsModel,
      textModel: backup.textModel,
    },
    // Chat is a separate provider chain; a dead chat is not a dead studio.
    ai,
    services,
    ...(probe ? { probes: {} } : {}),
  };
  if (!probe) return payload;

  if (backup.configured) {
    try {
      const { voiceConfig } = await import('../../src/server/voiceService.js');
      payload.backup.models = await probeBackupModels(voiceConfig(process.env));
    } catch {
      payload.backup.models = { ok: false, status: null, detail: 'The backup voice is not configured.' };
    }
  }

  const names = ['languages', 'voices', 'translations', 'speech'];
  const results = await Promise.allSettled(names.map((name) => probeService(name, apiKey)));
  results.forEach((result, index) => {
    payload.probes[names[index]] = result.status === 'fulfilled'
      ? result.value
      : { url: services[names[index]].url, ok: false, status: null, detail: 'The probe could not run.' };
  });
  payload.probes.transcriptions = {
    url: services.transcriptions.url,
    method: 'POST',
    ok: null,
    status: null,
    detail: 'Needs a recording, so this one is proven by the Speech To Text tool instead of a probe.',
  };
  payload.verdict = studioVerdict({ apiKey, probes: payload.probes });
  return payload;
}

/**
 * One sentence that answers "is the studio voice working, and if not, whose job
 * is it?". Guessing here costs a tutor a whole lesson, so the answer comes from
 * what Plotweaver actually returned.
 */
function studioVerdict({ apiKey, probes = {} }) {
  if (!apiKey) {
    return {
      code: 'no_key',
      message: 'No PLOTWEAVER_API_KEY is set on this deployment, so the studio voice cannot answer and lessons use the backup voice.',
    };
  }
  const refused = ['speech', 'translations']
    .map((name) => probes[name])
    .filter((entry) => entry && entry.ok === false);
  if (!refused.length) {
    return { code: 'ok', message: 'Plotweaver answered every studio call.' };
  }
  const detail = refused.map((entry) => String(entry.detail || '')).join(' ');
  const status = refused[0].status;
  if (/access_expired|access period/i.test(detail)) {
    return {
      code: 'access_expired',
      message: 'Plotweaver ended this account’s access period. Renew the plan, then update PLOTWEAVER_API_KEY in Vercel and redeploy. Until then lesson audio is the backup voice.',
      renewUrl: 'https://app.plotweaver.app',
      status,
    };
  }
  if (status === 401 || status === 403) {
    return {
      code: 'refused',
      message: 'Plotweaver refused this key. Check the key and the account’s products in the dashboard, then update PLOTWEAVER_API_KEY.',
      renewUrl: 'https://app.plotweaver.app',
      status,
    };
  }
  return {
    code: 'unreachable',
    message: 'Plotweaver could not be reached from this deployment. Try the probe again before changing the key.',
    status,
  };
}

export default async function handler(req, res) {
  if (!applyCors(req, res)) {
    return sendJson(res, 403, { error: 'This origin is not allowed to use the Idilewa voice service.' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  const guard = await guardApiRequest(req, res, {
    methods: ['GET', 'POST'],
    scope: 'plotweaver',
    limit: 60,
    windowSeconds: 60,
    // Recordings and voice-clone samples are the point of this endpoint, so the
    // guard allows the same 4 MB the route itself accepts.
    maxBodyBytes: MAX_REQUEST_BYTES,
    skipOriginCheck: true,
  });
  if (guard === undefined) return undefined;

  const { path, searchParams } = getRoute(req);
  const supportedRoute = path === 'languages'
    || path === 'status'
    || path === 'diagnostics'
    || path === 'voices'
    || path === 'speech'
    || path === 'speech/clone'
    || path === 'transcriptions'
    || path === 'translations'
    || path === 'assess';
  if (!supportedRoute) return sendJson(res, 404, { error: 'Idilewa voice service resource not found.' });

  const allowedMethods = path === 'languages' || path === 'status' || path === 'diagnostics'
    ? ['GET']
    : path === 'voices'
      ? ['GET', 'POST']
      : ['POST'];
  if (!allowedMethods.includes(req.method)) {
    res.setHeader('Allow', allowedMethods.join(', '));
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  // Listening to a voice and transcribing a child's speech are voice practice,
  // so they draw on the daily credits. Listing languages and voices is free.
  if (path === 'speech' || path === 'transcriptions' || path === 'translations' || path === 'assess') {
    if (await chargeAndRespond(req, res, 'voice', sendJson)) return undefined;
  }

  if (path === 'status') {
    const apiKey = getApiKey();
    // A key on its own proves nothing: Plotweaver answers metadata routes even
    // when the account's access period has ended. The last real call is the only
    // evidence worth showing, and it costs nothing to report.
    const observed = lastStudioCall.fingerprint === keyFingerprint(apiKey) ? lastStudioCall : null;
    return sendJson(res, 200, {
      studioVoice: Boolean(apiKey),
      studioVerified: observed ? (observed.ok ? 'ok' : 'blocked') : 'unknown',
      studioReason: observed ? observed.reason : 'unknown',
      ...(observed?.at ? { studioCheckedAt: new Date(observed.at).toISOString() } : {}),
      fallbackVoice: hasFallbackVoiceService(),
      voiceCloning: Boolean(apiKey) && !(observed && isAccountLevelRefusal(observed)),
      transcription: Boolean(apiKey) || hasFallbackVoiceService(),
      translation: Boolean(apiKey) || hasFallbackVoiceService(),
      urls: serviceMap(),
    }, { 'Cache-Control': 'no-store' });
  }

  // The owner's debugging view: which key variable answered, and — with
  // ?probe=1 — what each exact upstream URL says right now. Same-origin only,
  // because it reports account state and never a key value.
  if (path === 'diagnostics') {
    if (!isSameOrigin(req)) {
      return sendJson(res, 403, { error: 'Open diagnostics from the Idilewa site itself.' });
    }
    const diagnostics = await buildDiagnostics({ probe: searchParams.get('probe') === '1' });
    return sendJson(res, 200, diagnostics, { 'Cache-Control': 'no-store' });
  }

  // Speech and transcription still work on the fallback key alone, so only the
  // studio-only routes insist on Plotweaver credentials here.
  const requiresKey = !['languages', 'status', 'speech', 'transcriptions', 'assess'].includes(path);
  const apiKey = getApiKey();
  if (requiresKey && !apiKey) {
    return sendJson(res, 503, { error: 'Idilewa voice service is not configured on this deployment.' });
  }

  let body;
  let contentType = req.headers?.['content-type'] || '';
  if (req.method === 'POST') {
    const read = await readRequestBody(req);
    if (read.error) return sendJson(res, read.error.status, { error: read.error.message });

    if (path === 'transcriptions' || path === 'voices' || path === 'speech/clone' || path === 'assess') {
      const parsed = await parseMultipart(read.body, contentType, path);
      if (parsed.error) return sendJson(res, parsed.error.status, { error: parsed.error.message });
      body = parsed.formData;
      contentType = '';
    } else {
      if (!contentType.toLowerCase().includes('application/json')) {
        return sendJson(res, 400, { error: 'Send a JSON request body.' });
      }
      const parsed = parseJsonBody(read.body);
      if (parsed.error) return sendJson(res, parsed.error.status, { error: parsed.error.message });
      const invalid = validateJsonRequest(path, parsed.value);
      if (invalid) return sendJson(res, invalid.status, { error: invalid.message });
      body = JSON.stringify(parsed.value);
    }
  }

  if (req.method === 'GET' && path === 'voices') {
    const language = searchParams.get('language');
    const type = searchParams.get('type');
    if (language && !LANGUAGE_CODE_PATTERN.test(language)) {
      return sendJson(res, 400, { error: 'Choose a valid voice language.' });
    }
    if (type && !['builtin', 'cloned'].includes(type)) {
      return sendJson(res, 400, { error: 'Choose built-in or cloned voices.' });
    }
  }

  if (req.method === 'POST' && path === 'assess') {
    try {
      return await serveAssessment({ req, body, apiKey, searchParams, res });
    } catch (error) {
      const status = Number.isInteger(error?.statusCode) ? error.statusCode : 503;
      console.error('[assess] Pronunciation check failed.', {
        url: typeof error?.url === 'string' ? error.url : '',
        errorType: error instanceof Error ? error.name : 'UnknownError',
      });
      return sendJson(res, status, {
        error: error?.code === 'AI_PROVIDER_NOT_CONFIGURED'
          ? 'The pronunciation check is not configured on this deployment. Add PLOTWEAVER_API_KEY or GEMINI_API_KEY.'
          : error instanceof Error
            ? error.message
            : 'The pronunciation check could not complete this recording.',
        ...(typeof error?.url === 'string' && error.url ? { url: error.url } : {}),
      });
    }
  }

  // The paid Plotweaver studio answers first: studio voices, voice cloning and
  // STORM transcription are what the subscription buys. The Ìdíléwa voice service
  // on the chat key takes over only when Plotweaver cannot answer.
  if (req.method === 'POST' && (path === 'speech' || path === 'transcriptions')) {
    // A voice the caller named is a promise about whose voice the learner
    // hears, so it is never swapped for another provider behind their back.
    const callerVoice = path === 'speech' ? requestedVoiceId(body) : '';
    const speechLanguage = path === 'speech' ? jsonField(body, 'language') : '';
    const speechText = path === 'speech' ? jsonField(body, 'text') : '';
    const verifyTone = path === 'speech' && searchParams.get('tone') === '1';
    let upstreamBody = body;
    let cachedVoice = '';
    if (path === 'speech' && !callerVoice) {
      cachedVoice = cachedReferenceVoice(speechLanguage, speechText)
        || referenceVoiceOverride(speechLanguage, speechText);
      const selectedVoice = cachedVoice || await defaultVoiceIdFor(speechLanguage, apiKey);
      upstreamBody = withVoiceForLanguage(body, selectedVoice);
    }

    let upstreamFailure = null;
    if (apiKey) {
      let upstream = await callUpstream({
        path,
        method: req.method,
        apiKey,
        body: upstreamBody,
        contentType,
        searchParams,
      });
      rememberStudioCall(apiKey, upstream);
      if (upstream.ok && path === 'speech' && !callerVoice && verifyTone && !cachedVoice) {
        upstream = await improveToneReference({
          upstream,
          apiKey,
          language: speechLanguage,
          text: speechText,
          body: upstreamBody,
        }) || upstream;
      }
      if (upstream.ok) return sendUpstreamResult(upstream, res, 'plotweaver');
      upstreamFailure = upstream;
    }

    // A named voice is a promise, but an expired account cannot keep it for any
    // voice. Silence teaches nothing, so the backup speaks and says so.
    const keepRequestedVoice = Boolean(callerVoice) && !isAccountLevelRefusal(upstreamFailure);
    if (!keepRequestedVoice && hasFallbackVoiceService()) {
      try {
        const served = await serveWithFallbackVoiceService({ path, body, res });
        if (served) return undefined;
      } catch (error) {
        console.error('[plotweaver] The fallback voice service could not answer.', {
          path,
          url: typeof error?.url === 'string' ? error.url : '',
          errorType: error instanceof Error ? error.name : 'UnknownError',
        });
        if (upstreamFailure) return sendCombinedFailure(upstreamFailure, error, res);
        return sendJson(res, 503, {
          error: error instanceof Error
            ? error.message
            : 'The Idilewa voice service could not complete this request.',
          provider: 'idilewa',
          ...(typeof error?.url === 'string' && error.url ? { url: error.url } : {}),
        });
      }
    }

    if (upstreamFailure) return sendUpstreamFailure(upstreamFailure, res);
    return sendJson(res, 503, {
      error: 'The Idilewa voice service is not configured on this deployment. Add PLOTWEAVER_API_KEY or GEMINI_API_KEY.',
    });
  }

  return proxyRequest({
    path,
    method: req.method,
    apiKey,
    body,
    contentType,
    searchParams,
    res,
  });
}
