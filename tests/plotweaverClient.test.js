import assert from 'node:assert/strict';
import test from 'node:test';
import { getPlotweaverLanguages } from '../src/plotweaverClient.js';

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
