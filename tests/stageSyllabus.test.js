import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LANGUAGES,
  SYLLABUS,
  buildStageExercises,
  buildUnits,
  stageContent,
  stageMeta,
  stageName,
  stageSignature,
} from '../src/stageSyllabus.js';

test('the syllabus covers forty themed worlds and every language', () => {
  assert.equal(SYLLABUS.themes.length, 40);
  assert.ok(SYLLABUS.grammarFocuses.length >= 16);
  for (const lang of LANGUAGES) {
    for (const theme of SYLLABUS.themes) {
      const words = theme.words[lang];
      assert.ok(Array.isArray(words) && words.length >= 3, `${lang} ${theme.id}`);
      for (const [native, english, emoji] of words) {
        assert.ok(native && english && emoji, `${lang} ${theme.id}`);
      }
    }
  }
});

test('stages advance through themes, grammar and text forms', () => {
  assert.equal(stageName(0), 'Greetings & Respect · Present tense');
  assert.equal(stageName(1), 'Sounds & Pronunciation · Past tense');
  assert.equal(stageName(2), 'Introducing Yourself · Future tense');
  assert.notEqual(stageName(0), stageName(20));
  assert.match(stageName(40), /Level 2/);
  assert.equal(stageMeta(0).theme.id, 'greetings');
  assert.equal(stageMeta(0).grammar.id, 'present');
  assert.equal(stageMeta(1).grammar.id, 'past');
  assert.equal(stageMeta(2).grammar.id, 'future');
});

test('the first thousand stages have unique lesson signatures in every language', () => {
  for (const lang of LANGUAGES) {
    const seen = new Set();
    for (let index = 0; index < 1000; index += 1) {
      const signature = stageSignature(lang, index);
      assert.ok(!seen.has(signature), `${lang} repeated at stage ${index + 1}`);
      seen.add(signature);
    }
    assert.equal(seen.size, 1000);
  }
});

test('every stage builds four distinct lesson steps', () => {
  for (const lang of LANGUAGES) {
    for (const index of [0, 1, 2, 19, 20, 39, 40, 99, 499]) {
      const exercises = buildStageExercises(lang, index);
      assert.equal(exercises.length, 4);
      assert.deepEqual(exercises.map((exercise) => exercise.type), ['wordbank', 'flashcard', 'mcq', 'mcq']);
      for (const exercise of exercises) {
        assert.ok(exercise.native && exercise.english && exercise.emoji, `${lang} ${index} ${exercise.type}`);
        assert.ok(exercise.promptTitle, `${lang} ${index} ${exercise.type}`);
      }
    }
  }
});

test('grammar and reading questions have one correct answer and no duplicate option', () => {
  for (const lang of LANGUAGES) {
    for (const index of [0, 1, 7, 20, 41, 120]) {
      for (const exercise of buildStageExercises(lang, index).slice(2)) {
        const correct = exercise.options.filter((option) => option.correct);
        assert.equal(correct.length, 1, `${lang} ${index} ${exercise.promptTitle}`);
        assert.equal(new Set(exercise.options.map((option) => option.text)).size, exercise.options.length);
        assert.ok(exercise.explanation, `${lang} ${index} ${exercise.promptTitle} explanation`);
      }
    }
  }
});

test('the guidebook units are generated from the same syllabus', () => {
  const units = buildUnits(60);
  assert.equal(units.length, 12);
  assert.equal(units[0].title, 'Greetings & Respect · Introducing Yourself');
  assert.deepEqual(units[0].start, 0);
  assert.deepEqual(units[0].end, 5);
  assert.ok(units.every((unit) => unit.title && unit.desc && unit.start < unit.end));
  assert.equal(new Set(units.map((unit) => unit.title)).size, units.length);
});

test('stage content exposes the anchor, grammar example and reading form', () => {
  const content = stageContent('Yorùbá', 0);
  assert.equal(content.anchor.native, 'Ẹ káàárọ̀');
  assert.equal(content.grammarExample.native, 'Mo ń rìn');
  assert.equal(content.reading.kind, 'proverb');
  assert.match(content.toneGuide, /tone/i);
});
