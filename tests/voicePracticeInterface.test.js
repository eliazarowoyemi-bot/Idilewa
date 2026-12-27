import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const styleSource = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const suppliedArtwork = await readFile(new URL('../public/assets/aistudio/v5-m-vocabulary-800_02233b01.webp', import.meta.url));

test('the redesigned lesson uses the supplied artwork and exposes all four language choices', () => {
  const practicePage = appSource.slice(
    appSource.indexOf("} else if (page === 'voice-practice' && activeLesson)"),
    appSource.indexOf("} else if (page === 'voice-text-to-speech')"),
  );

  assert.equal(suppliedArtwork.subarray(0, 4).toString(), 'RIFF');
  assert.equal(suppliedArtwork.subarray(8, 12).toString(), 'WEBP');
  assert.match(practicePage, /v5-m-vocabulary-800_02233b01\.webp/);
  assert.match(practicePage, /voice-practice-reference-header/);
  assert.match(practicePage, /voice-practice-bottom/);
  assert.match(practicePage, /voice-practice-next/);
  for (const language of ['Yorùbá', 'Igbo', 'Hausa', 'Swahili']) {
    assert.ok(practicePage.includes(language), `${language} should be selectable`);
  }
  assert.match(practicePage, /data-action="trainer-start-record"/);
  assert.match(practicePage, /data-action="trainer-stop-record"/);
  assert.match(practicePage, /data-action="voice-practice-play-speech"/);
  assert.match(practicePage, /aria-live="polite"/);
  const navigation = appSource.slice(
    appSource.indexOf('function renderVoicePracticeLessonNavigation'),
    appSource.indexOf('function renderVoiceFeaturePage')
  );
  assert.doesNotMatch(navigation, /\$\{next\}/);
});

test('recording is transcribed from the active microphone and the waveform reads live audio samples', () => {
  assert.match(appSource, /transcribeSpeech\(recording, language\)/);
  assert.match(appSource, /getByteTimeDomainData\(samples\)/);
  assert.match(appSource, /cancelVoicePracticeForNavigation\(\)/);
  assert.match(appSource, /voicePracticeRouteKey\(location\)/);
});

test('voice lessons gate on the scoped assessment and only store a measured score', () => {
  assert.match(appSource, /hasVoicePracticeCompletion\(state\.trainer\.completed, previousContext\)/);
  assert.match(appSource, /recordVoicePracticeCompletion\(/);
  assert.match(appSource, /assessSpeech\(/);
  assert.match(appSource, /renderSpeechScorecard\(/);
  assert.match(appSource, /audioScore: Number\.isFinite\(result\.overall\) \? result\.overall : null/);
  assert.doesNotMatch(appSource, /audioScore:\s*90|score:\s*90/);
  assert.match(styleSource, /@media \(max-width: 600px\)[\s\S]*?\.voice-practice-page \.voice-practice-language-grid[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(styleSource, /\.voice-practice-page \.voice-practice-card \{[\s\S]*?max-width: 1080px;[\s\S]*?grid-template-columns: minmax\(260px, \.78fr\)/);
  assert.match(styleSource, /\.voice-practice-page \.voice-practice-audio-controls/);
  assert.match(styleSource, /@media \(max-width: 600px\)[\s\S]*?\.voice-practice-page \.voice-practice-bottom \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
  assert.doesNotMatch(styleSource, /\.voice-practice-page \.voice-practice-waveform-panel \{ display: none; \}/);
  assert.match(styleSource, /@media \(max-width: 600px\)[\s\S]*?\.voice-practice-page \.voice-practice-next \{[\s\S]*?white-space: normal/);
});
