import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import plotweaverHandler from '../api/plotweaver/[...path].js';
import { getRecommendedPlotweaverVoice } from '../src/plotweaverClient.js';
import {
  hasYorubaToneMarks, isYorubaLanguage, needsYorubaToneMarks,
} from '../src/yorubaToneMarks.js';
import { forgetSlowModels, synthesizeSpeech, translateText } from '../src/server/voiceService.js';

const VOICE_CONFIG = {
  provider: 'gemini',
  apiKey: 'server_only_test_key',
  baseUrl: 'https://gemini.example.test/v1beta',
  model: 'gemini-text-test',
  fallbackModels: [],
  ttsModel: 'gemini-tts-test',
  ttsVoice: 'Kore',
  audioModel: 'gemini-text-test',
};

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    },
  };
}

function request({ method = 'GET', path, headers = {}, body }) {
  const req = Readable.from(body === undefined ? [] : [body]);
  req.method = method;
  req.url = `/api/plotweaver/${path}`;
  req.headers = headers;
  return req;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function audioResponse() {
  return new Response(new Uint8Array([4, 5, 6, 7]), {
    status: 200,
    headers: { 'Content-Type': 'audio/wav' },
  });
}

function textResponse(text) {
  return jsonResponse({ candidates: [{ content: { parts: [{ text }] } }] });
}

function geminiAudioResponse() {
  return jsonResponse({
    candidates: [{
      content: {
        parts: [{
          inlineData: {
            mimeType: 'audio/L16;codec=pcm;rate=24000',
            data: Buffer.alloc(8, 3).toString('base64'),
          },
        }],
      },
    }],
  });
}

async function withEnv(vars, run) {
  const previous = {};
  for (const [name, value] of Object.entries(vars)) {
    previous[name] = process.env[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  try {
    await run((fetchMock) => {
      globalThis.fetch = fetchMock;
    });
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

test('unmarked Yorùbá is recognised as needing its tone marks', () => {
  assert.equal(needsYorubaToneMarks('Bawo ni'), true);
  assert.equal(needsYorubaToneMarks('Ẹ káàárọ̀'), false);
  assert.equal(needsYorubaToneMarks('Báwo ni?'), false);
  assert.equal(hasYorubaToneMarks('oṣu'), true);
  assert.equal(hasYorubaToneMarks('123'), false);
  assert.equal(needsYorubaToneMarks(''), false);
  assert.equal(isYorubaLanguage('yo'), true);
  assert.equal(isYorubaLanguage('YO-NG'), true);
  assert.equal(isYorubaLanguage('ig'), false);
  // A decomposed (NFD) spelling must count as marked, not as bare text.
  assert.equal(hasYorubaToneMarks('e\u0301'), true);
});

test('speech marks bare Yorùbá before the voice reads it', async () => {
  const calls = [];
  const result = await synthesizeSpeech({
    text: 'Bawo ni',
    language: 'yo',
    config: VOICE_CONFIG,
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), body: JSON.parse(options.body) });
      if (calls.length === 1) return textResponse('Báwo ni');
      return geminiAudioResponse();
    },
  });

  assert.equal(calls.length, 2);
  assert.equal(result.mimeType, 'audio/wav');
  assert.match(calls[0].body.contents[0].parts[0].text, /tone marks/);
  // The audio request carries the marked phrase, not the bare one.
  assert.match(calls[1].body.contents[0].parts[0].text, /Báwo ni/);
});

test('speech still speaks when the marking pass fails', async () => {
  let audioPrompt = '';
  await synthesizeSpeech({
    text: 'Bawo ni',
    language: 'yo',
    config: VOICE_CONFIG,
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body);
      if (body.generationConfig?.responseModalities) {
        audioPrompt = body.contents[0].parts[0].text;
        return geminiAudioResponse();
      }
      return jsonResponse({ error: { message: 'marking unavailable' } }, 500);
    },
  });

  assert.match(audioPrompt, /Bawo ni/);
});

test('a per-model quota moves to the next model instead of failing', async () => {
  const models = [];
  const result = await translateText({
    text: 'Good morning',
    sourceLanguage: 'en',
    targetLanguage: 'yo',
    config: { ...VOICE_CONFIG, audioModel: 'first-model' },
    fetchImpl: async (url) => {
      models.push(String(url).split('/models/')[1].split(':')[0]);
      if (models.length === 1) return jsonResponse({ error: 'quota' }, 429);
      return textResponse('Ẹ káàárọ̀');
    },
  });

  assert.deepEqual(models, ['first-model', 'gemini-3-flash-preview']);
  assert.equal(result.translatedText, 'Ẹ káàárọ̀');
});

test('the recommended Yorùbá voice is the language default, not an English one', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/languages')) {
      return jsonResponse([
        { code: 'en', name: 'Nigerian English', services: ['tts'], default_voice_id: 'bisola' },
        { code: 'yo', name: 'Yoruba', services: ['tts'], default_voice_id: 'aderonke' },
      ]);
    }
    // The public voice list leaves is_native and recommended null.
    return jsonResponse([
      { voice_id: 'abiola', name: 'Abiola', type: 'builtin', languages: ['yo'], native_languages: ['yo'], is_native: null, recommended: null },
      { voice_id: 'aderonke', name: 'Aderonke', type: 'builtin', languages: ['yo'], native_languages: ['yo'], is_native: null, recommended: null },
      { voice_id: 'bisola', name: 'Bisola', type: 'builtin', languages: ['en'], native_languages: ['en'], is_native: null, recommended: null },
    ]);
  };
  try {
    const voice = await getRecommendedPlotweaverVoice('yo');
    assert.equal(voice.voice_id, 'aderonke');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('speech asks for the language voice when the caller names none', async () => {
  const speechBodies = [];
  await withEnv({
    PLOTWEAVER_API_KEY: 'test-plotweaver-key',
    GEMINI_API_KEY: undefined,
  }, async (useFetch) => {
    useFetch(async (url, options) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/languages')) {
        return jsonResponse([{ code: 'yo', name: 'Yoruba', services: ['tts'], default_voice_id: 'aderonke' }]);
      }
      speechBodies.push(JSON.parse(String(options.body)));
      return audioResponse();
    });
    const response = createResponse();
    const body = Buffer.from(JSON.stringify({ text: 'Ẹ káàárọ̀', language: 'yo' }));
    await plotweaverHandler(request({
      method: 'POST',
      path: 'speech',
      headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
      body,
    }), response);
    assert.equal(response.statusCode, 200);
  });

  assert.equal(speechBodies.at(-1).voice_id, 'aderonke');
});

test('a nested Plotweaver reason reaches the reader', async () => {
  await withEnv({
    PLOTWEAVER_API_KEY: 'test-plotweaver-key',
    GEMINI_API_KEY: undefined,
  }, async (useFetch) => {
    useFetch(async (url) => {
      if (new URL(String(url)).pathname.endsWith('/languages')) {
        return jsonResponse([{ code: 'yo', name: 'Yoruba', services: ['tts'], default_voice_id: 'aderonke' }]);
      }
      return jsonResponse({
        detail: { code: 'access_expired', message: 'Your access period has ended. Contact PlotWeaver to continue.' },
      }, 403);
    });
    const response = createResponse();
    const body = Buffer.from(JSON.stringify({ text: 'Ẹ káàárọ̀', language: 'yo' }));
    await plotweaverHandler(request({
      method: 'POST',
      path: 'speech',
      headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
      body,
    }), response);

    assert.equal(response.statusCode, 403);
    assert.match(response.body.providerMessage, /access period has ended/);
    assert.match(response.body.error, /Plotweaver dashboard/);
  });
});

test('a refused studio and a busy backup are both named, with both URLs', async () => {
  await withEnv({
    PLOTWEAVER_API_KEY: 'test-plotweaver-key',
    GEMINI_API_KEY: 'gemini-test-key',
    GEMINI_BASE_URL: 'https://gemini.example.test/v1beta',
    GEMINI_TTS_MODEL: 'gemini-tts-test',
  }, async (useFetch) => {
    useFetch(async (url) => {
      const host = new URL(String(url)).host;
      if (host === 'api.plotweaver.app') {
        return jsonResponse({ detail: 'Speech is not enabled for this plan.' }, 403);
      }
      return jsonResponse({ error: 'quota' }, 429);
    });
    const response = createResponse();
    const body = Buffer.from(JSON.stringify({ text: 'Báwo ni?', language: 'yo' }));
    await plotweaverHandler(request({
      method: 'POST',
      path: 'speech',
      headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
      body,
    }), response);

    assert.equal(response.statusCode, 403);
    assert.equal(response.body.url, 'https://api.plotweaver.app/v1/speech');
    assert.equal(response.body.backup.provider, 'idilewa');
    assert.equal(response.body.backup.status, 429);
    assert.match(response.body.backup.url, /gemini\.example\.test/);
    assert.match(response.body.error, /backup voice also failed/);
  });
});

test('diagnostics list every exact address without exposing the key', async () => {
  await withEnv({
    PLOTWEAVER_API_KEY: 'test-plotweaver-key',
    GEMINI_API_KEY: 'gemini-test-key',
  }, async (useFetch) => {
    useFetch(async () => {
      throw new Error('The plain diagnostics view must not call a provider.');
    });
    const response = createResponse();
    await plotweaverHandler(request({ path: 'diagnostics' }), response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.baseUrl, 'https://api.plotweaver.app/v1');
    assert.equal(response.body.key.source, 'PLOTWEAVER_API_KEY');
    assert.equal(response.body.key.configured, true);
    assert.equal(JSON.stringify(response.body).includes('test-plotweaver-key'), false);
    assert.equal(response.body.services.translations.url, 'https://api.plotweaver.app/v1/translations');
    assert.equal(response.body.services.transcriptions.url, 'https://api.plotweaver.app/v1/transcriptions');
    assert.equal(response.body.backup.configured, true);
    assert.ok(response.body.ai, 'the chat provider chain is reported too');
  });
});

test('a probe reports what each address answers right now', async () => {
  await withEnv({
    PLOTWEAVER_API_KEY: 'test-plotweaver-key',
    GEMINI_API_KEY: undefined,
  }, async (useFetch) => {
    useFetch(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/speech')) {
        return jsonResponse({ detail: 'Speech is not enabled for this plan.' }, 403);
      }
      return jsonResponse([{ code: 'yo', name: 'Yoruba', services: ['tts'], default_voice_id: 'aderonke' }]);
    });
    const response = createResponse();
    await plotweaverHandler(request({ path: 'diagnostics?probe=1' }), response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.probes.speech.status, 403);
    assert.equal(response.body.probes.speech.ok, false);
    assert.match(response.body.probes.speech.detail, /not enabled/);
    assert.equal(response.body.probes.languages.status, 200);
    assert.equal(response.body.probes.transcriptions.ok, null);
  });
});

test('diagnostics stay on the Idilewa site', async () => {
  await withEnv({ PLOTWEAVER_API_KEY: 'test-plotweaver-key' }, async () => {
    const response = createResponse();
    await plotweaverHandler(request({
      path: 'diagnostics',
      headers: { origin: 'https://not-idilewa.example' },
    }), response);
    assert.equal(response.statusCode, 403);
  });
});

test('diagnostics name an ended access period and who has to renew it', async () => {
  await withEnv({
    PLOTWEAVER_API_KEY: 'test-plotweaver-key',
    GEMINI_API_KEY: undefined,
  }, async (useFetch) => {
    useFetch(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/languages') || path.endsWith('/voices')) {
        return jsonResponse([{ code: 'yo', name: 'Yoruba', services: ['tts'], default_voice_id: 'aderonke' }]);
      }
      return jsonResponse({
        detail: { code: 'access_expired', message: 'Your access period has ended. Contact PlotWeaver to continue.' },
      }, 403);
    });
    const response = createResponse();
    await plotweaverHandler(request({ path: 'diagnostics?probe=1' }), response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.verdict.code, 'access_expired');
    assert.match(response.body.verdict.message, /Renew the plan/);
    assert.equal(response.body.verdict.renewUrl, 'https://app.plotweaver.app');
    assert.equal(response.body.verdict.status, 403);
  });
});

test('diagnostics do not blame the plan when the key is simply missing', async () => {
  await withEnv({
    PLOTWEAVER_API_KEY: undefined,
    GEMINI_API_KEY: 'gemini-test-key',
  }, async (useFetch) => {
    useFetch(async () => jsonResponse([{ code: 'yo', name: 'Yoruba', services: ['tts'] }]));
    const response = createResponse();
    await plotweaverHandler(request({ path: 'diagnostics?probe=1' }), response);

    assert.equal(response.body.verdict.code, 'no_key');
    assert.match(response.body.verdict.message, /PLOTWEAVER_API_KEY/);
  });
});

test('the plain diagnostics view says nothing it has not checked', async () => {
  await withEnv({ PLOTWEAVER_API_KEY: 'test-plotweaver-key' }, async (useFetch) => {
    useFetch(async () => {
      throw new Error('The plain diagnostics view must not call a provider.');
    });
    const response = createResponse();
    await plotweaverHandler(request({ path: 'diagnostics' }), response);
    assert.equal(response.body.verdict, undefined);
  });
});

test('a model that never answers moves to the next voice instead of failing the phrase', async () => {
  forgetSlowModels();
  const models = [];
  const result = await synthesizeSpeech({
    text: 'Ẹ káàárọ̀',
    language: 'yo',
    config: { ...VOICE_CONFIG, ttsModel: 'hanging-model' },
    fetchImpl: async (url) => {
      const model = String(url).split('/models/')[1].split(':')[0];
      models.push(model);
      if (model === 'hanging-model') {
        const timeout = new Error('the model never answered');
        timeout.name = 'TimeoutError';
        throw timeout;
      }
      return geminiAudioResponse();
    },
  });

  assert.equal(models[0], 'hanging-model', 'the configured model is still asked first');
  assert.notEqual(result.model, 'hanging-model', 'and a phrase is never left unspoken');
  assert.ok(result.audio.length > 0);
});

test('a model that timed out is skipped while it is still unwell', async () => {
  forgetSlowModels();
  const models = [];
  const fetchImpl = async (url) => {
    const model = String(url).split('/models/')[1].split(':')[0];
    models.push(model);
    if (model === 'hanging-model') {
      const timeout = new Error('the model never answered');
      timeout.name = 'TimeoutError';
      throw timeout;
    }
    return geminiAudioResponse();
  };
  const config = { ...VOICE_CONFIG, ttsModel: 'hanging-model' };

  await synthesizeSpeech({ text: 'Báwo ni?', language: 'yo', config, fetchImpl });
  models.length = 0;
  await synthesizeSpeech({ text: 'Báwo ni?', language: 'yo', config, fetchImpl });

  assert.ok(!models.includes('hanging-model'), 'the second phrase does not wait on it again');
  forgetSlowModels();
});

test('a probe names the backup model a retired name has to be replaced with', async () => {
  await withEnv({
    PLOTWEAVER_API_KEY: 'test-plotweaver-key',
    GEMINI_API_KEY: 'gemini-test-key',
    GEMINI_BASE_URL: 'https://gemini.example.test/v1beta',
    GEMINI_TTS_MODEL: 'retired-tts-model',
  }, async (useFetch) => {
    useFetch(async (url) => {
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith('/models')) {
        return jsonResponse({
          models: [
            { name: 'models/gemini-3.8-flash-tts' },
            { name: 'models/gemini-3-flash-preview' },
            { name: 'models/gemini-3.8-flash-lite-tts' },
          ],
        });
      }
      return jsonResponse([{ code: 'yo', name: 'Yoruba', services: ['tts'] }]);
    });

    const response = createResponse();
    await plotweaverHandler(request({ path: 'diagnostics?probe=1' }), response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.backup.models.configured, 'retired-tts-model');
    assert.equal(response.body.backup.models.configuredAvailable, false, 'the pinned name is gone');
    assert.deepEqual(
      response.body.backup.models.ttsModels,
      ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'],
      'so the owner is given the current speech models',
    );
  });
});
