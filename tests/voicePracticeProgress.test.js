import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getVoicePracticeCompletionKey,
  hasVoicePracticeCompletion,
  recordVoicePracticeCompletion,
} from '../src/voicePracticeProgress.js';

const yorubaLesson = { language: 'yoruba', level: 'beginner', grade: 'kindergarten', lessonId: 1 };

test('voice lesson completion is scoped to its language, level, and learning path', () => {
  const completed = recordVoicePracticeCompletion({}, yorubaLesson, 'Ẹ káàárọ̀', '2026-01-01T00:00:00.000Z');

  assert.equal(getVoicePracticeCompletionKey(yorubaLesson), 'voice:yoruba:beginner:kindergarten:1');
  assert.equal(hasVoicePracticeCompletion(completed, yorubaLesson), true);
  assert.equal(hasVoicePracticeCompletion(completed, { ...yorubaLesson, language: 'igbo' }), false);
  assert.equal(hasVoicePracticeCompletion(completed, { ...yorubaLesson, grade: 'primary' }), false);
});

test('only a real non-empty transcription can complete a lesson, without inventing a score', () => {
  const completed = recordVoicePracticeCompletion({}, yorubaLesson, '  ');
  assert.deepEqual(completed, {});

  const recorded = recordVoicePracticeCompletion({}, yorubaLesson, '  Ẹ káàárọ̀  ', '2026-01-01T00:00:00.000Z');
  const result = recorded[getVoicePracticeCompletionKey(yorubaLesson)];

  assert.equal(result.transcript, 'Ẹ káàárọ̀');
  assert.equal(result.method, 'transcription');
  assert.equal('score' in result, false);
});

test('legacy lesson completion is retained only when it contains a matching language transcript', () => {
  const legacy = { 1: { language: 'yo', transcript: 'Ẹ káàárọ̀', score: 90 } };
  assert.equal(hasVoicePracticeCompletion(legacy, yorubaLesson), true);
  assert.equal(hasVoicePracticeCompletion(legacy, { ...yorubaLesson, language: 'igbo' }), false);
  assert.equal(hasVoicePracticeCompletion({ 1: { language: 'yo', score: 90 } }, yorubaLesson), false);
});
