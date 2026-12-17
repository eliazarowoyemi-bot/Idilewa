import assert from 'node:assert/strict';
import test from 'node:test';
import {
  languageNameFor,
  pcmToWav,
  synthesizeSpeech,
  transcribeAudio,
  translateText,
} from '../src/server/voiceService.js';

const VOICE_TEST_CONFIG = {
  provider: 'gemini',
  apiKey: 'gemini_server_only_test_token',
  baseUrl: 'https://gemini.example.test/v1beta',
  model: 'gemini-test',
  ttsModel: 'gemini-tts-test',
  ttsVoice: 'Kore',
  audioModel: 'gemini-audio-test',
};

function geminiResponse(parts) {
  return new Response(JSON.stringify({ candidates: [{ content: { parts } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('PCM audio is wrapped in a playable WAV container', () => {
  const pcm = Buffer.alloc(8, 1);
  const wav = pcmToWav(pcm, { sampleRate: 24_000 });

  assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(wav.readUInt32LE(4), 36 + pcm.length);
  assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE');
  assert.equal(wav.subarray(12, 16).toString('ascii'), 'fmt ');
  assert.equal(wav.readUInt16LE(20), 1, 'PCM format tag');
  assert.equal(wav.readUInt16LE(22), 1, 'mono');
  assert.equal(wav.readUInt32LE(24), 24_000);
  assert.equal(wav.readUInt32LE(28), 48_000, 'byte rate');
  assert.equal(wav.readUInt16LE(32), 2, 'block align');
  assert.equal(wav.readUInt16LE(34), 16, 'bit depth');
  assert.equal(wav.subarray(36, 40).toString('ascii'), 'data');
  assert.equal(wav.readUInt32LE(40), pcm.length);
  assert.deepEqual(wav.subarray(44), pcm);

  assert.throws(() => pcmToWav(Buffer.alloc(0)), /no audio/);
});

test('language names reach the prompt in a readable form', () => {
  assert.equal(languageNameFor('yo'), 'Yorùbá');
  assert.equal(languageNameFor('YO-NG'), 'Yorùbá');
  assert.equal(languageNameFor('sw'), 'Kiswahili');
  assert.equal(languageNameFor('xx'), 'the requested language');
  assert.equal(languageNameFor(undefined), 'the requested language');
});

test('speech synthesis asks for audio and returns a WAV blob', async () => {
  let received;
  const pcm = Buffer.alloc(4, 9);
  const result = await synthesizeSpeech({
    text: ' Ẹ káàárọ̀ ',
    language: 'yo',
    config: VOICE_TEST_CONFIG,
    fetchImpl: async (url, options) => {
      received = { url: String(url), options };
      return geminiResponse([{
        inlineData: {
          mimeType: 'audio/L16;codec=pcm;rate=24000',
          data: pcm.toString('base64'),
        },
      }]);
    },
  });

  assert.equal(received.url, 'https://gemini.example.test/v1beta/models/gemini-tts-test:generateContent');
  assert.equal(received.options.headers['x-goog-api-key'], 'gemini_server_only_test_token');
  const body = JSON.parse(received.options.body);
  assert.deepEqual(body.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
  assert.match(body.contents[0].parts[0].text, /Yorùbá/);
  assert.match(body.contents[0].parts[0].text, /Ẹ káàárọ̀/);

  assert.equal(result.mimeType, 'audio/wav');
  assert.equal(result.audio.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(result.audio.readUInt32LE(24), 24_000);
  assert.deepEqual(result.audio.subarray(44), pcm);
});

test('speech synthesis rejects empty, oversized and audio-less requests', async () => {
  await assert.rejects(synthesizeSpeech({ text: '   ', config: VOICE_TEST_CONFIG }), /Add a phrase/);
  await assert.rejects(
    synthesizeSpeech({ text: 'a'.repeat(1_001), config: VOICE_TEST_CONFIG }),
    /1,000 characters/,
  );
  await assert.rejects(
    synthesizeSpeech({
      text: 'Hello',
      config: VOICE_TEST_CONFIG,
      fetchImpl: async () => geminiResponse([{ text: 'no audio here' }]),
    }),
    /no audio/,
  );
});

test('voice service failures are reported with friendly statuses', async () => {
  await assert.rejects(
    synthesizeSpeech({
      text: 'Hello',
      config: VOICE_TEST_CONFIG,
      fetchImpl: async () => new Response('{}', { status: 401 }),
    }),
    (error) => error.statusCode === 503 && /credentials/.test(error.message),
  );

  await assert.rejects(
    synthesizeSpeech({
      text: 'Hello',
      config: VOICE_TEST_CONFIG,
      fetchImpl: async () => new Response('{}', { status: 429 }),
    }),
    (error) => error.statusCode === 429 && /busy/.test(error.message),
  );

  await assert.rejects(
    synthesizeSpeech({
      text: 'Hello',
      config: VOICE_TEST_CONFIG,
      fetchImpl: async () => {
        throw Object.assign(new Error('offline'), { name: 'TimeoutError' });
      },
    }),
    /took too long/,
  );
});

test('transcription sends the recording inline and returns the words', async () => {
  let received;
  const result = await transcribeAudio({
    audio: Buffer.from('fake-webm-bytes'),
    mimeType: 'audio/webm',
    language: 'ig',
    config: VOICE_TEST_CONFIG,
    fetchImpl: async (url, options) => {
      received = { url: String(url), options };
      return geminiResponse([{ text: ' Kedu ka ị mere? ' }]);
    },
  });

  assert.equal(received.url, 'https://gemini.example.test/v1beta/models/gemini-audio-test:generateContent');
  const body = JSON.parse(received.options.body);
  assert.match(body.contents[0].parts[0].text, /Igbo/);
  assert.equal(body.contents[0].parts[1].inlineData.mimeType, 'audio/webm');
  assert.equal(body.contents[0].parts[1].inlineData.data, Buffer.from('fake-webm-bytes').toString('base64'));
  assert.equal(result.text, 'Kedu ka ị mere?');
});

test('transcription rejects missing audio and silence', async () => {
  await assert.rejects(transcribeAudio({ audio: Buffer.alloc(0), config: VOICE_TEST_CONFIG }), /Record a phrase/);
  await assert.rejects(
    transcribeAudio({
      audio: Buffer.from('x'),
      config: VOICE_TEST_CONFIG,
      fetchImpl: async () => geminiResponse([{ text: '   ' }]),
    }),
    (error) => error.statusCode === 422,
  );
});

test('translation returns only the translated text', async () => {
  const result = await translateText({
    text: 'Good morning',
    sourceLanguage: 'en',
    targetLanguage: 'yo',
    config: VOICE_TEST_CONFIG,
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body);
      assert.match(body.contents[0].parts[0].text, /English to Yorùbá/);
      return geminiResponse([{ text: ' "Ẹ káàárọ̀" ' }]);
    },
  });

  assert.equal(result.translatedText, 'Ẹ káàárọ̀');
  assert.equal(result.provider, 'Gemini');
  assert.equal(result.targetLanguage, 'yo');
});
