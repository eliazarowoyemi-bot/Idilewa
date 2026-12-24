import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

/**
 * The Plotweaver subscription is only worth paying for if every surface that
 * speaks, listens or clones a voice actually reaches it. These checks follow the
 * wiring from the pages to the shared client so a page cannot quietly grow its
 * own provider again.
 */
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the voice API asks the paid studio first and keeps the fallback behind it', async () => {
  const source = await read('api/plotweaver/[...path].js');
  const studioCall = source.indexOf('const upstream = await callUpstream({');
  const fallbackCall = source.indexOf('await serveWithFallbackVoiceService({ path, body, res })');
  assert.ok(studioCall > 0, 'the speech path must call Plotweaver');
  assert.ok(fallbackCall > studioCall, 'the fallback voice service must only run after Plotweaver');
  assert.match(source, /maxBodyBytes: MAX_REQUEST_BYTES/);
  assert.match(source, /path === 'status'/);
  assert.match(source, /isSameOrigin\(req\)/);
  assert.match(source, /rights_confirmed/);
  assert.match(source, /\['builtin', 'cloned'\]/);
});

test('pages name the provider that spoke instead of guessing', async () => {
  const app = await read('app.js');
  assert.match(app, /voiceProviderLabel/);
  assert.match(app, /getPlotweaverVoices\(\{ type: 'cloned' \}\)/);
  assert.match(app, /return blob\.provider === 'idilewa' \? 'idilewa' : 'plotweaver'/);
});

test('Ijiroro can read its answers aloud through the same voice service', async () => {
  const lab = await read('src/languageLab.js');
  assert.match(lab, /data-idilewa-voice-replies/);
  assert.match(lab, /speakTutorReply\(result\.reply, language\)/);
  assert.match(lab, /speakTutorReply\(reply\.speech\?\.text \|\| reply\.text/);
  assert.match(lab, /localStorage\?\.setItem\(TUTOR_VOICE_KEY/);
});

test('the Development Centre speaks and transcribes through the voice service', async () => {
  const studio = await read('src/development-center/components/VoiceStudio.tsx');
  assert.match(studio, /from '\.\.\/\.\.\/voiceClient\.js'/);
  assert.match(studio, /synthesizeSpeech\(/);
  assert.match(studio, /transcribeSpeech\(/);
  assert.match(studio, /getPlotweaverLanguages\('tts'\)/);
  assert.match(studio, /preset: 'voice'/);

  const sounds = await read('src/development-center/components/SoundsEditor.tsx');
  assert.match(sounds, /import \{ VoiceStudio \}/);
  assert.match(sounds, /<VoiceStudio onAddSound=\{onAddSound\} \/>/);

  const app = await read('src/development-center/App.tsx');
  assert.match(app, /onAddSound=\{\(snd: SoundAsset\) => \{/);
});

test('a saved voice clip plays as a clip rather than a synth preset', async () => {
  const audio = await read('src/development-center/utils/audio.ts');
  assert.match(audio, /if \(sound\.src\) \{/);
  assert.match(audio, /new Audio\(sound\.src\)/);
});
