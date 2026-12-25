import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceVoiceFor, speakOnDevice } from '../src/deviceVoice.js';

function fakeWindow(voices) {
  const spoken = [];
  return {
    spoken,
    speechSynthesis: {
      getVoices: () => voices,
      cancel: () => {},
      speak: (utterance) => spoken.push(utterance),
    },
    SpeechSynthesisUtterance: class {
      constructor(text) {
        this.text = text;
      }
    },
  };
}

test('a voice is picked only for the language it really speaks', () => {
  const voices = [
    { lang: 'en-GB', name: 'Daniel' },
    { lang: 'yo-NG', name: 'Yoruba' },
    { lang: 'fr-FR', name: 'Amelie' },
  ];
  assert.equal(deviceVoiceFor(voices, 'yo-NG').name, 'Yoruba');
  assert.equal(deviceVoiceFor(voices, 'yo').name, 'Yoruba');
  assert.equal(deviceVoiceFor(voices, 'en-US').name, 'Daniel');
  assert.equal(deviceVoiceFor(voices, 'sw-KE'), null);
  assert.equal(deviceVoiceFor([], 'yo-NG'), null);
  assert.equal(deviceVoiceFor(undefined, 'yo'), null);
});

test('Yorùbá is never read by an English voice', () => {
  const englishOnly = fakeWindow([{ lang: 'en-US', name: 'Samantha' }]);
  assert.equal(speakOnDevice('Ẹ káàárọ̀', 'yo-NG', { window: englishOnly }), 'no-voice');
  assert.equal(englishOnly.spoken.length, 0, 'nothing was spoken');

  const withYoruba = fakeWindow([{ lang: 'en-US', name: 'Samantha' }, { lang: 'yo-NG', name: 'Adérónkẹ́' }]);
  assert.equal(speakOnDevice('Ẹ káàárọ̀', 'yo-NG', { window: withYoruba, rate: 0.9 }), 'device');
  assert.equal(withYoruba.spoken.length, 1);
  assert.equal(withYoruba.spoken[0].lang, 'yo-NG');
  assert.equal(withYoruba.spoken[0].voice.name, 'Adérónkẹ́');
  assert.equal(withYoruba.spoken[0].rate, 0.9);
});

test('English still speaks when the device has no English voice', () => {
  const bare = fakeWindow([]);
  assert.equal(speakOnDevice('Good morning', 'en-GB', { window: bare }), 'device');
  assert.equal(bare.spoken.length, 1);
});

test('a browser without a speech engine says so instead of failing', () => {
  assert.equal(speakOnDevice('Ẹ káàárọ̀', 'yo-NG', { window: {} }), 'unsupported');
  assert.equal(speakOnDevice('', 'yo-NG', { window: fakeWindow([]) }), 'unsupported');
});

test('the speaking helpers use the shared rule', async () => {
  const { readFile } = await import('node:fs/promises');
  const [engine, funnel, path] = await Promise.all([
    readFile(new URL('../src/yorubaCodeEngine.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/phase2InfoAndFunnel.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/phase2LearningPath.js', import.meta.url), 'utf8'),
  ]);
  // Every phrase now goes through the studio voice first, and the device voice
  // is reached only through the one helper that owns it.
  for (const source of [engine, funnel, path]) {
    assert.match(source, /import \{ speakPhrase( as \w+)? \} from '\.\/phraseSpeech\.js';/);
    assert.doesNotMatch(source, /import \{ speakOnDevice \} from/);
    assert.doesNotMatch(source, /new (window\.)?SpeechSynthesisUtterance\(/);
  }
});
