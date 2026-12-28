import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import plotweaverHandler, { resetStudioMemory } from '../api/plotweaver/[...path].js';

/** The credits ledger is consulted before a voice call; it is not a voice provider. */
function voiceHosts(hosts) {
  return hosts.filter((host) => !host.endsWith('.supabase.co'));
}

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

async function withMocks({ apiKey = 'test-plotweaver-key', fetchMock, run }) {
  const previousKey = process.env.PLOTWEAVER_API_KEY;
  const previousAlias = process.env.Idilewa;
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  if (apiKey === null) {
    delete process.env.PLOTWEAVER_API_KEY;
    delete process.env.Idilewa;
  } else {
    process.env.PLOTWEAVER_API_KEY = apiKey;
  }
  globalThis.fetch = fetchMock;
  console.error = () => {};
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    if (previousKey === undefined) delete process.env.PLOTWEAVER_API_KEY;
    else process.env.PLOTWEAVER_API_KEY = previousKey;
    if (previousAlias === undefined) delete process.env.Idilewa;
    else process.env.Idilewa = previousAlias;
  }
}

function request({ method = 'GET', path, headers = {}, body }) {
  const req = Readable.from(body === undefined ? [] : [body]);
  req.method = method;
  req.url = String(path).startsWith('/api/') ? path : `/api/plotweaver/${path}`;
  req.headers = headers;
  return req;
}

test('the public assess rewrite reaches the assessment route', async () => {
  await withMocks({
    fetchMock: async () => {
      throw new Error('assessment must not call upstream before it validates the upload');
    },
    run: async () => {
      const response = createResponse();
      await plotweaverHandler(request({
        method: 'POST',
        path: '/api/assess-speech',
        headers: { 'content-type': 'application/json' },
        body: Buffer.from('{}'),
      }), response);
      assert.equal(response.statusCode, 400);
      assert.match(String(response.body.error), /multipart|audio/i);
    },
  });
});

test('language lookup is public while protected services require a configured key', async () => {
  await withMocks({
    apiKey: null,
    fetchMock: async (url, options) => {
      assert.equal(String(url), 'https://api.plotweaver.app/v1/languages?service=tts');
      assert.equal(options.headers['X-API-Key'], undefined);
      return new Response(JSON.stringify([{ code: 'yo', name: 'Yoruba', services: ['tts'] }]));
    },
    run: async () => {
      const languages = createResponse();
      await plotweaverHandler(request({ path: 'languages?service=tts' }), languages);
      assert.equal(languages.statusCode, 200);
      assert.equal(languages.body[0].code, 'yo');

      const voices = createResponse();
      await plotweaverHandler(request({ path: 'voices' }), voices);
      assert.equal(voices.statusCode, 503);
    },
  });
});

test('speech requests keep the key server-side and return provider audio', async () => {
  await withMocks({
    fetchMock: async (url, options) => {
      assert.equal(String(url), 'https://api.plotweaver.app/v1/speech');
      assert.equal(options.headers['X-API-Key'], 'test-plotweaver-key');
      assert.deepEqual(JSON.parse(options.body), {
        text: 'Á. É. Ẹ́. Í. Ó. Ọ́. Ú',
        language: 'yo',
        voice_id: 'morenike',
      });
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'Content-Type': 'audio/wav', 'X-Model': 'storm-v1' },
      });
    },
    run: async () => {
      const response = createResponse();
      const body = Buffer.from(JSON.stringify({
        text: 'Á. É. Ẹ́. Í. Ó. Ọ́. Ú',
        language: 'yo',
        voice_id: 'morenike',
      }));
      await plotweaverHandler(request({
        method: 'POST',
        path: 'speech',
        headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
        body,
      }), response);
      assert.equal(response.statusCode, 200);
      assert.equal(response.headers['Content-Type'], 'audio/wav');
      assert.equal(response.headers['x-model'], 'storm-v1');
      assert.deepEqual(response.body, Buffer.from([1, 2, 3]));
    },
  });
});

test('the existing Idilewa environment variable is accepted as a server-side key alias', async () => {
  const previousKey = process.env.PLOTWEAVER_API_KEY;
  const previousAlias = process.env.Idilewa;
  const originalFetch = globalThis.fetch;
  delete process.env.PLOTWEAVER_API_KEY;
  process.env.Idilewa = 'test-legacy-key';
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.headers['X-API-Key'], 'test-legacy-key');
    return new Response(JSON.stringify({ translated_text: 'Báwo ni?' }));
  };
  try {
    const response = createResponse();
    const body = Buffer.from(JSON.stringify({
      text: 'How are you?',
      source_language: 'en',
      target_language: 'yo',
    }));
    await plotweaverHandler(request({
      method: 'POST',
      path: 'translations',
      headers: { 'content-type': 'application/json' },
      body,
    }), response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.translated_text, 'Báwo ni?');
  } finally {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.PLOTWEAVER_API_KEY;
    else process.env.PLOTWEAVER_API_KEY = previousKey;
    if (previousAlias === undefined) delete process.env.Idilewa;
    else process.env.Idilewa = previousAlias;
  }
});

test('translation validation and provider errors are surfaced without upstream details', async () => {
  await withMocks({
    fetchMock: async (_url, options) => {
      assert.deepEqual(JSON.parse(options.body), {
        text: 'Hello',
        source_language: 'en',
        target_language: 'yo',
      });
      return new Response(JSON.stringify({ detail: 'private provider error' }), { status: 429 });
    },
    run: async () => {
      const invalidBody = Buffer.from(JSON.stringify({
        text: 'x'.repeat(2_001),
        source_language: 'en',
        target_language: 'yo',
      }));
      const invalid = createResponse();
      await plotweaverHandler(request({
        method: 'POST',
        path: 'translations',
        headers: { 'content-type': 'application/json' },
        body: invalidBody,
      }), invalid);
      assert.equal(invalid.statusCode, 400);

      const body = Buffer.from(JSON.stringify({
        text: 'Hello',
        source_language: 'en',
        target_language: 'yo',
      }));
      const response = createResponse();
      await plotweaverHandler(request({
        method: 'POST',
        path: 'translations',
        headers: { 'content-type': 'application/json' },
        body,
      }), response);
      assert.equal(response.statusCode, 429);
      assert.match(response.body.error, /rate or usage limit/i);
      assert.match(response.body.error, /Idilewa/i);
      assert.doesNotMatch(response.body.error, /Plotweaver/i);
      assert.doesNotMatch(JSON.stringify(response.body), /private provider error/);
    },
  });
});

test('transcription uploads audio as multipart data and returns Plotweaver text', async () => {
  await withMocks({
    fetchMock: async (url, options) => {
      assert.equal(String(url), 'https://api.plotweaver.app/v1/transcriptions');
      assert.equal(options.headers['X-API-Key'], 'test-plotweaver-key');
      assert.ok(options.body instanceof FormData);
      assert.equal(options.body.get('language'), 'yo');
      assert.equal(options.body.get('file').name, 'practice.webm');
      return new Response(JSON.stringify({ text: 'Ẹ káàárọ̀', language: 'yo' }));
    },
    run: async () => {
      const form = new FormData();
      form.append('file', new Blob(['audio bytes'], { type: 'audio/webm' }), 'practice.webm');
      form.append('language', 'yo');
      const multipartRequest = new Request('https://idilewa.local/upload', {
        method: 'POST',
        body: form,
      });
      const body = Buffer.from(await multipartRequest.arrayBuffer());
      const response = createResponse();
      await plotweaverHandler(request({
        method: 'POST',
        path: 'transcriptions',
        headers: {
          'content-type': multipartRequest.headers.get('content-type'),
          'content-length': String(body.length),
        },
        body,
      }), response);
      assert.equal(response.statusCode, 200);
      assert.equal(response.body.text, 'Ẹ káàárọ̀');
    },
  });
});

test('voice cloning requires explicit consent before any upstream request', async () => {
  await withMocks({
    fetchMock: async () => {
      throw new Error('A request without consent must not reach the provider.');
    },
    run: async () => {
      const boundary = 'test-boundary';
      const body = Buffer.from([
        `--${boundary}`,
        'Content-Disposition: form-data; name="name"',
        '',
        'My voice',
        `--${boundary}--`,
        '',
      ].join('\r\n'));
      const response = createResponse();
      await plotweaverHandler(request({
        method: 'POST',
        path: 'voices',
        headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
        body,
      }), response);
      assert.equal(response.statusCode, 400);
      assert.match(response.body.error, /permission to clone/i);
    },
  });
});

test('voice cloning forwards an opted-in recording and omits the consent field upstream', async () => {
  await withMocks({
    fetchMock: async (url, options) => {
      assert.equal(String(url), 'https://api.plotweaver.app/v1/voices');
      assert.ok(options.body instanceof FormData);
      assert.equal(options.body.get('name'), 'Family narrator');
      assert.equal(options.body.get('language'), 'yo');
      assert.equal(options.body.get('consent'), null);
      assert.equal(options.body.get('file').name, 'voice.wav');
      return new Response(JSON.stringify({ id: 'cloned-voice-1' }), { status: 201 });
    },
    run: async () => {
      const form = new FormData();
      form.append('name', 'Family narrator');
      form.append('language', 'yo');
      form.append('file', new Blob(['audio bytes'], { type: 'audio/wav' }), 'voice.wav');
      form.append('consent', 'yes');
      const multipartRequest = new Request('https://idilewa.local/upload', {
        method: 'POST',
        body: form,
      });
      const body = Buffer.from(await multipartRequest.arrayBuffer());
      const response = createResponse();
      await plotweaverHandler(request({
        method: 'POST',
        path: 'voices',
        headers: { 'content-type': multipartRequest.headers.get('content-type') },
        body,
      }), response);
      assert.equal(response.statusCode, 201);
      assert.equal(response.body.id, 'cloned-voice-1');
    },
  });
});

test('voice cloning rejects browser-only recording formats before contacting Plotweaver', async () => {
  await withMocks({
    fetchMock: async () => {
      throw new Error('Unsupported clone audio must not reach the provider.');
    },
    run: async () => {
      const form = new FormData();
      form.append('name', 'Family narrator');
      form.append('language', 'yo');
      form.append('file', new Blob(['audio bytes'], { type: 'audio/webm' }), 'voice.webm');
      form.append('consent', 'yes');
      const multipartRequest = new Request('https://idilewa.local/upload', {
        method: 'POST',
        body: form,
      });
      const response = createResponse();
      await plotweaverHandler(request({
        method: 'POST',
        path: 'voices',
        headers: { 'content-type': multipartRequest.headers.get('content-type') },
        body: Buffer.from(await multipartRequest.arrayBuffer()),
      }), response);
      assert.equal(response.statusCode, 400);
      assert.match(response.body.error, /WAV, MP3, FLAC, OGG, or M4A/i);
    },
  });
});

test('unsupported methods and origins are rejected', async () => {
  await withMocks({
    fetchMock: async () => {
      throw new Error('Unsupported requests must not reach the provider.');
    },
    run: async () => {
      const method = createResponse();
      await plotweaverHandler(request({
        method: 'DELETE',
        path: 'speech',
        headers: {},
      }), method);
      assert.equal(method.statusCode, 405);
      assert.equal(method.headers.Allow, 'POST');

      const unknownType = createResponse();
      await plotweaverHandler(request({
        path: 'voices?type=celebrity',
      }), unknownType);
      assert.equal(unknownType.statusCode, 400);
      assert.match(unknownType.body.error, /built-in or cloned/i);

      const privateVoice = createResponse();
      await plotweaverHandler(request({
        path: 'voices/private-clone',
      }), privateVoice);
      assert.equal(privateVoice.statusCode, 404);

      const origin = createResponse();
      await plotweaverHandler(request({
        path: 'languages',
        headers: { origin: 'https://not-idilewa.example' },
      }), origin);
      assert.equal(origin.statusCode, 403);
    },
  });
});

test('local app preview origins can call the voice API proxy', async () => {
  await withMocks({
    fetchMock: async () => new Response(JSON.stringify([{ code: 'yo', name: 'Yoruba', services: ['tts'] }])),
    run: async () => {
      for (const origin of [
        'http://localhost:8000',
        'http://127.0.0.1:8000',
        'http://localhost:8001',
        'http://127.0.0.1:8001',
      ]) {
        const response = createResponse();
        await plotweaverHandler(request({
          path: 'languages?service=tts',
          headers: { origin },
        }), response);
        assert.equal(response.statusCode, 200);
        assert.equal(response.headers['Access-Control-Allow-Origin'], origin);
      }
    },
  });
});


function geminiTtsResponse(pcm = [1, 2, 3, 4]) {
  return new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: Buffer.from(pcm).toString('base64') } }],
      },
    }],
  }), { headers: { 'Content-Type': 'application/json' } });
}

async function withVoiceEnv({ gemini = true, run }) {
  const previous = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_BASE_URL: process.env.GEMINI_BASE_URL,
    GEMINI_TTS_MODEL: process.env.GEMINI_TTS_MODEL,
  };
  if (gemini) {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.GEMINI_BASE_URL = 'https://gemini.example.test/v1beta';
    process.env.GEMINI_TTS_MODEL = 'gemini-tts-test';
  } else {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_BASE_URL;
    delete process.env.GEMINI_TTS_MODEL;
  }
  try {
    await run();
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

test('the paid studio answers speech before the fallback voice service', async () => {
  const calls = [];
  await withVoiceEnv({
    run: () => withMocks({
      fetchMock: async (url, options) => {
        const path = new URL(String(url)).pathname;
        calls.push({ path, body: options?.body ? JSON.parse(String(options.body)) : null });
        if (new URL(String(url)).pathname.endsWith('/languages')) {
          return new Response(JSON.stringify([
            { code: 'yo', name: 'Yoruba', services: ['tts'], default_voice_id: 'aderonke' },
          ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response(new Uint8Array([9, 9, 9]), {
          status: 200,
          headers: { 'Content-Type': 'audio/wav' },
        });
      },
      run: async () => {
        const response = createResponse();
        const body = Buffer.from(JSON.stringify({ text: 'Ẹ káàárọ̀', language: 'yo' }));
        await plotweaverHandler(request({
          method: 'POST',
          path: 'speech',
          headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
          body,
        }), response);
        assert.equal(response.statusCode, 200);
        assert.equal(response.headers['X-Voice-Provider'], 'plotweaver');
        const speech = calls.filter((call) => call.path === '/v1/speech');
        assert.equal(speech.length, 1);
        // Yorùbá text must not be read by the account's English default voice.
        assert.equal(speech[0].body.voice_id, 'folake');
        assert.equal(speech[0].body.language, 'yo');
        // Normal playback must not wait for an extra tone walkthrough transcription.
        assert.equal(calls.filter((call) => call.path === '/v1/transcriptions').length, 0);
      },
    }),
  });
});

test('a caller who names a voice keeps it', async () => {
  const calls = [];
  await withVoiceEnv({
    run: () => withMocks({
      fetchMock: async (url, options) => {
        const path = new URL(String(url)).pathname;
        calls.push({ path, body: options?.body ? JSON.parse(String(options.body)) : null });
        if (new URL(String(url)).pathname.endsWith('/languages')) {
          return new Response(JSON.stringify([
            { code: 'yo', name: 'Yoruba', services: ['tts'], default_voice_id: 'aderonke' },
          ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response(new Uint8Array([7]), {
          status: 200,
          headers: { 'Content-Type': 'audio/wav' },
        });
      },
      run: async () => {
        const response = createResponse();
        const body = Buffer.from(JSON.stringify({ text: 'Ẹ káàárọ̀', language: 'yo', voice_id: 'abiola' }));
        await plotweaverHandler(request({
          method: 'POST',
          path: 'speech',
          headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
          body,
        }), response);
        const speech = calls.filter((call) => call.path === '/v1/speech');
        assert.equal(speech[0].body.voice_id, 'abiola');
      },
    }),
  });
});

test('an outage at the studio falls back to the Idilewa voice service', async () => {
  const hosts = [];
  await withVoiceEnv({
    run: () => withMocks({
      fetchMock: async (url) => {
        const host = new URL(String(url)).host;
        hosts.push(host);
        if (new URL(String(url)).pathname.endsWith('/languages')) {
          return new Response(JSON.stringify([
            { code: 'yo', name: 'Yoruba', services: ['tts'], default_voice_id: 'aderonke' },
          ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (host === 'api.plotweaver.app') {
          return new Response(JSON.stringify({ detail: 'service unavailable' }), { status: 503 });
        }
        return geminiTtsResponse();
      },
      run: async () => {
        const response = createResponse();
        const body = Buffer.from(JSON.stringify({ text: 'Báwo ni?', language: 'yo' }));
        await plotweaverHandler(request({
          method: 'POST',
          path: 'speech',
          headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
          body,
        }), response);
        assert.equal(response.statusCode, 200);
        assert.equal(response.headers['X-Voice-Provider'], 'idilewa');
        assert.equal(response.headers['Content-Type'], 'audio/wav');
        assert.deepEqual(voiceHosts(hosts), ['api.plotweaver.app', 'gemini.example.test']);
      },
    }),
  });
});

test('a named voice is never swapped for the fallback voice', async () => {
  const hosts = [];
  await withVoiceEnv({
    run: () => withMocks({
      fetchMock: async (url) => {
        hosts.push(new URL(String(url)).host);
        return new Response(JSON.stringify({ detail: 'voice not found' }), { status: 404 });
      },
      run: async () => {
        const response = createResponse();
        const body = Buffer.from(JSON.stringify({
          text: 'Ẹ káàárọ̀',
          language: 'yo',
          voice_id: 'family-narrator',
        }));
        await plotweaverHandler(request({
          method: 'POST',
          path: 'speech',
          headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
          body,
        }), response);
        assert.equal(response.statusCode, 404);
        assert.deepEqual(voiceHosts(hosts), ['api.plotweaver.app']);
        assert.doesNotMatch(JSON.stringify(response.body), /detail/);
      },
    }),
  });
});

test('transcription uploads larger than 256 KB reach the studio', async () => {
  await withVoiceEnv({
    gemini: false,
    run: () => withMocks({
      fetchMock: async (_url, options) => {
        assert.ok(options.body instanceof FormData);
        assert.ok(options.body.get('file').size > 256 * 1024);
        return new Response(JSON.stringify({ text: 'Ẹ káàárọ̀', language: 'yo' }));
      },
      run: async () => {
        const form = new FormData();
        form.append('file', new Blob([new Uint8Array(600 * 1024)], { type: 'audio/webm' }), 'practice.webm');
        form.append('language', 'yo');
        const multipartRequest = new Request('https://idilewa.local/upload', { method: 'POST', body: form });
        const body = Buffer.from(await multipartRequest.arrayBuffer());
        const response = createResponse();
        await plotweaverHandler(request({
          method: 'POST',
          path: 'transcriptions',
          headers: {
            'content-type': multipartRequest.headers.get('content-type'),
            'content-length': String(body.length),
          },
          body,
        }), response);
        assert.equal(response.statusCode, 200);
        assert.equal(response.body.text, 'Ẹ káàárọ̀');
      },
    }),
  });
});

test('uploads beyond the 4 MB limit are refused before any provider is called', async () => {
  await withVoiceEnv({
    run: () => withMocks({
      fetchMock: async () => {
        throw new Error('An oversized upload must not reach a provider.');
      },
      run: async () => {
        const form = new FormData();
        form.append('file', new Blob([new Uint8Array(4 * 1024 * 1024 + 16)], { type: 'audio/webm' }), 'big.webm');
        form.append('language', 'yo');
        const multipartRequest = new Request('https://idilewa.local/upload', { method: 'POST', body: form });
        const body = Buffer.from(await multipartRequest.arrayBuffer());
        const response = createResponse();
        await plotweaverHandler(request({
          method: 'POST',
          path: 'transcriptions',
          headers: {
            'content-type': multipartRequest.headers.get('content-type'),
            'content-length': String(body.length),
          },
          body,
        }), response);
        assert.equal(response.statusCode, 413);
      },
    }),
  });
});

test('preview deployments of the project can call the voice API', async () => {
  const previous = process.env.VERCEL_URL;
  process.env.VERCEL_URL = 'idilewa-git-voice-idilewa1.vercel.app';
  try {
    await withMocks({
      fetchMock: async () => new Response(JSON.stringify([{ code: 'yo', name: 'Yoruba', services: ['tts'] }])),
      run: async () => {
        for (const origin of [
          'https://idilewa1.vercel.app',
          'https://idilewa-git-voice-idilewa1.vercel.app',
          'https://idilewa.com',
        ]) {
          const response = createResponse();
          await plotweaverHandler(request({
            path: 'languages?service=tts',
            headers: { origin },
          }), response);
          assert.equal(response.statusCode, 200, `${origin} should be allowed`);
          assert.equal(response.headers['Access-Control-Allow-Origin'], origin);
        }
      },
    });
  } finally {
    if (previous === undefined) delete process.env.VERCEL_URL;
    else process.env.VERCEL_URL = previous;
  }
});

test('cloned voices are listed through the proxy', async () => {
  await withMocks({
    fetchMock: async (url) => {
      assert.equal(String(url), 'https://api.plotweaver.app/v1/voices?type=cloned');
      return new Response(JSON.stringify([{ voice_id: 'family-narrator', name: 'Family narrator', type: 'cloned' }]));
    },
    run: async () => {
      const response = createResponse();
      await plotweaverHandler(request({ path: 'voices?type=cloned' }), response);
      assert.equal(response.statusCode, 200);
      assert.equal(response.body[0].voice_id, 'family-narrator');
    },
  });
});

test('voice cloning tells Plotweaver the rights were confirmed', async () => {
  await withMocks({
    fetchMock: async (_url, options) => {
      assert.equal(options.body.get('consent'), null);
      assert.equal(options.body.get('rights_confirmed'), 'true');
      return new Response(JSON.stringify({ id: 'cloned-voice-2' }), { status: 201 });
    },
    run: async () => {
      const form = new FormData();
      form.append('name', 'Family narrator');
      form.append('language', 'yo');
      form.append('file', new Blob(['audio bytes'], { type: 'audio/wav' }), 'voice.wav');
      form.append('consent', 'yes');
      const multipartRequest = new Request('https://idilewa.local/upload', { method: 'POST', body: form });
      const response = createResponse();
      await plotweaverHandler(request({
        method: 'POST',
        path: 'voices',
        headers: { 'content-type': multipartRequest.headers.get('content-type') },
        body: Buffer.from(await multipartRequest.arrayBuffer()),
      }), response);
      assert.equal(response.statusCode, 201);
    },
  });
});

test('the status route reports which voice services this deployment can use', async () => {
  await withMocks({
    fetchMock: async () => {
      throw new Error('The status route must not call a provider.');
    },
    run: () => withVoiceEnv({
      run: async () => {
        const withStudio = createResponse();
        await plotweaverHandler(request({ path: 'status' }), withStudio);
        assert.equal(withStudio.statusCode, 200);
        assert.deepEqual({
          studioVoice: withStudio.body.studioVoice,
          fallbackVoice: withStudio.body.fallbackVoice,
          voiceCloning: withStudio.body.voiceCloning,
          transcription: withStudio.body.transcription,
          translation: withStudio.body.translation,
        }, {
          studioVoice: true,
          fallbackVoice: true,
          voiceCloning: true,
          transcription: true,
          translation: true,
        });
        assert.equal(withStudio.body.urls.speech.url, 'https://api.plotweaver.app/v1/speech');
        assert.equal(withStudio.body.urls.translations.url, 'https://api.plotweaver.app/v1/translations');
      },
    }),
  });

  await withMocks({
    apiKey: null,
    fetchMock: async () => {
      throw new Error('The status route must not call a provider.');
    },
    run: () => withVoiceEnv({
      gemini: false,
      run: async () => {
        const bare = createResponse();
        await plotweaverHandler(request({ path: 'status' }), bare);
        assert.equal(bare.statusCode, 200);
        assert.equal(bare.body.studioVoice, false);
        assert.equal(bare.body.fallbackVoice, false);
      },
    }),
  });
});

test('a plan without speech still speaks with the backup voice and says why', async () => {
  const hosts = [];
  await withVoiceEnv({
    run: () => withMocks({
      fetchMock: async (url) => {
        const host = new URL(String(url)).host;
        hosts.push(host);
        if (new URL(String(url)).pathname.endsWith('/languages')) {
          return new Response(JSON.stringify([
            { code: 'yo', name: 'Yoruba', services: ['tts'], default_voice_id: 'aderonke' },
          ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (host === 'api.plotweaver.app') {
          return new Response(
            JSON.stringify({ detail: 'Speech is not enabled for this plan.' }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return geminiTtsResponse();
      },
      run: async () => {
        const response = createResponse();
        const body = Buffer.from(JSON.stringify({ text: 'Báwo ni?', language: 'yo' }));
        await plotweaverHandler(request({
          method: 'POST',
          path: 'speech',
          headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
          body,
        }), response);
        assert.equal(response.statusCode, 200);
        assert.equal(response.headers['X-Voice-Provider'], 'idilewa');
        assert.ok(hosts.includes('api.plotweaver.app'));
        assert.ok(hosts.includes('gemini.example.test'));
      },
    }),
  });
});

test('a gated studio reports the provider reason when nothing can speak', async () => {
  await withVoiceEnv({
    gemini: false,
    run: () => withMocks({
      fetchMock: async () => new Response(
        JSON.stringify({ detail: 'Speech is not enabled for this plan.' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
      run: async () => {
        const response = createResponse();
        const body = Buffer.from(JSON.stringify({ text: 'Báwo ni?', language: 'yo' }));
        await plotweaverHandler(request({
          method: 'POST',
          path: 'speech',
          headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
          body,
        }), response);
        assert.equal(response.statusCode, 403);
        assert.equal(response.body.providerStatus, 403);
        assert.equal(response.body.providerMessage, 'Speech is not enabled for this plan.');
        assert.match(response.body.error, /Plotweaver dashboard/);
      },
    }),
  });
});

test('an expired account still speaks in the backup voice, even for a named voice', async () => {
  resetStudioMemory();
  await withVoiceEnv({
    run: () => withMocks({
      fetchMock: async (url) => {
        if (new URL(String(url)).host === 'api.plotweaver.app') {
          return new Response(JSON.stringify({
            detail: { code: 'access_expired', message: 'Your access period has ended. Contact PlotWeaver to continue.' },
          }), { status: 403, headers: { 'Content-Type': 'application/json' } });
        }
        return geminiTtsResponse();
      },
      run: async () => {
        const response = createResponse();
        const body = Buffer.from(JSON.stringify({
          text: 'Ẹ káàárọ̀',
          language: 'yo',
          voice_id: 'aderonke',
        }));
        await plotweaverHandler(request({
          method: 'POST',
          path: 'speech',
          headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
          body,
        }), response);

        assert.equal(response.statusCode, 200, 'silence teaches nothing, so the backup answers');
        assert.equal(response.headers['X-Voice-Provider'], 'idilewa', 'and the page can say whose voice it is');
        assert.equal(response.headers['Content-Type'], 'audio/wav');
      },
    }),
  });
});

test('status reports what Plotweaver last said instead of trusting the key', async () => {
  resetStudioMemory();
  await withVoiceEnv({
    run: () => withMocks({
      fetchMock: async (url) => {
        if (new URL(String(url)).host === 'api.plotweaver.app') {
          return new Response(JSON.stringify({
            detail: { code: 'access_expired', message: 'Your access period has ended.' },
          }), { status: 403, headers: { 'Content-Type': 'application/json' } });
        }
        return geminiTtsResponse();
      },
      run: async () => {
        const before = createResponse();
        await plotweaverHandler(request({ path: 'status' }), before);
        assert.equal(before.body.studioVoice, true, 'the key is present');
        assert.equal(before.body.studioVerified, 'unknown', 'but nothing has been proven yet');
        assert.equal(before.body.voiceCloning, true);

        const body = Buffer.from(JSON.stringify({ text: 'Báwo ni?', language: 'yo' }));
        const speech = createResponse();
        await plotweaverHandler(request({
          method: 'POST',
          path: 'speech',
          headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
          body,
        }), speech);
        assert.equal(speech.statusCode, 200);

        const after = createResponse();
        await plotweaverHandler(request({ path: 'status' }), after);
        assert.equal(after.body.studioVoice, true);
        assert.equal(after.body.studioVerified, 'blocked');
        assert.equal(after.body.studioReason, 'access_expired');
        assert.equal(after.body.voiceCloning, false, 'a refused account cannot clone a voice either');
        assert.match(after.body.studioCheckedAt, /^\d{4}-\d{2}-\d{2}T/);
      },
    }),
  });
});

test('status says the studio is live once it has answered a real call', async () => {
  resetStudioMemory();
  await withVoiceEnv({
    run: () => withMocks({
      fetchMock: async (url) => {
        if (new URL(String(url)).host === 'api.plotweaver.app') {
          return new Response(new Uint8Array([1, 2, 3, 4]), {
            status: 200,
            headers: { 'Content-Type': 'audio/wav' },
          });
        }
        return geminiTtsResponse();
      },
      run: async () => {
        const body = Buffer.from(JSON.stringify({ text: 'Báwo ni?', language: 'yo' }));
        const speech = createResponse();
        await plotweaverHandler(request({
          method: 'POST',
          path: 'speech',
          headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
          body,
        }), speech);
        assert.equal(speech.headers['X-Voice-Provider'], 'plotweaver');

        const status = createResponse();
        await plotweaverHandler(request({ path: 'status' }), status);
        assert.equal(status.body.studioVerified, 'ok');
        assert.equal(status.body.studioReason, 'ok');
        assert.equal(status.body.voiceCloning, true);
      },
    }),
  });
});
