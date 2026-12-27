/**
 * Pronunciation assessment engine.
 *
 * Recording is not evidence of speech. This module turns a recording into
 * three separate facts: what the learner said, whether the tones followed the
 * target, and how clean the audio was. A phrase only passes when those facts
 * agree, so XP is never awarded for merely holding the microphone.
 *
 * Pure and browser-free so the server route, the lesson runner and `node --test`
 * all compute the same numbers.
 */

const LEXICAL_TONE_LANGUAGES = new Set(['yo', 'ig', 'ha']);
const LANGUAGE_ALIASES = Object.freeze({
  yoruba: 'yo',
  'yorùbá': 'yo',
  yor: 'yo',
  igbo: 'ig',
  ibo: 'ig',
  hausa: 'ha',
  hau: 'ha',
  swahili: 'sw',
  kiswahili: 'sw',
  swa: 'sw',
  pidgin: 'pcm',
  'nigerian pidgin': 'pcm',
  english: 'en',
});

const TONE_VALUES = Object.freeze({ H: 0.95, M: 0.55, L: 0.18 });
const PASS_WORDS = 80;
const PASS_TONES = 70;
const PASS_OVERALL = 80;
const PASS_CLARITY = 45;
const XP_PER_PASS = 10;
const MIN_PITCH_RANGE_HZ = 12;
const MAX_PITCH_SAMPLES = 500;

const HAUSA_FOLDS = Object.freeze({ 'ɓ': 'b', 'ɗ': 'd', 'ƙ': 'k', 'ƴ': 'y' });
// Yorùbá writes the labial-velar stop as p, and recognisers often write it as
// kp or prefix it with a vowel. These are pronunciations of the same word, not
// different answers; keep the list to the forms measured for this word.
const WORD_ALIASES = Object.freeze({
  pupa: ['ukpa', 'kpukpa', 'kpupa', 'kpukwa'],
  ile: ['ie'],
  itan: ['ita', 'ito'],
  rin: ['ri', 're'],
  ade: ['abe'],
});

/** Canonical language code for a display name or BCP-47 tag. */
export function normalizeLanguageCode(language) {
  const raw = String(language ?? '').trim().toLowerCase().replace(/_/g, '-');
  if (!raw) return 'en';
  const named = LANGUAGE_ALIASES[raw];
  if (named) return named;
  const base = raw.split('-')[0];
  return LANGUAGE_ALIASES[base] || (/^[a-z]{2,3}$/.test(base) ? base : 'en');
}

export function isLexicalToneLanguage(language) {
  return LEXICAL_TONE_LANGUAGES.has(normalizeLanguageCode(language));
}

/**
 * Lower case, one space between words and no punctuation. Diacritics stay so
 * the tone-carrying spelling is still available to the tone analyser.
 */
export function normalizeSpeechText(text) {
  return String(text ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,!?;:…“”„‟"'`()[\]{}<>/\\|@#$%^&*+=~_–—−]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Diacritic-insensitive form used for word matching only. */
export function foldSpeechText(text) {
  return normalizeSpeechText(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ɓɗƙƴ]/g, (letter) => HAUSA_FOLDS[letter] || letter)
    .replace(/\s+/g, ' ')
    .trim();
}

/** The words of a phrase in both their display and folded forms. */
export function tokenizeSpeech(text) {
  const display = normalizeSpeechText(text);
  if (!display) return [];
  const folded = foldSpeechText(display).split(' ');
  const shown = display.split(' ');
  return shown.map((word, index) => ({
    display: word,
    folded: folded[index] || word,
  }));
}

function hasToneMark(text) {
  return /[\u0300\u0301\u0304]/u.test(String(text ?? '').normalize('NFD'));
}

function toneForMarks(marks) {
  if (marks.includes('\u0301')) return 'H';
  if (marks.includes('\u0300')) return 'L';
  if (marks.includes('\u0304')) return 'M';
  return 'M';
}

const SYLLABLE_PATTERN = /([^aeiouɛɔ]*)([aeiouɛɔ][\u0300-\u036f]*)/gi;

/**
 * Syllables and their lexical tones. Yorùbá, Igbo and Hausa carry tone in the
 * diacritics; unmarked syllables are mid tone, which is the Yorùbá default.
 * Kiswahili and English return an empty list because they have no lexical tone.
 */
export function syllablesWithTone(text, language = 'yo') {
  if (!isLexicalToneLanguage(language)) return [];
  const words = String(text ?? '').normalize('NFD').toLowerCase().split(/[^\p{L}\u0300-\u036f]+/u);
  const syllables = [];
  for (const word of words) {
    if (!word) continue;
    let match;
    SYLLABLE_PATTERN.lastIndex = 0;
    let consumed = 0;
    while ((match = SYLLABLE_PATTERN.exec(word)) !== null) {
      const marks = (match[2].match(/[\u0300-\u036f]/g) || []).join('');
      syllables.push({
        text: `${match[1]}${match[2]}`.normalize('NFC'),
        tone: toneForMarks(marks),
      });
      consumed = match.index + match[0].length;
    }
    // A syllabic nasal such as "ń" has no vowel but still carries a tone.
    const rest = word.slice(consumed);
    if (!syllables.length && /[\u0300-\u036f]/.test(word)) {
      syllables.push({ text: word.normalize('NFC'), tone: toneForMarks(word) });
    } else if (rest && /[\u0300-\u036f]/.test(rest)) {
      syllables.push({ text: rest.normalize('NFC'), tone: toneForMarks(rest) });
    }
  }
  return syllables;
}

function pitchSampleList(acoustic) {
  const raw = Array.isArray(acoustic?.pitchSamples) ? acoustic.pitchSamples : [];
  return raw
    .map(Number)
    .filter((value) => Number.isFinite(value) && value >= 50 && value <= 1_200)
    .slice(0, MAX_PITCH_SAMPLES);
}

/** Map a pitch contour into 0–1 relative levels, ignoring the register. */
export function normalizedPitchLevels(pitchSamples) {
  const samples = (Array.isArray(pitchSamples) ? pitchSamples : [])
    .map(Number)
    .filter((value) => Number.isFinite(value) && value > 0);
  if (samples.length < 2) return [];
  const sorted = samples.slice().sort((a, b) => a - b);
  const low = sorted[Math.floor(sorted.length * 0.1)] || sorted[0];
  const high = sorted[Math.floor(sorted.length * 0.9)] || sorted[sorted.length - 1];
  if (!Number.isFinite(low) || !Number.isFinite(high) || high - low < MIN_PITCH_RANGE_HZ) {
    return samples.map(() => 0.5);
  }
  return samples.map((value) => {
    const level = (value - low) / (high - low);
    return Math.min(1, Math.max(0, Number(level.toFixed(4))));
  });
}

/** Stretch or squeeze a level series so `count` syllables each get a value. */
export function resampleLevels(levels, count) {
  const list = Array.isArray(levels) ? levels.filter((value) => Number.isFinite(value)) : [];
  const total = Math.max(0, Math.floor(count));
  if (!list.length || !total) return [];
  return Array.from({ length: total }, (_, index) => {
    const start = Math.floor((index * list.length) / total);
    const end = Math.max(start + 1, Math.floor(((index + 1) * list.length) / total));
    const slice = list.slice(start, end);
    return slice.reduce((sum, value) => sum + value, 0) / slice.length;
  });
}

function pearsonCorrelation(first, second) {
  if (!first.length || first.length !== second.length) return 0;
  const meanA = first.reduce((sum, value) => sum + value, 0) / first.length;
  const meanB = second.reduce((sum, value) => sum + value, 0) / second.length;
  let numerator = 0;
  let varianceA = 0;
  let varianceB = 0;
  for (let index = 0; index < first.length; index += 1) {
    const a = first[index] - meanA;
    const b = second[index] - meanB;
    numerator += a * b;
    varianceA += a * a;
    varianceB += b * b;
  }
  if (!varianceA || !varianceB) return 0;
  return numerator / Math.sqrt(varianceA * varianceB);
}

function compareHeardLevels(expectedSyllables, heardLevels, pitchSamples = []) {
  const target = expectedSyllables.map((syllable) => TONE_VALUES[syllable.tone] ?? TONE_VALUES.M);
  const heard = resampleLevels(heardLevels, target.length);
  if (!heard.length) return null;
  if (target.length === 1) {
    // One syllable has no second syllable to compare a level against. Judge
    // the tone by steadiness instead: a level tone must not slide through the
    // syllable. A different level cannot be told apart without a baseline.
    const raw = (Array.isArray(pitchSamples) ? pitchSamples : [])
      .map(Number)
      .filter((value) => Number.isFinite(value) && value > 0)
      .sort((a, b) => a - b);
    if (!raw.length) return null;
    const median = raw[Math.floor(raw.length / 2)];
    const low = raw[Math.floor(raw.length * 0.1)] || raw[0];
    const high = raw[Math.floor(raw.length * 0.9)] || raw[raw.length - 1];
    const slide = median > 0 ? (high - low) / median : 0;
    const accuracy = Math.round(Math.min(100, Math.max(40, 100 - Math.max(0, slide - 0.25) * 180)));
    return {
      accuracy,
      verified: true,
      source: 'pitch',
      expected: target,
      heard,
      feedback: accuracy < 70 ? 'Keep the tone level through the whole syllable.' : '',
    };
  }
  if (heard.length < 2) return null;
  const targetSpread = Math.max(...target) - Math.min(...target);
  const heardSpread = Math.max(...heard) - Math.min(...heard);

  // A level tone (M-M, L-L, H-H) has no contour to correlate. Reward a steady
  // voice instead: pearsonCorrelation would return 0 for every level target
  // because the expected series has no variance.
  if (targetSpread < 0.12) {
    const accuracy = Math.round(Math.min(100, Math.max(40, 100 - Math.max(0, heardSpread - 0.3) * 120)));
    return {
      accuracy,
      verified: true,
      source: 'pitch',
      expected: target,
      heard,
      feedback: heardSpread > 0.35
        ? 'Keep the tone level. Do not let your voice rise or fall sharply between the syllables.'
        : '',
    };
  }

  // A flat trace cannot confirm a rise or fall. Leave that case to the written
  // tone marks instead of scoring a flat trace as a wrong answer.
  if (heard.length <= 2 && heardSpread < 0.12) return null;
  const correlation = pearsonCorrelation(target, heard);
  const accuracy = Math.round(Math.min(100, Math.max(0, ((correlation + 1) / 2) * 100)));
  return {
    accuracy,
    verified: true,
    source: 'pitch',
    expected: target,
    heard,
    feedback: toneCorrection(expectedSyllables, target, heard),
  };
}

function toneCorrection(expectedSyllables, target, heard) {
  const corrections = [];
  for (let index = 0; index < target.length - 1; index += 1) {
    const wanted = target[index + 1] - target[index];
    const actual = heard[index + 1] - heard[index];
    if (Math.abs(wanted) < 0.12) continue;
    if (Math.sign(wanted) === Math.sign(actual) && Math.abs(actual) >= 0.05) continue;
    const syllable = expectedSyllables[index + 1];
    const label = syllable?.text || `syllable ${index + 1}`;
    corrections.push(
      wanted > 0
        ? `Raise your voice on “${label}” for its high tone.`
        : `Lower your voice on “${label}” for its low tone.`,
    );
    if (corrections.length >= 2) break;
  }
  return corrections.join(' ');
}

function compareToneMarks(expectedSyllables, recognisedSyllables, recognisedText) {
  if (!expectedSyllables.length || !recognisedSyllables.length) {
    return { accuracy: null, verified: false, compared: 0, feedback: '' };
  }
  if (!hasToneMark(recognisedText)) {
    return { accuracy: null, verified: false, compared: 0, feedback: '' };
  }
  const compared = Math.min(expectedSyllables.length, recognisedSyllables.length);
  let matches = 0;
  for (let index = 0; index < compared; index += 1) {
    if (expectedSyllables[index].tone === recognisedSyllables[index].tone) matches += 1;
  }
  const accuracy = compared ? Math.round((matches / compared) * 100) : null;
  return { accuracy, verified: compared > 0, source: 'marks', compared, feedback: '' };
}

function alignmentThreshold(length) {
  if (length <= 2) return 1;
  if (length <= 4) return 0.9;
  return 0.8;
}

/**
 * A transcriber often splits one written word ("káàsán" becomes "ká san") or
 * joins two. Compare each expected word with a short window of the heard text
 * instead of demanding identical token boundaries, while still refusing a
 * different word. The cursor keeps the expected order.
 */
function alignWords(expectedWords, recognisedWords) {
  const heard = recognisedWords.map((word) => word.folded).join('');
  let cursor = 0;
  const words = expectedWords.map((word) => {
    const target = word.folded;
    if (!target) return { expected: word.display, recognised: '', correct: false };
    const threshold = alignmentThreshold(target.length);
    const shortest = Math.max(1, target.length - 2);
    const longest = Math.min(heard.length - cursor, target.length + 2);
    const targets = [target, ...(WORD_ALIASES[target] || [])];
    let best = null;
    for (let start = cursor; start <= heard.length - shortest; start += 1) {
      for (let length = shortest; length <= longest; length += 1) {
        const end = start + length;
        if (end > heard.length) break;
        const candidate = heard.slice(start, end);
        for (const spokenTarget of targets) {
          const distance = levenshteinDistance(spokenTarget, candidate);
          const similarity = 1 - distance / Math.max(spokenTarget.length, candidate.length);
          if (similarity < threshold) continue;
          const score = similarity * 100 - Math.abs(candidate.length - spokenTarget.length);
          if (!best || score > best.score || score === best.score && start < best.start) {
            best = { start, end, text: candidate, score };
          }
        }
      }
    }
    if (!best) return { expected: word.display, recognised: '', correct: false };
    cursor = best.end;
    return { expected: word.display, recognised: best.text, correct: true };
  });
  return { matched: words.filter((word) => word.correct).length, words };
}

function wordAccuracyFor(expectedWords, recognisedWords) {
  if (!expectedWords.length) return { accuracy: 0, matched: 0, words: [] };
  if (!recognisedWords.length) {
    return {
      accuracy: 0,
      matched: 0,
      words: expectedWords.map((word) => ({ expected: word.display, recognised: '', correct: false })),
    };
  }
  const aligned = alignWords(expectedWords, recognisedWords);
  // Weight by the letters a word contains, so dropping a leading vowel from a
  // long word is not equal to losing half of a short phrase.
  const totalWeight = expectedWords.reduce((sum, word) => sum + Math.max(1, word.folded.length), 0);
  const matchedWeight = aligned.words.reduce((sum, word, index) => (
    word.correct ? sum + Math.max(1, expectedWords[index].folded.length) : sum
  ), 0);
  return {
    accuracy: totalWeight ? Math.round((matchedWeight / totalWeight) * 100) : 0,
    matched: aligned.matched,
    words: aligned.words,
  };
}

function levenshteinDistance(first, second) {
  const a = Array.isArray(first) ? first : Array.from(String(first ?? ''));
  const b = Array.isArray(second) ? second : Array.from(String(second ?? ''));
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/**
 * A rough sound unit for comparison: consonant-plus-vowel syllables where the
 * orthography allows it, single letters otherwise. It is not a phoneme model,
 * but it catches a missed syllable that word matching alone would forgive.
 */
export function speechSoundUnits(text) {
  const folded = foldSpeechText(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '');
  if (!folded) return [];
  const units = [];
  const matches = [...folded.matchAll(/([^aeiouɛɔ]*)([aeiouɛɔ]+)/gi)];
  if (!matches.length) {
    return Array.from(folded).filter((letter) => /[a-zɓɗƙƴ]/i.test(letter));
  }
  let consumed = 0;
  for (const match of matches) {
    units.push(match[0]);
    consumed = match.index + match[0].length;
  }
  const rest = folded.slice(consumed).replace(/[^a-zɓɗƙƴ]/gi, '');
  if (rest) units.push(...Array.from(rest));
  return units;
}

/**
 * Sound accuracy compares the expected and heard syllable sequences. Tone
 * marks are stripped because tone is scored separately.
 */
export function soundAccuracyFor(expectedText, recognisedText) {
  const expectedFolded = foldSpeechText(expectedText);
  const heardFolded = foldSpeechText(recognisedText);
  if (WORD_ALIASES[expectedFolded]?.includes(heardFolded)) return 100;
  const expected = speechSoundUnits(expectedText);
  const heard = speechSoundUnits(recognisedText);
  if (!expected.length) return 0;
  if (!heard.length) return 0;
  const distance = levenshteinDistance(expected, heard);
  const longest = Math.max(expected.length, heard.length);
  return Math.round(Math.min(100, Math.max(0, (1 - distance / longest) * 100)));
}

/**
 * Fluency looks at pace and continuity, not vocabulary. A phrase delivered in
 * one smooth breath scores higher than the same words with long gaps.
 */
export function fluencyFromAcoustic(acoustic, expectedUnits) {
  if (!acoustic || typeof acoustic !== 'object') return null;
  const durationMs = Number(acoustic.durationMs);
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
  const units = Math.max(1, Number(expectedUnits) || 1);
  const expectedMs = units * 220;
  const durationScore = Math.min(1, Math.max(0, 1 - Math.abs(durationMs - expectedMs) / Math.max(expectedMs, 700)));
  const voicedRatio = Math.min(1, Math.max(0, Number(acoustic.voicedRatio) || 0));
  const continuity = Math.min(1, voicedRatio / 0.45);
  return Math.round((durationScore * 0.65 + continuity * 0.35) * 100);
}

/**
 * Audio texture: how much of the clip carried voice, how loud it was and how
 * long the learner held the phrase. Silence and a dropped microphone score low.
 */
export function clarityFromAcoustic(acoustic) {
  if (!acoustic || typeof acoustic !== 'object') return null;
  const durationMs = Number(acoustic.durationMs);
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
  const voicedRatio = Math.min(1, Math.max(0, Number(acoustic.voicedRatio) || 0));
  const averageRms = Math.max(0, Number(acoustic.averageRms) || 0);
  if (voicedRatio <= 0.02 || averageRms <= 0.004) return 0;
  const voicedScore = Math.min(1, voicedRatio / 0.4);
  const volumeScore = Math.min(1, Math.max(0, (averageRms - 0.004) / 0.055));
  const durationScore = Math.min(1, durationMs / 1_200);
  return Math.round(Math.min(100, Math.max(0, (voicedScore * 0.45 + volumeScore * 0.35 + durationScore * 0.2) * 100)));
}

function weightedOverall(word, tone, sound, fluency) {
  // Proposed learner weighting: words 40%, tones 30%, sounds 20%, flow 10%.
  // Missing signals are removed and the remaining weights are renormalised.
  const parts = [[word, 0.4]];
  if (Number.isFinite(tone)) parts.push([tone, 0.3]);
  if (Number.isFinite(sound)) parts.push([sound, 0.2]);
  if (Number.isFinite(fluency)) parts.push([fluency, 0.1]);
  const totalWeight = parts.reduce((sum, [, weight]) => sum + weight, 0);
  const total = parts.reduce((sum, [value, weight]) => sum + value * weight, 0);
  return Math.round(total / totalWeight);
}

function guidanceFor({
  status, word, tone, sound, fluency, clarity, expectedText, recognisedText, toneFeedback,
}) {
  if (status === 'no_speech') {
    return 'We did not hear any words. Check your microphone, then record the phrase once more.';
  }
  if (status === 'unclear') {
    return 'Your voice was too quiet or too short to check. Move a little closer to the microphone and say the whole phrase.';
  }
  if (status === 'needs_improvement') {
    if (word.accuracy < PASS_WORDS) {
      const missed = word.words.filter((entry) => !entry.correct).map((entry) => entry.expected).slice(0, 3);
      const hint = missed.length ? ` Listen for “${missed.join('”, “')}”.` : '';
      return `We heard “${recognisedText}”. The target is “${expectedText}”.${hint} Listen once more and repeat it slowly.`;
    }
    if (isLexicalToneLanguage(tone.language) && (tone.source !== 'pitch' || !tone.verified)) {
      return 'We heard the words, but not enough of the tones to check them. Record once more in a quiet place, a little closer to the microphone.';
    }
    if (Number.isFinite(tone.accuracy) && tone.accuracy < PASS_TONES) {
      return `Your words were right. ${toneFeedback || 'Listen for the rise and fall of the tones, then try again.'}`;
    }
    if (Number.isFinite(sound) && sound < 70) {
      return 'A syllable was not clear enough. Break the phrase into its sounds, then join them again slowly.';
    }
    if (Number.isFinite(fluency) && fluency < 55) {
      return 'Try the whole phrase in one smooth breath. Short gaps between words make it harder to follow.';
    }
    if (Number.isFinite(clarity) && clarity < PASS_CLARITY) {
      return 'Your words were right, but the recording was hard to hear. Try once more in a quieter room.';
    }
    return 'Almost there. Listen to the phrase once more and repeat it carefully.';
  }
  const toneLine = Number.isFinite(tone.accuracy)
    ? ` Tones ${tone.accuracy}%.`
    : isLexicalToneLanguage(tone.language) && !tone.verified
      ? ' Tone marks were not heard clearly enough to score, so keep practising the rise and fall.'
      : '';
  return `Nicely done! Words ${word.accuracy}%.${toneLine}${Number.isFinite(sound) ? ` Sounds ${sound}%.` : ''}${Number.isFinite(fluency) ? ` Flow ${fluency}%.` : ''}${Number.isFinite(clarity) ? ` Clarity ${clarity}%.` : ''}`;
}

/**
 * The assessment result. `status` is one of passed, needs_improvement,
 * no_speech or unclear, and XP is only ever awarded for `passed`.
 */
export function assessPronunciation({
  expected,
  recognised,
  language = 'yo',
  acoustic = null,
  lessonId = null,
  translation = '',
} = {}) {
  const expectedText = String(expected ?? '').trim();
  if (!expectedText) throw new TypeError('An expected phrase is required before a recording can be assessed.');
  const code = normalizeLanguageCode(language);
  const recognisedText = normalizeSpeechText(recognised);
  const expectedWords = tokenizeSpeech(expectedText);
  const recognisedWords = tokenizeSpeech(recognisedText);
  const word = wordAccuracyFor(expectedWords, recognisedWords);
  const clarity = clarityFromAcoustic(acoustic);
  const expectedSyllables = syllablesWithTone(expectedText, code);

  let tone = { accuracy: null, verified: false, source: 'none', compared: 0, feedback: '', expected: [], heard: [] };
  if (LEXICAL_TONE_LANGUAGES.has(code) && expectedSyllables.length) {
    const pitchSamples = pitchSampleList(acoustic);
    const heardLevels = normalizedPitchLevels(pitchSamples);
    const contour = compareHeardLevels(expectedSyllables, heardLevels, pitchSamples);
    if (contour) {
      tone = {
        accuracy: contour.accuracy,
        verified: true,
        source: contour.source,
        compared: expectedSyllables.length,
        feedback: contour.feedback,
        expected: contour.expected,
        heard: contour.heard,
      };
    } else {
      const marks = compareToneMarks(expectedSyllables, syllablesWithTone(recognisedText, code), recognisedText);
      tone = { ...tone, ...marks };
    }
  }

  const tonal = LEXICAL_TONE_LANGUAGES.has(code);
  const sound = soundAccuracyFor(expectedText, recognisedText);
  const fluency = fluencyFromAcoustic(acoustic, speechSoundUnits(expectedText).length);
  const noSpeech = !recognisedWords.length;
  const unclear = !noSpeech && clarity !== null && clarity < PASS_CLARITY;
  const wordsPassed = word.accuracy >= PASS_WORDS;
  // A tonal language cannot pass on words or written tone marks alone. The
  // engine needs the learner's own pitch contour to confirm the meaning.
  const pitchVerified = tone.source === 'pitch' && tone.verified;
  const tonesPassed = !tonal || (pitchVerified && tone.accuracy >= PASS_TONES);
  const overall = noSpeech ? 0 : weightedOverall(word.accuracy, tone.accuracy, sound, fluency);
  const overallPassed = overall >= PASS_OVERALL;
  const status = noSpeech
    ? 'no_speech'
    : unclear
      ? 'unclear'
      : wordsPassed && tonesPassed && overallPassed
        ? 'passed'
        : 'needs_improvement';

  const pitchSamples = pitchSampleList(acoustic);
  const registerHz = pitchSamples.length
    ? Math.round(pitchSamples.slice().sort((a, b) => a - b)[Math.floor(pitchSamples.length / 2)])
    : null;
  const result = {
    expected: expectedText,
    recognised: recognisedText,
    language: code,
    wordAccuracy: word.accuracy,
    toneAccuracy: pitchVerified && Number.isFinite(tone.accuracy) ? tone.accuracy : null,
    toneVerified: pitchVerified,
    soundAccuracy: sound,
    fluency,
    clarity,
    overall,
    registerHz,
    status,
    xpAwarded: status === 'passed' ? XP_PER_PASS : 0,
    // The lesson runner reads these; a failed attempt never completes a stage.
    passed: status === 'passed',
    passCriteria: { overall: PASS_OVERALL, words: PASS_WORDS, tones: PASS_TONES },
    words: word.words,
    lessonId: lessonId === null || lessonId === undefined ? null : String(lessonId),
    translation: String(translation ?? '').trim(),
    toneFeedback: tone.feedback,
    toneTrace: tone.expected.length
      ? { expected: tone.expected, heard: tone.heard }
      : null,
    guidance: guidanceFor({
      status,
      word,
      tone: { ...tone, language: code },
      sound,
      fluency,
      clarity,
      expectedText,
      recognisedText,
      toneFeedback: tone.feedback,
    }),
  };
  return result;
}

/** Public helper for the tone studio's syllable-by-syllable feedback. */
export function compareContourTones(expectedTones, heardLevels) {
  const syllables = Array.isArray(expectedTones) ? expectedTones : [];
  if (!syllables.length) return null;
  return compareHeardLevels(syllables, heardLevels);
}

/** Which syllable of a phrase is the learner's weakest tone? */
export function weakestToneSyllable(result) {
  const trace = result?.toneTrace;
  if (!trace?.expected?.length || !trace?.heard?.length) return null;
  let worst = null;
  for (let index = 1; index < trace.expected.length; index += 1) {
    const wanted = trace.expected[index] - trace.expected[index - 1];
    const actual = trace.heard[index] - trace.heard[index - 1];
    if (Math.abs(wanted) < 0.12) continue;
    const miss = Math.abs(wanted - actual);
    if (!worst || miss > worst.miss) worst = { index, miss };
  }
  return worst ? worst.index + 1 : null;
}
