import { guardApiRequest, isSameOrigin } from '../../src/server/requestGuard.js';
import { chargeAndRespond } from '../../src/server/learningCredits.js';
import { getGeminiConfig } from '../../src/server/aiConversation.js';
import { synthesizeSpeech, transcribeAudio } from '../../src/server/voiceService.js';
const PLOTWEAVER_BASE_URL = 'https://api.plotweaver.app/v1';
const MAX_REQUEST_BYTES = 4 * 1024 * 1024;
const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i;
// Only the fields each Plotweaver endpoint documents travel upstream.
const MULTIPART_FIELDS = {
  voices: new Set(['name', 'description', 'language', 'reference_text', 'start_s', 'end_s', 'consent_prompt_id', 'file']),
  'speech/clone': new Set(['text', 'language', 'reference_text', 'model', 'fast', 'normalize', 'reference_audio']),
  transcriptions: new Set(['language', 'timestamps', 'response_format', 'keyterms', 'domain', 'format', 'file']),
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
  if (isClone && incoming.get('consent') !== 'yes') {
    return { error: { status: 400, message: 'Confirm that you own the voice or have permission to clone it.' } };
  }

  const file = incoming.get(path === 'speech/clone' ? 'reference_audio' : 'file');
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
  if (status === 403) return 'The Plotweaver voice studio is not enabled for this account. Turn it on in the Plotweaver dashboard; lessons use the backup voice meanwhile.';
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

  let upstream;
  try {
    upstream = await fetch(upstreamUrlFor(path, searchParams), options);
  } catch (error) {
    console.error('[plotweaver] Upstream request failed.', {
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    return { ok: false, status: 502 };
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
      upstreamStatus: upstream.status,
      upstreamDetail: detail,
    });
    return {
      ok: false,
      status: upstream.status,
      retryAfter: upstream.headers.get('retry-after') || '',
      detail,
    };
  }

  const responseType = upstream.headers.get('content-type') || '';
  if (responseType.startsWith('audio/')) {
    return {
      ok: true,
      status: upstream.status,
      contentType: responseType,
      audio: Buffer.from(await upstream.arrayBuffer()),
      headers: upstream.headers,
    };
  }

  let json;
  try {
    json = await upstream.json();
  } catch {
    return { ok: false, status: 502, invalidResponse: true };
  }
  return { ok: true, status: upstream.status, json };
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
    return typeof message === 'string' ? message.slice(0, 300) : '';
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
    providerStatus: result.status,
    ...(providerMessage ? { providerMessage } : {}),
  }, {
    ...(result.retryAfter ? { 'Retry-After': result.retryAfter } : {}),
  });
}

async function proxyRequest({ path, method, apiKey, body, contentType, searchParams, res }) {
  const result = await callUpstream({ path, method, apiKey, body, contentType, searchParams });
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
    || path === 'voices'
    || path === 'speech'
    || path === 'speech/clone'
    || path === 'transcriptions'
    || path === 'translations';
  if (!supportedRoute) return sendJson(res, 404, { error: 'Idilewa voice service resource not found.' });

  const allowedMethods = path === 'languages' || path === 'status'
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
  if (path === 'speech' || path === 'transcriptions' || path === 'translations') {
    if (await chargeAndRespond(req, res, 'voice', sendJson)) return undefined;
  }

  if (path === 'status') {
    const apiKey = getApiKey();
    return sendJson(res, 200, {
      studioVoice: Boolean(apiKey),
      fallbackVoice: hasFallbackVoiceService(),
      voiceCloning: Boolean(apiKey),
      transcription: Boolean(apiKey) || hasFallbackVoiceService(),
      translation: Boolean(apiKey) || hasFallbackVoiceService(),
    }, { 'Cache-Control': 'no-store' });
  }

  // Speech and transcription still work on the fallback key alone, so only the
  // studio-only routes insist on Plotweaver credentials here.
  const requiresKey = !['languages', 'status', 'speech', 'transcriptions'].includes(path);
  const apiKey = getApiKey();
  if (requiresKey && !apiKey) {
    return sendJson(res, 503, { error: 'Idilewa voice service is not configured on this deployment.' });
  }

  let body;
  let contentType = req.headers?.['content-type'] || '';
  if (req.method === 'POST') {
    const read = await readRequestBody(req);
    if (read.error) return sendJson(res, read.error.status, { error: read.error.message });

    if (path === 'transcriptions' || path === 'voices' || path === 'speech/clone') {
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

  // The paid Plotweaver studio answers first: studio voices, voice cloning and
  // STORM transcription are what the subscription buys. The Ìdíléwa voice service
  // on the chat key takes over only when Plotweaver cannot answer.
  if (req.method === 'POST' && (path === 'speech' || path === 'transcriptions')) {
    let upstreamFailure = null;
    if (apiKey) {
      const upstream = await callUpstream({
        path,
        method: req.method,
        apiKey,
        body,
        contentType,
        searchParams,
      });
      if (upstream.ok) return sendUpstreamResult(upstream, res, 'plotweaver');
      upstreamFailure = upstream;
    }

    // A named voice is a promise about whose voice the learner hears, so it is
    // never swapped for another provider behind their back.
    const keepRequestedVoice = path === 'speech' && requestedVoiceId(body);
    if (!keepRequestedVoice && hasFallbackVoiceService()) {
      try {
        const served = await serveWithFallbackVoiceService({ path, body, res });
        if (served) return undefined;
      } catch (error) {
        console.error('[plotweaver] The fallback voice service could not answer.', {
          path,
          errorType: error instanceof Error ? error.name : 'UnknownError',
        });
        if (upstreamFailure) return sendUpstreamFailure(upstreamFailure, res);
        return sendJson(res, 503, {
          error: error instanceof Error
            ? error.message
            : 'The Idilewa voice service could not complete this request.',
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
