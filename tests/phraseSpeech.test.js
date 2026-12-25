import assert from 'node:assert/strict';
import test from 'node:test';

import { deviceLocale, speakPhrase, speechLanguage } from '../src/phraseSpeech.js';

function fakeWindow(voices = []) {
  const spoken = [];
  const window = {
    spoken,
    URL: { createObjectURL: () => 'blob:studio', revokeObjectURL: () => {} },
    Audio: class {
      constructor(url) {
        this.url = url;
        this.playbackRate = 1;
      }
      addEventListener() {}
      play() {
        spoken.push(`audio:${this.url}`);
        return Promise.resolve();
      }
    },
    SpeechSynthesisUtterance: class {
      constructor(text) {
        this.text = text;
      }
    },
    speechSynthesis: {
      getVoices: () => voices,
      cancel() {},
      speak(utterance) {
        spoken.push(`device:${utterance.text}`);
      },
    },
  };
  return window;
}

const YORUBA_VOICE = [{ name: 'Yoruba', lang: 'yo-NG' }];

test('display names and locales all become the studio language code', () => {
  assert.equal(speechLanguage('Yorùbá'), 'yo');
  assert.equal(speechLanguage('yoruba'), 'yo');
  assert.equal(speechLanguage('yo-NG'), 'yo');
  assert.equal(speechLanguage('Igbo'), 'ig');
  assert.equal(speechLanguage('ha'), 'ha');
  assert.equal(speechLanguage(''), 'en');
  assert.equal(speechLanguage(undefined), 'en');
  assert.equal(deviceLocale('Yorùbá'), 'yo-NG');
  assert.equal(deviceLocale('Swahili'), 'sw-KE');
});

test('the studio voice speaks first, so Yorùbá is never read by a device robot', async () => {
  const window = fakeWindow(YORUBA_VOICE);
  const calls = [];
  const outcome = await speakPhrase('Ẹ káàárọ̀', 'Yorùbá', {
    window,
    synthesize: async (request) => {
      calls.push(request);
      return { size: 1234 };
    },
  });

  assert.equal(outcome, 'studio');
  assert.deepEqual(calls, [{ text: 'Ẹ káàárọ̀', language: 'yo' }]);
  assert.deepEqual(window.spoken, ['audio:blob:studio']);
  assert.equal(window.spoken.some((entry) => entry.startsWith('device:')), false);
});

test('the device voice is only used when the studio cannot answer', async () => {
  const window = fakeWindow(YORUBA_VOICE);
  const outcome = await speakPhrase('Ẹ kàárọ̀', 'Yorùbá', {
    window,
    synthesize: async () => {
      throw new Error('speech is down');
    },
  });

  assert.equal(outcome, 'device');
  assert.deepEqual(window.spoken, ['device:Ẹ kàárọ̀']);
});

test('a studio that answers with no audio still falls back', async () => {
  const window = fakeWindow(YORUBA_VOICE);
  const outcome = await speakPhrase('Báwo ni', 'yo', { window, synthesize: async () => null });
  assert.equal(outcome, 'device');
});

test('nothing is spoken for an empty phrase', async () => {
  const window = fakeWindow(YORUBA_VOICE);
  assert.equal(await speakPhrase('   ', 'Yorùbá', { window }), 'none');
  assert.deepEqual(window.spoken, []);
});
