import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  assessPronunciation,
  compareContourTones,
  fluencyFromAcoustic,
  normalizedPitchLevels,
  soundAccuracyFor,
  speechSoundUnits,
} from '../src/speechAssessment.js';
import {
  assessSpeech,
  clearAssessmentCache,
  createAcousticCapture,
  isSilentAcoustic,
  speechAudioConstraints,
  speechRecorderOptions,
} from '../src/voiceAssessment.js';
import { detectPitch, frameRms } from '../src/pitchAnalysis.js';
import { renderSpeechScorecard } from '../src/speechScorecard.js';
import { awardSpeechXp } from '../src/server/learningXp.js';

function toneAcoustic(levels) {
  const pitchSamples = levels.flatMap((level) => Array.from({ length: 12 }, () => 100 + level * 45));
  return {
    durationMs: 1_400,
    voicedRatio: 0.8,
    averageRms: 0.12,
    peakRms: 0.4,
    pitchSamples,
  };
}

test('a clean repeat passes and awards ten XP', () => {
  const result = assessPronunciation({
    expected: 'Ẹ káàsán',
    recognised: 'Ẹ káàsán',
    language: 'yo-NG',
    acoustic: toneAcoustic([1, 2, 0, 2]),
    translation: 'Good afternoon',
  });
  assert.equal(result.status, 'passed');
  assert.equal(result.passed, true);
  assert.equal(result.xpAwarded, 10);
  assert.equal(result.wordAccuracy, 100);
  assert.ok(result.toneAccuracy >= 70);
  assert.equal(result.language, 'yo');
  assert.equal(result.translation, 'Good afternoon');
});

test('correct words with the wrong tones do not pass', () => {
  const result = assessPronunciation({
    expected: 'Ẹ káàsán',
    recognised: 'E kaasan',
    language: 'yo',
    acoustic: toneAcoustic([2, 2, 2, 2]),
  });
  assert.equal(result.wordAccuracy, 100);
  assert.equal(result.toneVerified, true);
  assert.equal(result.toneAccuracy < 70, true);
  assert.equal(result.status, 'needs_improvement');
  assert.equal(result.passed, false);
  assert.equal(result.xpAwarded, 0);
  assert.match(result.guidance, /tone/i);
});

test('a dropped consonant from the recogniser still matches a measured word', () => {
  const ile = assessPronunciation({
    expected: 'Ilé',
    recognised: 'ie',
    language: 'yo',
    acoustic: toneAcoustic([1, 2]),
  });
  assert.equal(ile.wordAccuracy, 100);
  assert.equal(ile.soundAccuracy, 100);
  assert.equal(ile.status, 'passed');
  const story = assessPronunciation({
    expected: 'Ìtàn',
    recognised: 'ịta',
    language: 'yo',
    acoustic: toneAcoustic([0, 0]),
  });
  assert.equal(story.wordAccuracy, 100);
  assert.equal(story.status, 'passed');
});

test('a measured b/d confusion in a name still matches its word', () => {
  const result = assessPronunciation({
    expected: 'Orúkọ mi ni Adé',
    recognised: 'orúkọ mi ni abe',
    language: 'yo',
    acoustic: toneAcoustic([1, 2, 1, 2]),
  });
  assert.equal(result.wordAccuracy, 100);
  assert.equal(result.words[3].correct, true);
});

test('a measured Yorùbá p variant still matches its word', () => {
  const result = assessPronunciation({
    expected: 'Pupa',
    recognised: 'ukpa',
    language: 'yo',
    acoustic: toneAcoustic([1, 1]),
  });
  assert.equal(result.wordAccuracy, 100);
  assert.equal(result.soundAccuracy, 100);
  assert.equal(result.status, 'passed');
  const different = assessPronunciation({
    expected: 'Pupa',
    recognised: 'Báwo ni',
    language: 'yo',
    acoustic: toneAcoustic([1, 1]),
  });
  assert.equal(different.wordAccuracy, 0);
  assert.equal(different.status, 'needs_improvement');
});

test('a tonal phrase cannot pass without a tone it can verify', () => {
  const result = assessPronunciation({
    expected: 'Ẹ káàsán',
    recognised: 'Ẹ káàsán',
    language: 'yo',
  });
  assert.equal(result.wordAccuracy, 100);
  assert.equal(result.toneVerified, false);
  assert.equal(result.status, 'needs_improvement');
  assert.equal(result.xpAwarded, 0);
  assert.match(result.guidance, /tones/i);
});

test('wrong words fail even when the tone shape is plausible', () => {
  const result = assessPronunciation({
    expected: 'Ẹ káàsán',
    recognised: 'Báwo ni',
    language: 'yo',
    acoustic: toneAcoustic([1, 2, 1, 2]),
  });
  assert.equal(result.status, 'needs_improvement');
  assert.equal(result.wordAccuracy < 60, true);
  assert.equal(result.xpAwarded, 0);
});

test('silence is reported as no speech instead of a pass', () => {
  const result = assessPronunciation({
    expected: 'Ẹ káàsán',
    recognised: '',
    language: 'yo',
    acoustic: { durationMs: 900, voicedRatio: 0.01, averageRms: 0, peakRms: 0.01, pitchSamples: [] },
  });
  assert.equal(result.status, 'no_speech');
  assert.equal(result.passed, false);
  assert.equal(result.clarity, 0);
  assert.equal(result.xpAwarded, 0);
  assert.match(result.guidance, /microphone|no speech/i);
});

test('voice activity lifts a truncated transcript over the pass line', () => {
  const result = assessPronunciation({
    expected: 'Ẹ káàsán',
    recognised: 'kaasan',
    language: 'yo',
    acoustic: toneAcoustic([1, 2, 0, 2]),
  });
  assert.equal(result.status, 'passed');
  assert.equal(result.wordAccuracy >= 70, true);
});

test('a transcriber that splits one Yorùbá word still matches it', () => {
  const result = assessPronunciation({
    expected: 'Ẹ káàsán',
    recognised: 'ẹ ká san',
    language: 'yo',
    acoustic: toneAcoustic([1, 2, 0, 2]),
  });
  assert.equal(result.wordAccuracy, 100);
  assert.equal(result.words[1].correct, true);
  assert.equal(result.words[1].recognised, 'kasan');
  const missing = assessPronunciation({
    expected: 'Ẹ káàsán',
    recognised: 'ẹ ká',
    language: 'yo',
    acoustic: toneAcoustic([1, 2, 0, 2]),
  });
  assert.ok(missing.wordAccuracy < 80);
});

test('sound accuracy catches a dropped syllable and flow follows pace and voice', () => {
  assert.deepEqual(speechSoundUnits('Ẹ káàsán'), ['e', 'kaa', 'sa', 'n']);
  assert.deepEqual(speechSoundUnits('ẹ káa sán'), ['e', 'kaa', 'sa', 'n']);
  assert.equal(soundAccuracyFor('Ẹ káàsán', 'Ẹ káàsán'), 100);
  assert.equal(soundAccuracyFor('Ẹ káàsán', 'ẹ káa sán'), 100);
  assert.ok(soundAccuracyFor('Ẹ káàsán', 'káàsán') < 100);
  assert.ok(soundAccuracyFor('Ẹ káàsán', 'Báwo ni') < 50);
  const steady = fluencyFromAcoustic({ durationMs: 900, voicedRatio: 0.8 }, 4);
  const gappy = fluencyFromAcoustic({ durationMs: 4_000, voicedRatio: 0.15 }, 4);
  assert.ok(steady > gappy);
  assert.equal(fluencyFromAcoustic(null, 4), null);
});

test('a short word passes when its measured pitch rise matches the tone', () => {
  const result = assessPronunciation({
    expected: 'Ilé',
    recognised: 'Ilé',
    language: 'yo',
    acoustic: { durationMs: 800, voicedRatio: 0.8, averageRms: 0.1, peakRms: 0.3, pitchSamples: [140, 150, 160, 170] },
  });
  assert.equal(result.toneVerified, true);
  assert.equal(result.toneAccuracy, 100);
  assert.equal(result.status, 'passed');
});

test('a short word with no measurable pitch does not pass on tone marks alone', () => {
  const result = assessPronunciation({
    expected: 'Ilé',
    recognised: 'Ilé',
    language: 'yo',
    acoustic: { durationMs: 800, voicedRatio: 0.8, averageRms: 0.1, peakRms: 0.3, pitchSamples: [140, 142, 141, 140] },
  });
  assert.equal(result.toneVerified, false);
  assert.equal(result.toneAccuracy, null);
  assert.equal(result.status, 'needs_improvement');
  assert.match(result.guidance, /tones/i);
});

test('a one-syllable level tone passes when it stays steady', () => {
  const result = assessPronunciation({
    expected: 'Rìn',
    recognised: 'Rìn',
    language: 'yo',
    acoustic: toneAcoustic([1]),
  });
  assert.equal(result.toneVerified, true);
  assert.equal(result.toneAccuracy, 100);
  assert.equal(result.status, 'passed');
});

test('a one-syllable tone that slides through the syllable retries', () => {
  const result = assessPronunciation({
    expected: 'Rìn',
    recognised: 'Rìn',
    language: 'yo',
    acoustic: toneAcoustic([1, 4]),
  });
  assert.equal(result.toneVerified, true);
  assert.equal(result.toneAccuracy < 70, true);
  assert.equal(result.status, 'needs_improvement');
});

test('a level tone passes when the voice stays steady', () => {
  const result = assessPronunciation({
    expected: 'Omi',
    recognised: 'Omi',
    language: 'yo',
    acoustic: toneAcoustic([1, 1, 1, 1]),
  });
  assert.equal(result.toneVerified, true);
  assert.equal(result.toneAccuracy, 100);
  assert.equal(result.status, 'passed');
});

test('a level tone fails when the voice jumps between syllables', () => {
  const result = assessPronunciation({
    expected: 'Omi',
    recognised: 'Omi',
    language: 'yo',
    acoustic: toneAcoustic([2, 2, 0, 0]),
  });
  assert.equal(result.toneVerified, true);
  assert.equal(result.toneAccuracy < 70, true);
  assert.equal(result.status, 'needs_improvement');
  assert.match(result.guidance, /level/i);
});

test('tone comparison normalises the speaker register', () => {
  const target = [{ tone: 'M' }, { tone: 'H' }, { tone: 'M' }, { tone: 'L' }];
  const highVoice = [200, 260, 200, 160];
  const lowVoice = [100, 140, 100, 70];
  const high = normalizedPitchLevels(highVoice).map((value) => Math.round(value * 10) / 10);
  const low = normalizedPitchLevels(lowVoice).map((value) => Math.round(value * 10) / 10);
  assert.deepEqual(high, low);
  assert.equal(compareContourTones(target, highVoice).accuracy, 100);
  assert.equal(compareContourTones(target, lowVoice).accuracy, 100);
});

test('each supported tone language keeps its own diacritics, and Kiswahili is not scored for tone', () => {
  const igbo = assessPronunciation({
    expected: 'Ndeewo',
    recognised: 'Ndeewo',
    language: 'ig-NG',
    acoustic: toneAcoustic([1, 1, 2, 2]),
  });
  const hausa = assessPronunciation({
    expected: 'Ina kwana',
    recognised: 'Ina kwana',
    language: 'ha-NG',
    acoustic: toneAcoustic([1, 1, 2, 2]),
  });
  const swahili = assessPronunciation({
    expected: 'Habari ya asubuhi',
    recognised: 'Habari ya asubuhi',
    language: 'sw-KE',
    acoustic: toneAcoustic([1, 1, 2, 2]),
  });
  assert.equal(igbo.language, 'ig');
  assert.equal(hausa.language, 'ha');
  assert.equal(swahili.language, 'sw');
  assert.equal(swahili.toneAccuracy, null);
  assert.equal(swahili.status, 'passed');
});

test('pitch detection finds a voiced sine wave and ignores silence', () => {
  const sampleRate = 16_000;
  const frame = new Float32Array(1024);
  for (let index = 0; index < frame.length; index += 1) {
    frame[index] = Math.sin((2 * Math.PI * 180 * index) / sampleRate) * 0.4;
  }
  const pitch = detectPitch(frame, sampleRate);
  assert.ok(pitch >= 170 && pitch <= 195, `expected ~180 Hz, received ${pitch}`);
  assert.ok(frameRms(frame) > 0.1);
  assert.equal(detectPitch(new Float32Array(1024), sampleRate), 0);
});

test('the scorecard renders every metric, the tone trace and an escaped phrase', () => {
  const result = assessPronunciation({
    expected: 'Ẹ káàsán',
    recognised: 'Ẹ káàsán',
    language: 'yo',
    acoustic: toneAcoustic([1, 2, 0, 2]),
  });
  result.expected = '<script>Ẹ káàsán</script>';
  const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
  const html = renderSpeechScorecard(result, { escape });
  assert.match(html, /data-status="pass"/);
  assert.match(html, /Overall/);
  assert.match(html, /Words/);
  assert.match(html, /Tones/);
  assert.match(html, /Sounds/);
  assert.match(html, /Flow/);
  assert.match(html, /Clarity/);
  assert.match(html, /\+10 XP/);
  assert.match(html, /speech-score__trace-expected/);
  assert.match(html, /speech-score__trace-heard/);
  assert.ok(!html.includes('<script>'));
  assert.match(html, /&lt;script&gt;/);
});

async function withServer(handler, run) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('the browser client posts one multipart recording and returns the server verdict', async () => {
  let received = '';
  let authorization = '';
  await withServer(async (req, res) => {
    authorization = req.headers.authorization || '';
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received = Buffer.concat(chunks).toString('utf8');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      expected: 'Ẹ káàsán',
      recognised: 'Ẹ káàsán',
      language: 'yo',
      wordAccuracy: 96,
      toneAccuracy: 92,
      clarity: 94,
      status: 'passed',
      xpAwarded: 10,
    }));
  }, async (base) => {
    const recording = new Blob(['practice audio'], { type: 'audio/webm' });
    const result = await assessSpeech({
      recording,
      expected: 'Ẹ káàsán',
      language: 'yo-NG',
      lessonId: 3,
      lessonKey: 'yo:beginner:3',
      accessToken: 'learner-token',
      acoustic: { durationMs: 1_200, voicedRatio: 0.8, pitchSamples: [140, 180] },
      window: { fetch: (path, init) => fetch(`${base}${path}`, init) },
    });
    assert.equal(result.status, 'passed');
    assert.equal(result.wordAccuracy, 96);
  });
  assert.match(received, /name="audio"/);
  assert.match(received, /name="expected"/);
  assert.match(received, /name="language"/);
  assert.match(received, /name="lessonId"/);
  assert.match(received, /name="lessonKey"/);
  assert.match(received, /name="acoustic"/);
  assert.equal(authorization, 'Bearer learner-token');
});

test('acoustic capture resumes a suspended audio context', () => {
  let resumed = 0;
  let closed = 0;
  const analyser = {
    fftSize: 0,
    getFloatTimeDomainData(buffer) {
      buffer.fill(0);
    },
  };
  const context = {
    state: 'suspended',
    sampleRate: 16_000,
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    },
    createAnalyser() {
      return analyser;
    },
    resume() {
      resumed += 1;
      this.state = 'running';
      return Promise.resolve();
    },
    close() {
      closed += 1;
      this.state = 'closed';
      return Promise.resolve();
    },
  };
  const windowStub = {
    AudioContext: function AudioContext() { return context; },
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  };
  const capture = createAcousticCapture({}, { window: windowStub, context });
  const profile = capture.stop();
  assert.equal(resumed, 1);
  assert.equal(closed, 1);
  assert.ok(profile.frames >= 1);
});

test('silent audio is refused locally before any upload', async () => {
  const acoustic = { durationMs: 2_000, voicedRatio: 0, averageRms: 0.0003, peakRms: 0.001, pitchSamples: [] };
  assert.equal(isSilentAcoustic(acoustic), true);
  let calls = 0;
  const result = await assessSpeech({
    recording: new Blob(['quiet'], { type: 'audio/webm' }),
    expected: 'Ẹ káàsán',
    language: 'yo',
    lessonKey: 'yo:local-silence',
    acoustic,
    window: { fetch: async () => { calls += 1; throw new Error('network should not be used'); } },
  });
  assert.equal(calls, 0);
  assert.equal(result.status, 'no_speech');
  assert.equal(result.localOnly, true);
  assert.equal(result.xpAwarded, 0);
  assert.match(result.xpNote, /no audio was sent/i);
  assert.equal(speechAudioConstraints().sampleRate.ideal, 16_000);
  assert.equal(speechRecorderOptions().audioBitsPerSecond, 32_000);
});

test('the same recording uploads once and does not claim XP twice', async () => {
  clearAssessmentCache();
  let calls = 0;
  await withServer((req, res) => {
    calls += 1;
    req.resume();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      expected: 'Ẹ káàsán',
      recognised: 'Ẹ káàsán',
      language: 'yo',
      wordAccuracy: 100,
      toneAccuracy: 100,
      soundAccuracy: 100,
      fluency: 100,
      clarity: 94,
      overall: 100,
      status: 'passed',
      xpAwarded: 10,
    }));
  }, async (base) => {
    const recording = new Blob(['same practice audio'], { type: 'audio/webm' });
    const args = {
      recording,
      expected: 'Ẹ káàsán',
      language: 'yo',
      lessonKey: 'yo:duplicate-test',
      acoustic: { durationMs: 1_200, voicedFrames: 70, voicedRatio: 0.8, pitchSamples: [140, 180] },
      window: { fetch: (path, init) => fetch(`${base}${path}`, init) },
    };
    const first = await assessSpeech(args);
    const second = await assessSpeech(args);
    assert.equal(first.xpAwarded, 10);
    assert.equal(second.xpAwarded, 0);
    assert.match(second.xpNote, /already checked/i);
  });
  assert.equal(calls, 1);
});

test('XP is never awarded to an anonymous caller', async () => {
  const result = await awardSpeechXp({ req: { headers: {} }, lessonId: 'yo:beginner:1' });
  assert.equal(result.awarded, 0);
  assert.match(result.note, /sign in/i);
});

test('a refused check keeps the server sentence for the learner', async () => {
  await withServer((req, res) => {
    req.resume();
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'The pronunciation check is not configured on this deployment.' }));
  }, async (base) => {
    const recording = new Blob(['practice audio'], { type: 'audio/webm' });
    await assert.rejects(
      assessSpeech({
        recording,
        expected: 'Ẹ káàsán',
        language: 'yo',
        window: { fetch: (path, init) => fetch(`${base}${path}`, init) },
      }),
      (error) => {
        assert.equal(error.status, 503);
        assert.match(error.message, /not configured/i);
        return true;
      },
    );
  });
});
