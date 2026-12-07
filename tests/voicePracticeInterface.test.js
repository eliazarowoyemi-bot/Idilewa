import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const styleSource = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const suppliedArtwork = await readFile(new URL('../public/assets/voice-practice-reference.jpeg', import.meta.url));

test('the redesigned lesson uses the supplied artwork and exposes all four language choices', () => {
  const practicePage = appSource.slice(
    appSource.indexOf("} else if (page === 'voice-practice' && activeLesson)"),
    appSource.indexOf("} else if (page === 'voice-text-to-speech')"),
  );

  assert.equal(suppliedArtwork.subarray(0, 2).toString('hex'), 'ffd8');
  assert.match(practicePage, /voice-practice-reference\.jpeg/);
  assert.match(practicePage, /voice-practice-mobile-art/);
  for (const language of ['Yorùbá', 'Igbo', 'Hausa', 'Swahili']) {
    assert.ok(practicePage.includes(language), `${language} should be selectable`);
  }
  assert.match(practicePage, /data-action="trainer-start-record"/);
  assert.match(practicePage, /data-action="trainer-stop-record"/);
  assert.match(practicePage, /data-action="voice-practice-play-speech"/);
  assert.match(practicePage, /aria-live="polite"/);
});

test('recording is transcribed from the active microphone and the waveform reads live audio samples', () => {
  assert.match(appSource, /transcribeWithPlotweaver\(recording, language\)/);
  assert.match(appSource, /getByteTimeDomainData\(samples\)/);
  assert.match(appSource, /cancelVoicePracticeForNavigation\(\)/);
  assert.match(appSource, /voicePracticeRouteKey\(location\)/);
});

test('voice lessons gate on the scoped transcript and never assign a mock pronunciation score', () => {
  assert.match(appSource, /hasVoicePracticeCompletion\(state\.trainer\.completed, previousContext\)/);
  assert.match(appSource, /recordVoicePracticeCompletion\(/);
  assert.match(appSource, /audioScore: null/);
  assert.doesNotMatch(appSource, /audioScore:\s*90|score:\s*90/);
  assert.match(styleSource, /@media \(max-width: 560px\) \{[\s\S]*?\.voice-practice-language-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
  assert.match(styleSource, /\.voice-practice-mobile-art \{\s*display: none;\s*\}/);
  assert.match(styleSource, /\.voice-practice-stage \.sr-only\s*\{\s*position: absolute;/);
  assert.match(styleSource, /@media \(max-width: 900px\) \{[\s\S]*?\.voice-practice-mobile-art \{[\s\S]*?background-image: url\("\/assets\/voice-practice-reference\.jpeg"\);/);
});
