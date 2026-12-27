import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cachedReferenceVoice,
  clearReferenceVoiceCache,
  isTonalLanguage,
  referenceVoiceOverride,
  rememberReferenceVoice,
  scoreReference,
} from '../src/server/speechReference.js';
import { acousticProfileFromWav } from '../src/server/wavAcoustic.js';
import { improveToneReference } from '../api/plotweaver/[...path].js';

function wavFromSegments(segments, { sampleRate = 16_000, secondsPerSegment = 0.32 } = {}) {
  const perSegment = Math.floor(sampleRate * secondsPerSegment);
  const count = perSegment * segments.length;
  const buffer = Buffer.alloc(44 + count * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + count * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(count * 2, 40);
  let index = 0;
  for (const frequency of segments) {
    for (let frame = 0; frame < perSegment; frame += 1) {
      const value = Math.sin((2 * Math.PI * frequency * frame) / sampleRate) * 0.3;
      buffer.writeInt16LE(Math.round(value * 32767), 44 + index * 2);
      index += 1;
    }
  }
  return buffer;
}

test('a wav from the voice provider becomes an acoustic profile', () => {
  const profile = acousticProfileFromWav(wavFromSegments([200, 200]));
  assert.ok(profile);
  assert.ok(profile.frames > 0);
  assert.ok(profile.pitchSamples.length > 0);
  assert.ok(profile.durationMs > 500);
});

test('a steady level-tone reference passes', () => {
  const result = scoreReference({ audio: wavFromSegments([200, 200]), text: 'Omi', language: 'yo' });
  assert.equal(result.verified, true);
  assert.equal(result.score, 100);
  assert.equal(result.status, 'passed');
});

test('a reference that jumps between syllables fails', () => {
  const result = scoreReference({ audio: wavFromSegments([300, 120]), text: 'Omi', language: 'yo' });
  assert.equal(result.verified, true);
  assert.equal(result.score < 70, true);
  assert.equal(result.status, 'needs_improvement');
});

test('non-tonal languages are not scored for tone', () => {
  assert.equal(isTonalLanguage('yo'), true);
  assert.equal(isTonalLanguage('en'), false);
  assert.equal(scoreReference({ audio: wavFromSegments([200, 200]), text: 'hello', language: 'en' }), null);
});

test('a learned reference voice is remembered per phrase', () => {
  clearReferenceVoiceCache();
  assert.equal(cachedReferenceVoice('yo', 'Omi'), '');
  rememberReferenceVoice('yo', 'Omi', 'ayomide');
  assert.equal(cachedReferenceVoice('yo', 'omi'), 'ayomide');
  clearReferenceVoiceCache();
  assert.equal(cachedReferenceVoice('yo', 'Omi'), '');
});

test('a tone-consistent reference voice replaces a bad default', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  clearReferenceVoiceCache();
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    calls.push(href);
    if (href.includes('/voices')) {
      return new Response(JSON.stringify([
        { voice_id: 'ayomide', native_languages: ['yo'], is_native: true },
        { voice_id: 'folake', native_languages: ['yo'], is_native: true },
      ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (href.includes('/transcriptions')) {
      return new Response(JSON.stringify({ text: 'Omi' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (href.includes('/speech')) {
      const body = JSON.parse(options.body || '{}');
      const audio = body.voice_id === 'ayomide' ? wavFromSegments([200, 200]) : wavFromSegments([300, 120]);
      return new Response(audio, {
        status: 200,
        headers: { 'content-type': 'audio/wav', 'x-voice': body.voice_id },
      });
    }
    throw new Error(`Unexpected fetch: ${href}`);
  };
  try {
    const upstream = {
      ok: true,
      status: 200,
      contentType: 'audio/wav',
      audio: wavFromSegments([300, 120]),
      headers: new Headers({ 'x-voice': 'folake' }),
    };
    const chosen = await improveToneReference({
      upstream,
      apiKey: 'test-key',
      language: 'yo',
      text: 'Omi',
      body: JSON.stringify({ text: 'Omi', language: 'yo' }),
    });
    assert.ok(chosen);
    assert.equal(chosen.headers.get('x-voice'), 'ayomide');
    assert.equal(calls.filter((href) => href.includes('/speech')).length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    clearReferenceVoiceCache();
  }
});

test('a reference with the right tone but the wrong word tries another voice', async () => {
  const originalFetch = globalThis.fetch;
  let transcriptions = 0;
  clearReferenceVoiceCache();
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    if (href.includes('/voices')) {
      return new Response(JSON.stringify([
        { voice_id: 'ayomide', native_languages: ['yo'], is_native: true },
        { voice_id: 'folake', native_languages: ['yo'], is_native: true },
      ]), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (href.includes('/transcriptions')) {
      transcriptions += 1;
      return new Response(JSON.stringify({ text: transcriptions === 1 ? 'ie' : 'ajá mi' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (href.includes('/speech')) {
      const body = JSON.parse(options.body || '{}');
      return new Response(wavFromSegments([200, 300, 200]), {
        status: 200,
        headers: { 'content-type': 'audio/wav', 'x-voice': body.voice_id },
      });
    }
    throw new Error(`Unexpected fetch: ${href}`);
  };
  try {
    const upstream = {
      ok: true,
      status: 200,
      contentType: 'audio/wav',
      audio: wavFromSegments([200, 300, 200]),
      headers: new Headers({ 'x-voice': 'folake' }),
    };
    const chosen = await improveToneReference({
      upstream,
      apiKey: 'test-key',
      language: 'yo',
      text: 'Ajá mi',
      body: JSON.stringify({ text: 'Ajá mi', language: 'yo' }),
    });
    assert.ok(chosen);
    assert.equal(chosen.headers.get('x-voice'), 'ayomide');
    assert.ok(transcriptions >= 2);
  } finally {
    globalThis.fetch = originalFetch;
    clearReferenceVoiceCache();
  }
});

test('hand-checked short words keep their chosen voice', () => {
  assert.equal(referenceVoiceOverride('yo', 'Ilé'), 'ayomide');
  assert.equal(referenceVoiceOverride('yo', 'Rìn'), 'aderonke');
  assert.equal(referenceVoiceOverride('yo', 'Ìtàn'), 'ayomide');
  assert.equal(referenceVoiceOverride('yo', 'Orúkọ mi ni Adé'), 'aderonke');
  assert.equal(referenceVoiceOverride('yo', 'Pupa'), 'folake');
  assert.equal(referenceVoiceOverride('yo', 'Báwo ni'), '');
});
