import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getPlotweaverLanguages,
  getPlotweaverStatus,
  getPlotweaverVoices,
  synthesizePlotweaverSpeech,
} from '../src/plotweaverClient.js';

test('Plotweaver avoids redirecting the canonical Idilewa API host', async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    return new Response(JSON.stringify([{ code: 'yo', name: 'Yoruba', services: ['tts'] }]), {
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    for (const hostname of ['idilewa.com', 'www.idilewa.com']) {
      globalThis.window = { location: { hostname } };
      await getPlotweaverLanguages('tts');
    }

    assert.deepEqual(requests, [
      '/api/plotweaver/languages?service=tts',
      'https://idilewa.com/api/plotweaver/languages?service=tts',
    ]);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});

test('Plotweaver uses the canonical host for local and GitHub Pages frontends', async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    return new Response(JSON.stringify([{ code: 'yo', name: 'Yoruba', services: ['tts'] }]), {
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    for (const hostname of ['localhost', '127.0.0.1', 'tpsalm.github.io']) {
      globalThis.window = { location: { hostname } };
      await getPlotweaverLanguages('tts');
    }

    assert.deepEqual(requests, [
      'https://idilewa.com/api/plotweaver/languages?service=tts',
      'https://idilewa.com/api/plotweaver/languages?service=tts',
      'https://idilewa.com/api/plotweaver/languages?service=tts',
    ]);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});

test('generated audio carries the provider that actually spoke', async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  globalThis.window = { location: { hostname: 'idilewa.com' } };
  globalThis.fetch = async () => new Response(new Uint8Array([1, 2, 3]), {
    headers: { 'Content-Type': 'audio/wav', 'X-Voice-Provider': 'idilewa' },
  });

  try {
    const audio = await synthesizePlotweaverSpeech({ text: 'Báwo ni?', language: 'yo' });
    assert.equal(audio.provider, 'idilewa');
    assert.equal(audio.size, 3);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});

test('the studio reports which voice services are live', async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  globalThis.window = { location: { hostname: 'idilewa.com' } };
  globalThis.fetch = async (url) => {
    assert.equal(String(url), '/api/plotweaver/status');
    return new Response(JSON.stringify({
      studioVoice: true,
      studioVerified: 'ok',
      studioReason: 'ok',
      studioCheckedAt: '2026-12-26T08:00:00.000Z',
      fallbackVoice: false,
      voiceCloning: true,
      transcription: true,
      translation: true,
    }), { headers: { 'Content-Type': 'application/json' } });
  };

  try {
    assert.deepEqual(await getPlotweaverStatus(), {
      studioVoice: true,
      studioVerified: 'ok',
      studioReason: 'ok',
      studioCheckedAt: '2026-12-26T08:00:00.000Z',
      fallbackVoice: false,
      voiceCloning: true,
      transcription: true,
      translation: true,
    });
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});

test('cloned voices are requested from the account, not the public library', async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const requests = [];
  globalThis.window = { location: { hostname: 'idilewa.com' } };
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    return new Response(JSON.stringify([
      { voice_id: 'family-narrator', name: 'Family narrator', type: 'cloned' },
      { voice_id: 'broken' },
    ]), { headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const voices = await getPlotweaverVoices({ type: 'cloned' });
    assert.deepEqual(requests, ['/api/plotweaver/voices?type=cloned']);
    assert.deepEqual(voices.map((voice) => voice.voice_id), ['family-narrator']);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});
