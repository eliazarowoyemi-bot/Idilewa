import assert from 'node:assert/strict';
import test from 'node:test';
import { clearVoiceCaches, synthesizeSpeech, translateWithService } from '../src/voiceClient.js';

test('repeated speech and translation calls use the local cache', async () => {
  clearVoiceCaches();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls += 1;
    if (String(url).includes('/speech')) {
      return new Response(new Blob(['audio bytes'], { type: 'audio/wav' }), {
        status: 200,
        headers: { 'x-voice-provider': 'plotweaver' },
      });
    }
    return new Response(JSON.stringify({ translated_text: 'Ẹ káàsán', translated: 'Ẹ káàsán', provider: 'gemini' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  try {
    const first = await synthesizeSpeech({ text: 'Ẹ káàsán', language: 'yo' });
    const second = await synthesizeSpeech({ text: 'Ẹ káàsán', language: 'yo' });
    assert.equal(first, second);
    assert.equal(first.provider, 'plotweaver');
    assert.equal(calls, 1);

    const translationA = await translateWithService({ text: 'Good afternoon', targetLanguage: 'yo' });
    const translationB = await translateWithService({ text: 'Good afternoon', targetLanguage: 'yo' });
    assert.equal(translationA, translationB);
    assert.equal(translationA.translated, 'Ẹ káàsán');
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    clearVoiceCaches();
  }
});

test('overlapping speech requests share one network call', async () => {
  clearVoiceCaches();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  globalThis.fetch = async () => {
    calls += 1;
    await gate;
    return new Response(new Blob(['audio bytes'], { type: 'audio/wav' }), {
      status: 200,
      headers: { 'x-voice-provider': 'plotweaver' },
    });
  };
  try {
    const first = synthesizeSpeech({ text: 'Ẹ káàárọ̀', language: 'yo' });
    const second = synthesizeSpeech({ text: 'Ẹ káàárọ̀', language: 'yo' });
    assert.equal(calls, 1);
    release();
    const [a, b] = await Promise.all([first, second]);
    assert.equal(a, b);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    clearVoiceCaches();
  }
});
