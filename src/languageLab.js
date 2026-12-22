// Ìdíléwa Language Lab — tutor, phonetics, voice mirror, translation, heritage
// and code-reasoning engine for the homepage sections (#aiChat, #learning,
// #studio, #heritageLab, #codeLab).
//
// Curated lesson data stays the source of truth for the graded exercises. The
// AI chat, translation and voice features call the Ìdíléwa serverless APIs,
// which hold the provider keys; every one of them falls back to the curated
// lesson engine or the device voice when the service is unreachable.
//
// Pure helpers are exported for `node --test`; browser wiring only runs when a
// document exists.

import { synthesizeSpeech, transcribeSpeech, translateWithService } from './voiceClient.js';

export const LAB_LANGUAGES = Object.freeze(['Yorùbá', 'Igbo', 'Hausa', 'Kiswahili']);

export const LAB_LEVELS = Object.freeze(['Elementary', 'Intermediate', 'Advanced']);

const SPEECH_LOCALES = Object.freeze({
  'Yorùbá': 'yo-NG',
  'Igbo': 'ig-NG',
  'Hausa': 'ha-NG',
  'Kiswahili': 'sw-KE',
  English: 'en-US',
});

const LANGUAGE_CODES = Object.freeze({ 'Yorùbá': 'yo', Igbo: 'ig', Hausa: 'ha', Kiswahili: 'sw' });

export function speechLocaleFor(language) {
  return SPEECH_LOCALES[normalizeLanguageName(language)] || 'en-US';
}

export function languageCodeFor(language) {
  return LANGUAGE_CODES[normalizeLanguageName(language)] || 'yo';
}

/**
 * Resolve every spelling of a language name used across the site
 * ("Swahili", "Kiswahili", "sw-KE", "yo", …) to one canonical label.
 */
export function normalizeLanguageName(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return 'Yorùbá';
  if (raw === 'yo' || raw.startsWith('yor')) return 'Yorùbá';
  if (raw === 'ig' || raw.startsWith('igb')) return 'Igbo';
  if (raw === 'ha' || raw.startsWith('hau')) return 'Hausa';
  if (raw === 'sw' || raw.startsWith('sw') || raw.includes('swahili') || raw.includes('kiswahili')) return 'Kiswahili';
  if (raw.startsWith('en')) return 'English';
  return 'Yorùbá';
}

const SUB_DOTTED = {
  ẹ: 'e', ọ: 'o', ị: 'i', ụ: 'u', ṣ: 's', ṅ: 'n',
  ɓ: 'b', ɗ: 'd', ƙ: 'k', ƴ: 'y',
};

/**
 * Reduce a phrase to comparable ASCII: learners routinely type "e kaaro"
 * for "Ẹ káàárọ̀" and "ngozi" for "Ngọzi". Tone marks, underdots and hooked
 * letters are folded so lookups can succeed without them.
 */
export function stripDiacritics(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ẹọịụṣṅɓɗƙƴẸỌỊỤṢṄƁƊƘƳ]/g, (char) => SUB_DOTTED[char.toLowerCase()] ?? char)
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);

function baseLetter(char) {
  return stripDiacritics(char).slice(0, 1);
}

function isVowel(char) {
  return VOWELS.has(baseLetter(char));
}

// Tone conventions differ per language, so the "unmarked" syllable is labelled
// the way each orthography defines it.
const UNMARKED_TONE = Object.freeze({
  'Yorùbá': 'M',
  Igbo: 'unknown',
  Hausa: 'unknown',
  Kiswahili: 'stress',
});

function syllableTone(syllable, language) {
  const decomposed = String(syllable ?? '').normalize('NFD');
  if (decomposed.includes('\u0301')) return 'H';
  if (decomposed.includes('\u0300')) return 'L';
  return UNMARKED_TONE[language] ?? 'M';
}

/**
 * Split a phrase into syllables and label the tone (or, for Kiswahili, the
 * penultimate stress) of each one. Deterministic and diacritic-driven.
 */
export function parseSyllables(phrase, language = 'Yorùbá') {
  const resolved = normalizeLanguageName(language);
  const words = String(phrase ?? '').trim().split(/\s+/).filter(Boolean);
  const syllables = [];

  words.forEach((word) => {
    const clean = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (!clean) return;
    const chars = (clean.normalize('NFD').match(/\P{M}\p{M}*/gu) ?? [])
      .map((character) => character.normalize('NFC'));
    let buffer = '';
    const wordStart = syllables.length;

    for (let index = 0; index < chars.length; index += 1) {
      const char = chars[index];
      buffer += char;
      if (!isVowel(char)) continue;

      // Swallow a nasal coda ("an", "ọn", "un") into the same syllable.
      const next = chars[index + 1];
      if (next && (baseLetter(next) === 'n' || baseLetter(next) === 'm')) {
        const after = chars[index + 2];
        if (!after || !isVowel(after)) {
          buffer += next;
          index += 1;
        }
      }

      syllables.push({ text: buffer, tone: syllableTone(buffer, resolved), word: clean });
      buffer = '';
    }

    if (buffer.trim()) {
      if (syllables.length > wordStart) syllables[syllables.length - 1].text += buffer;
      else syllables.push({ text: buffer, tone: syllableTone(buffer, resolved), word: clean });
    }

    if (resolved === 'Kiswahili') {
      const own = syllables.slice(wordStart);
      own.forEach((syllable, offset) => {
        syllable.tone = offset === Math.max(0, own.length - 2) ? 'stress' : 'plain';
      });
    }
  });

  return syllables;
}

export const TONE_LABELS = Object.freeze({
  H: 'high',
  L: 'low',
  M: 'mid',
  unknown: 'Not Marked',
  stress: 'stress',
  plain: 'unstressed',
});

/** Human-readable tone line, e.g. "Ẹ mid · ká high · à low". */
export function describeTones(phrase, language = 'Yorùbá') {
  const resolved = normalizeLanguageName(language);
  return parseSyllables(phrase, resolved)
    .map((syllable) => `${syllable.text} ${TONE_LABELS[syllable.tone] ?? syllable.tone}`)
    .join(' · ');
}

/** Pitch multipliers used to synthesise the target contour. */
export function toneContour(phrase, language = 'Yorùbá') {
  return parseSyllables(phrase, language).map((syllable) => ({
    text: syllable.text,
    tone: syllable.tone,
    multiplier: { H: 1.24, L: 0.8, M: 1, stress: 1.12, plain: 1 }[syllable.tone] ?? 1,
  }));
}

/* ---------------------------------------------------------------------------
   Phonetics — vowels, consonants and tone/stress contrasts per language.
   Content is curated from standard descriptions of each language; the note
   field tells the learner where a label is a descriptive equivalent.
   ------------------------------------------------------------------------- */

export const PHONETICS = Object.freeze({
  'Yorùbá': {
    intro: 'Yorùbá has seven oral vowels (a, e, ẹ, i, o, ọ, u), nasal vowels written with n (an, ẹn, in, ọn, un), three tones — high (´), mid (unmarked) and low (`) — and the double stops gb and kp (written p).',
    vowels: [
      { sym: 'a', ipa: '/a/', example: 'Ajá', english: 'dog', tone: 'M-H', cue: 'Open The Mouth Wide, As In “Father”.' },
      { sym: 'e', ipa: '/e/', example: 'Ewé', english: 'leaf', tone: 'M-H', cue: 'Tongue Forward And High, Lips Relaxed — Between “Ay” And “Eh”.' },
      { sym: 'ẹ', ipa: '/ɛ/', example: 'Ẹja', english: 'fish', tone: 'M-M', cue: 'Open The Mouth More Than For E, As In “Bed”. The Dot Below Marks A Different Vowel.' },
      { sym: 'i', ipa: '/i/', example: 'Ilé', english: 'house', tone: 'M-H', cue: 'As In “See”, With The Lips Spread.' },
      { sym: 'o', ipa: '/o/', example: 'Omi', english: 'water', tone: 'M-M', cue: 'Lips Firmly Rounded, Tongue High.' },
      { sym: 'ọ', ipa: '/ɔ/', example: 'Ọmọ', english: 'child', tone: 'M-M', cue: 'Open rounded vowel as in “law”. Swapping ọ for o changes the word.' },
      { sym: 'u', ipa: '/u/', example: 'Ìlú', english: 'town', tone: 'L-H', cue: 'As In “Too”, Lips Rounded.' },
      { sym: 'an ẹn in ọn un', ipa: '/ã ɛ̃ ĩ ɔ̃ ũ/', example: 'Ìtàn', english: 'story', tone: 'L-H', cue: 'Nasal Vowels: Let Air Pass Through The Nose. Do Not Add A Separate English “N”.' },
    ],
    consonants: [
      { sym: 'gb', ipa: '/ɡ͡b/', example: 'Igbá', english: 'calabash', tone: 'M-H', cue: 'Close The Lips And The Back Of The Tongue, Then Release Both At The Same Moment.' },
      { sym: 'p', ipa: '/k͡p/', example: 'Pupa', english: 'red', tone: 'M-M', cue: 'Yorùbá P Is K And P Released Together — Never The English P.' },
      { sym: 'ṣ', ipa: '/ʃ/', example: 'Ẹ ṣé', english: 'Thank You', tone: 'M-H', cue: 'As “Sh” In “Shoe”.' },
      { sym: 'j', ipa: '/d͡ʒ/', example: 'Oúnjẹ', english: 'food', tone: 'H-M', cue: 'As “J” In “Jam”.' },
      { sym: 'r', ipa: '/ɾ/', example: 'Rìn', english: 'walk', tone: 'L', cue: 'A Single Light Tap Of The Tongue Behind The Top Teeth.' },
      { sym: 'w · y', ipa: '/w j/', example: 'Wá · Ìyá', english: 'Come · Mother', tone: 'H · L-H', cue: 'Smooth Glides, Close To English W And Y.' },
    ],
    tones: [
      { contrast: 'igbá · igba · ìgbà', meanings: 'Calabash · Two Hundred · Time', tones: 'M-H · M-M · L-L', cue: 'The consonants and vowels are identical; only pitch separates the three words.' },
      { contrast: 'ọkọ́ · ọkọ · ọkọ̀', meanings: 'Hoe · Husband · Vehicle', tones: 'M-H · M-M · M-L', cue: 'Listen For The Final Syllable: It Rises, Stays Level, Or Falls.' },
    ],
    note: 'Yorùbá leaves the mid tone unmarked, so a vowel with no accent is mid — not “silent”. Ẹ (with the dot) is also the polite plural “you”, used when greeting an elder.',
  },
  Igbo: {
    intro: 'Igbo has eight vowels in two vowel-harmony sets (a, i, o, u and e, ị, ọ, ụ), digraph consonants such as gb, kp, gw, kw, nw, ny, ṅ, gh and ch, and high, low and downstep tones.',
    vowels: [
      { sym: 'a', ipa: '/a/', example: 'Aka', english: 'hand', tone: 'H-H', cue: 'Open central vowel (heavy set).' },
      { sym: 'e', ipa: '/e/', example: 'Ego', english: 'money', tone: 'H-H', cue: 'Close-mid front vowel (light set).' },
      { sym: 'i', ipa: '/i/', example: 'Isi', english: 'head', tone: 'H-H', cue: 'Tense high front vowel (heavy set).' },
      { sym: 'ị', ipa: '/ɪ/', example: 'Ịhụ', english: 'To See', tone: 'L-H', cue: 'Lax vowel as in “bit” (light set). The dot below is part of the letter.' },
      { sym: 'o', ipa: '/o/', example: 'Obi', english: 'heart', tone: 'H-H', cue: 'Rounded close-mid back vowel (heavy set).' },
      { sym: 'ọ', ipa: '/ɔ/', example: 'Ọnụ', english: 'mouth', tone: 'H-H', cue: 'Open rounded vowel as in “ought” (light set).' },
      { sym: 'u', ipa: '/u/', example: 'Udo', english: 'peace', tone: 'H-H', cue: 'Tense rounded back vowel (heavy set).' },
      { sym: 'ụ', ipa: '/ʊ/', example: 'Ụlọ', english: 'house', tone: 'L-L', cue: 'Lax rounded vowel as in “book” (light set).' },
    ],
    consonants: [
      { sym: 'Gb · Kp', ipa: '/ɡ͡b k͡p/', example: 'Ịgba · Mkpi', english: 'Drum · He-Goat', tone: 'L-H', cue: 'Velar And Bilabial Closures Released Together.' },
      { sym: 'Gw · Kw', ipa: '/ɡʷ kʷ/', example: 'Gwuo · Akwụkwọ', english: 'Play · Book', tone: 'H-L', cue: 'Round The Lips While Releasing G Or K.' },
      { sym: 'ṅ', ipa: '/ŋ/', example: 'Aṅụ', english: 'Bee · Sweetness', tone: 'H-H', cue: 'The “Ng” Of “Sing”, With No Hard G.' },
      { sym: 'Nw · Ny', ipa: '/ŋʷ ɲ/', example: 'Nwa · Anya', english: 'Child · Eye', tone: 'H', cue: 'Labialised and palatal nasals; one sound each.' },
      { sym: 'gh', ipa: '/ɣ/', example: 'Agha', english: 'war', tone: 'H-H', cue: 'A Soft Voiced Sound From The Back Of The Throat, Not A Hard G.' },
      { sym: 'Ch · Sh', ipa: '/t͡ʃ ʃ/', example: 'Chị · Shọ', english: 'Day · To Seek', tone: 'H · H', cue: 'As “Ch” In “Chair” And “Sh” In “Shoe”.' },
    ],
    tones: [
      { contrast: 'ákwá · àkwá · ákwà', meanings: 'Weeping · Egg · Cloth', tones: 'H-H · L-H · H-L', cue: 'Same Letters, Different Pitch: High-High, Low-High, High-Low.' },
    ],
    note: 'Some Igbo teaching materials mark high tone with an acute accent and may leave low tone unmarked. This lab labels explicit marks only; an unmarked spelling alone is not enough to infer every syllable tone. Vowel-harmony descriptions can also vary by dialect.',
  },
  Hausa: {
    intro: 'Hausa has five vowel qualities, each of which can be short or long, glottalised consonants (ɓ, ɗ, ƙ, ƴ, ts) and lexical tone. Length and tone both change meaning, so they are learned with every new word.',
    vowels: [
      { sym: 'a · aa', ipa: '/a aː/', example: 'Gari · Gaari', english: 'Town · Flour', tone: 'Short · Long', cue: 'Hold the long vowel roughly twice as long; the meaning changes.' },
      { sym: 'e · ee', ipa: '/e eː/', example: 'Gefe', english: 'side', tone: 'H-L', cue: 'A Pure Mid Front Vowel, Without The English “Ey” Glide.' },
      { sym: 'i · ii', ipa: '/i iː/', example: 'Kifi', english: 'fish', tone: 'H-L', cue: 'Clear high front vowel; length is meaningful.' },
      { sym: 'o · oo', ipa: '/o oː/', example: 'Zomo', english: 'hare', tone: 'H-L', cue: 'Pure Rounded Back Vowel, With No Glide.' },
      { sym: 'u · uu', ipa: '/u uː/', example: 'Uwa', english: 'mother', tone: 'H-H', cue: 'Clear high back vowel; keep long vowels long.' },
    ],
    consonants: [
      { sym: 'ɓ', ipa: '/ɓ/', example: 'Ɓoye', english: 'hide', tone: 'H-L', cue: 'Implosive B: Draw Air Gently Inward At The Lips.' },
      { sym: 'ɗ', ipa: '/ɗ/', example: 'Ɗaya', english: 'one', tone: 'H-L', cue: 'Implosive D: A Light Inward Pull With The Tongue Tip On The Ridge.' },
      { sym: 'ƙ', ipa: '/kʼ/', example: 'Ƙafa', english: 'foot', tone: 'H-L', cue: 'Ejective K: A Sharp Pop From The Throat, With No Breathy Air.' },
      { sym: 'ts', ipa: '/t͡sʼ/', example: 'Tsuntsu', english: 'bird', tone: 'H-H', cue: 'An Ejective “TS” Burst.' },
      { sym: 'ƴ', ipa: '/ʔʲ/', example: 'Ƴaƴa', english: 'children', tone: 'H-L', cue: 'A Glottalised Y With A Brief Catch In The Throat.' },
      { sym: 'r', ipa: '/r/', example: 'Ruwa', english: 'water', tone: 'H-H', cue: 'A Tapped Or Rolled R, Not The English Approximant.' },
    ],
    tones: [
      { contrast: 'Gari · Gaari', meanings: 'Town · Flour', tones: 'Short · Long', cue: 'Vowel Length Carries This Contrast.' },
      { contrast: 'Baba · Babba', meanings: 'Father · Big', tones: 'Short · Long Consonant', cue: 'A Held Consonant Also Changes The Word.' },
    ],
    note: 'Hausa is tonal, but tone is usually omitted from everyday spelling. This lab labels explicit tone marks only and does not infer a tone from an unmarked syllable; learn each word with a trusted speaker.',
  },
  Kiswahili: {
    intro: 'Kiswahili is not a tone language. It has five pure vowels and predictable stress on the penultimate (second-to-last) syllable, plus digraphs such as ng’, ny, dh, th, gh, ch and sh.',
    vowels: [
      { sym: 'a', ipa: '/ɑ/', example: 'Mama', english: 'mother', tone: 'MA-ma', cue: 'Open “Ah”, Stressed On The Penultimate Syllable.' },
      { sym: 'e', ipa: '/ɛ/', example: 'Ndege', english: 'bird', tone: 'nde-GE', cue: 'Clean “Eh” As In “Bed”, Never “Ay”.' },
      { sym: 'i', ipa: '/i/', example: 'Maji', english: 'water', tone: 'MA-ji', cue: 'Clean “Ee” As In “See”.' },
      { sym: 'o', ipa: '/ɔ/', example: 'Soko', english: 'market', tone: 'SO-ko', cue: 'Open Rounded “Oh”, Without A Glide.' },
      { sym: 'u', ipa: '/u/', example: 'Nyumba', english: 'house', tone: 'NYU-mba', cue: 'Pure “oo”; the nasal belongs to the same syllable.' },
    ],
    consonants: [
      { sym: 'ng’', ipa: '/ŋ/', example: 'Ng’ombe', english: 'cow', tone: 'NG’O-mbe', cue: 'One “Ng” Sound As In “Singer”, With No Hard G.' },
      { sym: 'ny', ipa: '/ɲ/', example: 'Nyumba', english: 'house', tone: 'NYU-mba', cue: 'As “Ny” In “Canyon”.' },
      { sym: 'dh', ipa: '/ð/', example: 'Dhahabu', english: 'gold', tone: 'dha-ha-BU', cue: 'As “Th” In “This”, Voiced.' },
      { sym: 'th', ipa: '/θ/', example: 'Thelathini', english: 'thirty', tone: 'the-la-THI-ni', cue: 'As “Th” In “Thin”, Voiceless.' },
      { sym: 'gh', ipa: '/ɣ/', example: 'Ghali', english: 'expensive', tone: 'GHA-li', cue: 'A Soft Voiced Sound From The Throat.' },
      { sym: 'Ch · Sh', ipa: '/t͡ʃ ʃ/', example: 'Chakula · Shule', english: 'Food · School', tone: 'Cha-KU-La · SHU-Le', cue: 'As “Ch” In “Chair” And “Sh” In “Shoe”.' },
    ],
    tones: [
      { contrast: 'asante', meanings: 'Thank You', tones: 'a-SAN-te', cue: 'Stress the penultimate syllable; the others stay light.' },
      { contrast: 'Habari · Karibu · Shikamoo', meanings: 'How Are You · Welcome · Respectful Greeting', tones: 'Ha-BA-Ri · Ka-RI-Bu · Shi-Ka-MO-O', cue: 'Same Rule Every Time: The Second-To-Last Syllable Carries The Stress.' },
    ],
    note: 'Kiswahili Greetings Encode Respect: “Shikamoo” Is Answered With “Marahaba”, And “Habari” Is Answered With “Nzuri” Or “Salama”. Stress Is Predictable, So No Tone Marks Are Needed.',
  },
});

export function getPhonetics(language) {
  return PHONETICS[normalizeLanguageName(language)] || PHONETICS['Yorùbá'];
}

/* ---------------------------------------------------------------------------
   Heritage — proverb-first stories with literal and idiomatic meaning,
   etiquette, key vocabulary and a three-option comprehension check.
   ------------------------------------------------------------------------- */

export const HERITAGE_STORIES = Object.freeze({
  'Yorùbá': [
    {
      title: 'Àgbájọ ọwọ́ — working together',
      native: 'Àgbájọ ọwọ́ la fi ń sọ̀yà.',
      literal: 'It Is With Joined Hands That A Bundle Is Beaten.',
      idiomatic: 'People Finish Together What One Person Cannot Finish Alone.',
      english: 'A family sweeps the compound before a festival. One child alone fills a single basket; the whole household clears the yard before the drummers arrive.',
      moral: 'Ọmọlúàbí — good character grows where everyone contributes. Sharing work is a form of respect for the household.',
      vocabulary: [
        { native: 'àgbájọ', english: 'Group · Joined Together' },
        { native: 'ọwọ́', english: 'hand' },
        { native: 'ilé', english: 'House · Household' },
      ],
      question: 'What does “Àgbájọ ọwọ́ la fi ń sọ̀yà” ask a household to do?',
      options: ['Work And Decide Together', 'Finish Quickly And Leave', 'Keep The Work For One Person'],
      correct: 0,
      explanation: 'The proverb joins àgbájọ (group) with ọwọ́ (hands): the bundle is beaten because many hands hold it. Cooperation is the value being taught.',
    },
    {
      title: 'Ọmọ tí a kò kọ́ — the child we do not train',
      native: 'Ọmọ tí a kò kọ́ ni yóò gbé ilé tí a kọ́ tà.',
      literal: 'The Child We Did Not Train Is The One Who Will Sell The House We Built.',
      idiomatic: 'A child left without guidance can undo the family’s work; upbringing protects what the family builds.',
      english: 'An Elder Explains Why Every Adult In The Compound Teaches The Youngest Children: Training Is Shared, Never Left To One Tired Person.',
      moral: 'Ìkọ́ni — training and correction — is a duty of parents, elders and older siblings, and it is done with patience rather than anger.',
      vocabulary: [
        { native: 'ọmọ', english: 'child' },
        { native: 'kọ́', english: 'To Train · To Teach' },
        { native: 'ilé', english: 'house' },
      ],
      question: 'What Is The Proverb Warning A Family About?',
      options: ['Building Too Many Houses', 'Neglecting A Child’s Training', 'Selling Land Too Early'],
      correct: 1,
      explanation: 'The contrast is between building a house and failing to build the child. Yorùbá teaching stresses ìkọ́ni (training) as the real inheritance.',
    },
  ],
  Igbo: [
    {
      title: 'Ọjị — the kola nut of welcome',
      native: 'Onye wetara ọjị wetara ndụ.',
      literal: 'Whoever Brings Kola Nut Brings Life.',
      idiomatic: 'The Saying Links Shared Kola With Life And Welcome.',
      english: 'At One Gathering, An Elder Shares Kola With A Visitor Before Conversation Begins.',
      moral: 'In some Igbo communities, sharing kola is a gesture of welcome. The order and meaning of the ritual vary; ask a local host how to take part respectfully.',
      vocabulary: [
        { native: 'ọjị', english: 'Kola Nut' },
        { native: 'ndụ', english: 'life' },
        { native: 'nwanne', english: 'Sibling · Kin' },
      ],
      question: 'What does ọjị (kola nut) stand for when it is shared?',
      options: ['Life, Peace And Welcome', 'A Quiet House', 'A Competition Between Guests'],
      correct: 0,
      explanation: '“Onye wetara ọjị wetara ndụ” links kola with ndụ (life) and welcome. The details of sharing vary by community.',
    },
    {
      title: 'Onye Aghala Nwanne Ya — Leave No Sibling Behind',
      native: 'Onye Aghala Nwanne Ya.',
      literal: 'Let No One Abandon Their Sibling.',
      idiomatic: 'No One Should Be Left Behind When The Community Moves Forward.',
      english: 'When A Village Builds A Bridge, The Strongest Workers Carry Materials For The Household Whose Father Is Ill, So The Crossing Opens For Everyone On The Same Day.',
      moral: 'Solidarity (ịdị n’otu) is practical: the group is only as strong as the member it refuses to leave behind.',
      vocabulary: [
        { native: 'onye', english: 'Person · Someone' },
        { native: 'aghala', english: 'Should Not Abandon' },
        { native: 'nwanne', english: 'sibling' },
      ],
      question: 'How Is “Onye Aghala Nwanne Ya” Practised In The Story?',
      options: ['By Finishing The Bridge As A Group, Including The Family In Need', 'By Sending One Family Away', 'By Waiting For Another Year'],
      correct: 0,
      explanation: 'The saying is not only sympathy; it is a rule for shared work. The bridge opens for everyone because nobody was left out of the labour.',
    },
  ],
  Hausa: [
    {
      title: 'Haƙuri — patience in greeting',
      native: 'Haƙuri maganin duniya.',
      literal: 'Patience Is The Medicine Of The World.',
      idiomatic: 'Patience settles what haste cannot; it heals quarrels and keeps relationships whole.',
      english: 'A Younger Neighbour Greets An Elder With “Ina Kwana?” And Waits. The Elder Answers Slowly, Asks After The Family, And Only Then Discusses The Matter At Hand.',
      moral: 'Gaisuwa (greeting) is not a formality. Asking after someone’s health and household before business is how respect is shown.',
      vocabulary: [
        { native: 'haƙuri', english: 'patience' },
        { native: 'magani', english: 'Medicine · Remedy' },
        { native: 'Ina Kwana?', english: 'good morning (how did you sleep?)' },
      ],
      question: 'What Does The Proverb Call Patience?',
      options: ['A Medicine For The World', 'A Long Journey', 'A Kind Of Greeting'],
      correct: 0,
      explanation: 'Magani Means Medicine, So The Proverb Presents Patience As A Remedy Rather Than A Delay. The Greeting Scene Shows The Same Value In Everyday Life.',
    },
    {
      title: 'Komai Nisan Jifa — The Stone Returns To The Ground',
      native: 'Komai nisan jifa, ƙasa zai dawo.',
      literal: 'However Far The Throw Goes, It Returns To The Ground.',
      idiomatic: 'Wherever A Person Travels, They Remain Tied To Their Home And Origins.',
      english: 'A Young Man Leaves The Village For Work In The City. Years Later He Returns, Bringing What He Learned, And The Compound Receives Him With Food And Questions.',
      moral: 'Belonging Is Not Weakened By Distance. Returning With Respect — And Sharing What Was Learned — Honours The People Who Raised You.',
      vocabulary: [
        { native: 'jifa', english: 'a throw' },
        { native: 'ƙasa', english: 'Ground · Land · Country' },
        { native: 'komai', english: 'However Much · No Matter' },
      ],
      question: 'What Does The Thrown Stone Teach In This Proverb?',
      options: ['Distance Does Not Break A Person’s Link To Home', 'Throwing Stones Is A Game For Children', 'Travel Should Be Avoided'],
      correct: 0,
      explanation: 'The stone always meets ƙasa (the ground). In the same way, the proverb says, a person’s origin still matters however far they travel.',
    },
  ],
  Kiswahili: [
    {
      title: 'Haraka Haraka — The Cost Of Rushing',
      native: 'Haraka Haraka Haina Baraka.',
      literal: 'Hurry, Hurry Has No Blessing.',
      idiomatic: 'Rushing a task spoils it; patient work is the work that lasts.',
      english: 'A learner wants to finish a drumming lesson first. The teacher replies “pole pole” (slowly, gently) and repeats the rhythm until the learner’s hands keep time.',
      moral: 'Pole pole (gently, steadily) is a value, not a delay. It also carries courtesy: “pole” is used to sympathise when someone is tired or unwell.',
      vocabulary: [
        { native: 'haraka', english: 'hurry' },
        { native: 'baraka', english: 'blessing' },
        { native: 'pole', english: 'Gently · Sorry · Take It Easy' },
      ],
      question: 'What Is The Proverb Warning Against?',
      options: ['Rushing And Spoiling The Work', 'Greeting Too Slowly', 'Learning A Drum Rhythm'],
      correct: 0,
      explanation: 'Baraka (blessing) is withheld from haraka haraka. The lesson is that steady practice, not speed, produces the good result.',
    },
    {
      title: 'Umoja Ni Nguvu — Unity Is Strength',
      native: 'Umoja Ni Nguvu, Utengano Ni Udhaifu.',
      literal: 'Unity Is Strength, Separation Is Weakness.',
      idiomatic: 'A Community That Works As One Carries What No Individual Could Carry Alone.',
      english: 'Neighbours Repair A Water Point Together: One Family Provides Tools, Another Food, The Young Ones Carry Stones, And The Tap Runs Again Before The Week Ends.',
      moral: 'Harambee — Pulling Together — Is A Modern Expression Of The Same Value: Shared Effort, Shared Benefit, And No One Left Outside The Work.',
      vocabulary: [
        { native: 'umoja', english: 'unity' },
        { native: 'nguvu', english: 'Strength · Power' },
        { native: 'utengano', english: 'Separation · Division' },
      ],
      question: 'Which Pair Does The Proverb Contrast?',
      options: ['Unity And Division', 'Water And Food', 'Youth And Age'],
      correct: 0,
      explanation: 'Umoja (unity) is set against utengano (division). The water point is repaired because the neighbours choose the first over the second.',
    },
  ],
});

export function getHeritageStories(language) {
  return HERITAGE_STORIES[normalizeLanguageName(language)] || HERITAGE_STORIES['Yorùbá'];
}

/* ---------------------------------------------------------------------------
   Translation — curated phrases, curated sentence patterns, and honest
   word-by-word glossing. Diacritics are optional on input.
   ------------------------------------------------------------------------- */

export const PHRASES = Object.freeze({
  'Yorùbá': [
    { en: 'Good Morning', native: 'Ẹ káàárọ̀' },
    { en: 'Good Afternoon', native: 'Ẹ káàsán' },
    { en: 'My Name Is Ade', native: 'Orúkọ mi ni Adé' },
    { en: 'Mother', native: 'Ìyá' },
    { en: 'One', native: 'Ọ̀kan' },
    { en: 'Red', native: 'Pupa' },
    { en: 'Water', native: 'Omi' },
    { en: 'House', native: 'Ilé' },
    { en: 'Dog', native: 'Ajá' },
    { en: 'Eye', native: 'Ojú' },
    { en: 'Walk', native: 'Rìn' },
    { en: 'Today', native: 'Òní' },
    { en: 'Market', native: 'Ọjà' },
    { en: 'How Are You?', native: 'Báwo ni?' },
    { en: 'Story', native: 'Ìtàn' },
    { en: 'I Want To Learn Yorùbá', native: 'Mo fẹ́ kọ́ èdè Yorùbá' },
    { en: 'Thank You', native: 'Ẹ ṣé' },
    { en: 'Goodbye', native: 'Ó dàbọ̀' },
    { en: 'Please', native: 'Ẹ jọ̀ọ́' },
    { en: 'Welcome Back', native: 'Ẹ kú àbọ̀' },
  ],
  Igbo: [
    { en: 'Good Morning', native: 'Ụtụtụ ọma' },
    { en: 'Good Afternoon', native: 'Ehihie ọma' },
    { en: 'My Name Is Ada', native: 'Aha m bụ Ada' },
    { en: 'Mother', native: 'Nne' },
    { en: 'One', native: 'Otu' },
    { en: 'Red', native: 'Uhie' },
    { en: 'Water', native: 'Mmiri' },
    { en: 'House', native: 'Ụlọ' },
    { en: 'Dog', native: 'Nkịta' },
    { en: 'Eye', native: 'Anya' },
    { en: 'Journey', native: 'Ije' },
    { en: 'Today', native: 'Taa' },
    { en: 'Market', native: 'Ahịa' },
    { en: 'How Are You?', native: 'Kedu ka ị mere?' },
    { en: 'Story', native: 'Akụkọ' },
    { en: 'I Want To Learn Igbo', native: 'Achọrọ m ịmụ Igbo' },
    { en: 'Thank You', native: 'Daalụ' },
    { en: 'Goodbye', native: 'Ka ọ dị' },
    { en: 'Please', native: 'Biko' },
    { en: 'Welcome', native: 'Nnọọ' },
  ],
  Hausa: [
    { en: 'Good Morning', native: 'Ina Kwana' },
    { en: 'Good Afternoon', native: 'Barka Da Rana' },
    { en: 'My Name Is Amina', native: 'Sunana Amina' },
    { en: 'Mother', native: 'Uwa' },
    { en: 'One', native: 'Ɗaya' },
    { en: 'Red', native: 'Ja' },
    { en: 'Water', native: 'Ruwa' },
    { en: 'House', native: 'Gida' },
    { en: 'Dog', native: 'Kare' },
    { en: 'Eye', native: 'Ido' },
    { en: 'Journey', native: 'Tafiya' },
    { en: 'Today', native: 'Yau' },
    { en: 'Market', native: 'Kasuwa' },
    { en: 'How Are You?', native: 'Yaya Kake?' },
    { en: 'Story', native: 'Labari' },
    { en: 'I Want To Learn Hausa', native: 'Ina Son Koyon Hausa' },
    { en: 'Thank You', native: 'Na Gode' },
    { en: 'See You Later', native: 'Sai An Jima' },
    { en: 'Please', native: 'Don Allah' },
    { en: 'Welcome', native: 'Barka Da Zuwa' },
  ],
  Kiswahili: [
    { en: 'Good Morning', native: 'Habari Za Asubuhi' },
    { en: 'Good Afternoon', native: 'Habari Za Mchana' },
    { en: 'My Name Is Asha', native: 'Jina Langu Ni Asha' },
    { en: 'Mother', native: 'Mama' },
    { en: 'One', native: 'Moja' },
    { en: 'Red', native: 'Nyekundu' },
    { en: 'Water', native: 'Maji' },
    { en: 'House', native: 'Nyumba' },
    { en: 'Dog', native: 'Mbwa' },
    { en: 'Eye', native: 'Jicho' },
    { en: 'To Walk', native: 'Kutembea' },
    { en: 'Today', native: 'Leo' },
    { en: 'Market', native: 'Soko' },
    { en: 'How Are You?', native: 'Habari Yako?' },
    { en: 'Story', native: 'Hadithi' },
    { en: 'I Want To Learn Kiswahili', native: 'Ninataka Kujifunza Kiswahili' },
    { en: 'Thank You', native: 'Asante' },
    { en: 'Goodbye', native: 'Kwaheri' },
    { en: 'Please', native: 'Tafadhali' },
    { en: 'Welcome', native: 'Karibu' },
  ],
});

const GLOSSARY = Object.freeze({
  water: { yo: 'Omi', ig: 'Mmiri', ha: 'Ruwa', sw: 'Maji' },
  house: { yo: 'Ilé', ig: 'Ụlọ', ha: 'Gida', sw: 'Nyumba' },
  home: { yo: 'Ilé', ig: 'Ụlọ', ha: 'Gida', sw: 'Nyumbani' },
  mother: { yo: 'Ìyá', ig: 'Nne', ha: 'Uwa', sw: 'Mama' },
  father: { yo: 'Bàbá', ig: 'Nna', ha: 'Uba', sw: 'Baba' },
  child: { yo: 'Ọmọ', ig: 'Nwa', ha: 'Yaro', sw: 'Mtoto' },
  food: { yo: 'Oúnjẹ', ig: 'Nri', ha: 'Abinci', sw: 'Chakula' },
  school: { yo: 'Ilé ìwé', ig: 'Ụlọ akwụkwọ', ha: 'Makaranta', sw: 'Shule' },
  teacher: { yo: 'Olùkọ́', ig: 'Onye Nkuzi', ha: 'Malami', sw: 'Mwalimu' },
  dog: { yo: 'Ajá', ig: 'Nkịta', ha: 'Kare', sw: 'Mbwa' },
  book: { yo: 'Ìwé', ig: 'Akwụkwọ', ha: 'Littafi', sw: 'Kitabu' },
  friend: { yo: 'Ọ̀rẹ́', ig: 'Enyi', ha: 'Aboki', sw: 'Rafiki' },
  market: { yo: 'Ọjà', ig: 'Ahịa', ha: 'Kasuwa', sw: 'Soko' },
  name: { yo: 'Orúkọ', ig: 'Aha', ha: 'Suna', sw: 'Jina' },
  peace: { yo: 'Àlàáfíà', ig: 'Udo', ha: 'Lafiya', sw: 'Amani' },
  love: { yo: 'Ìfẹ́', ig: 'Ịhụnanya', ha: 'Ƙauna', sw: 'Upendo' },
  money: { yo: 'Owó', ig: 'Ego', ha: 'Kuɗi', sw: 'Pesa' },
  road: { yo: 'Ọ̀nà', ig: 'Ụzọ', ha: 'Hanya', sw: 'Barabara' },
  eye: { yo: 'Ojú', ig: 'Anya', ha: 'Ido', sw: 'Jicho' },
  hand: { yo: 'Ọwọ́', ig: 'Aka', ha: 'Hannu', sw: 'Mkono' },
  bird: { yo: 'Ẹyẹ', ig: 'Nnụnụ', ha: 'Tsuntsu', sw: 'Ndege' },
  fish: { yo: 'Ẹja', ig: 'Azụ', ha: 'Kifi', sw: 'Samaki' },
  tree: { yo: 'Igi', ig: 'Osisi', ha: 'Itace', sw: 'Mti' },
  sun: { yo: 'Òòrùn', ig: 'Anyanwụ', ha: 'Rana', sw: 'Jua' },
  yoruba: { yo: 'Yorùbá', ig: 'Yoruba', ha: 'Yarbanci', sw: 'Kiyoruba' },
  igbo: { yo: 'Igbo', ig: 'Igbo', ha: 'Ibo', sw: 'Kiigbo' },
  hausa: { yo: 'Hausa', ig: 'Hausa', ha: 'Hausa', sw: 'Kihausa' },
  swahili: { yo: 'Swahili', ig: 'Swahili', ha: 'Swahili', sw: 'Kiswahili' },
  kiswahili: { yo: 'Swahili', ig: 'Swahili', ha: 'Swahili', sw: 'Kiswahili' },
});

const PATTERN_TEMPLATES = Object.freeze({
  'Yorùbá': {
    name: (slot) => `Orúkọ mi ni ${slot}`,
    want: (slot) => `Mo fẹ́ ${slot}`,
    wantLearn: (slot) => `Mo fẹ́ kọ́ èdè ${slot}`,
    where: (slot) => `Níbo ni ${slot} wà?`,
    howMany: (slot) => `${slot} mélòó?`,
    like: (slot) => `Mo fẹ́ràn ${slot}`,
    greet: (slot) => `Báwo ni ${slot}?`,
  },
  Igbo: {
    name: (slot) => `Aha m bụ ${slot}`,
    want: (slot) => `Achọrọ m ${slot}`,
    wantLearn: (slot) => `Achọrọ m ịmụ ${slot}`,
    where: (slot) => `Kedu ebe ${slot} dị?`,
    howMany: (slot) => `${slot} ole?`,
    like: (slot) => `Ahụrụ m ${slot} n’anya`,
    greet: (slot) => `Ndewo ${slot}`,
  },
  Hausa: {
    name: (slot) => `Sunana ${slot}`,
    want: (slot) => `Ina son ${slot}`,
    wantLearn: (slot) => `Ina son koyon ${slot}`,
    where: (slot) => `Ina ${slot}?`,
    howMany: (slot) => `${slot} nawa?`,
    like: (slot) => `Ina son ${slot}`,
    greet: (slot) => `Sannu ${slot}`,
  },
  Kiswahili: {
    name: (slot) => `Jina langu ni ${slot}`,
    want: (slot) => `Ninataka ${slot}`,
    wantLearn: (slot) => `Ninataka kujifunza ${slot}`,
    where: (_slot, key) => ({
      water: 'Maji Yako Wapi?',
      house: 'Nyumba Iko Wapi?',
    })[key] ?? '',
    howMany: (slot) => `${slot} ngapi?`,
    like: (slot) => `Ninapenda ${slot}`,
    greet: (slot) => `Habari ${slot}`,
  },
});

const indexCache = new Map();
const nativeGlossaryCache = new Map();

function loosen(value) {
  return stripDiacritics(value).replace(/(.)\1+/g, '$1');
}

function phraseIndex(language) {
  if (!indexCache.has(language)) {
    const english = new Map();
    const native = new Map();
    const englishLoose = new Map();
    const nativeLoose = new Map();
    for (const phrase of PHRASES[language] ?? []) {
      english.set(stripDiacritics(phrase.en), phrase);
      native.set(stripDiacritics(phrase.native), phrase);
      englishLoose.set(loosen(phrase.en), phrase);
      nativeLoose.set(loosen(phrase.native), phrase);
    }
    indexCache.set(language, { english, native, englishLoose, nativeLoose });
  }
  return indexCache.get(language);
}

function nativeGlossary(language) {
  if (!nativeGlossaryCache.has(language)) {
    const code = languageCodeFor(language);
    const map = new Map();
    Object.entries(GLOSSARY).forEach(([english, entry]) => {
      const value = entry[code];
      if (value) map.set(stripDiacritics(value), english);
    });
    nativeGlossaryCache.set(language, map);
  }
  return nativeGlossaryCache.get(language);
}

function tidySlot(value) {
  return String(value ?? '').trim().replace(/[.?!,;:]+$/, '').trim();
}

function matchPattern(input) {
  const text = String(input ?? '').trim();
  const rules = [
    { key: 'name', pattern: /^(?:my name is|i am called|i'm called)\s+(.+)$/i, properNoun: true },
    { key: 'wantLearn', pattern: /^i want to learn\s+(.+)$/i },
    { key: 'want', pattern: /^i want\s+(.+)$/i },
    { key: 'where', pattern: /^where is\s+(.+)$/i },
    { key: 'howMany', pattern: /^how many\s+(.+)$/i },
    { key: 'like', pattern: /^i like\s+(.+)$/i },
    { key: 'greet', pattern: /^(?:hello|hi)\s+(.+)$/i },
  ];
  for (const rule of rules) {
    const match = text.match(rule.pattern);
    if (match) return { key: rule.key, slot: tidySlot(match[1]), properNoun: Boolean(rule.properNoun) };
  }
  return null;
}

function glossTokens(text, language, direction) {
  const code = languageCodeFor(language);
  const tokens = stripDiacritics(text).split(' ').filter(Boolean);
  const nativeMap = nativeGlossary(language);
  return tokens.map((token) => {
    if (direction === 'en-native') {
      const entry = GLOSSARY[token] ?? GLOSSARY[loosen(token)];
      const target = entry?.[code] ?? '';
      return { source: token, target, known: Boolean(target) };
    }
    const english = nativeMap.get(token) ?? nativeMap.get(loosen(token));
    return { source: token, target: english ?? '', known: Boolean(english) };
  });
}

const STATUS_LABELS = Object.freeze({
  curated: 'Curated',
  composed: 'Composed From A Pattern',
  gloss: 'Word-By-Word Gloss',
  missing: 'Not In The Lesson Data Yet',
});

function hasDiacritics(value) {
  const raw = String(value ?? '');
  return /[\u0300-\u036f]/.test(raw.normalize('NFD')) || /[ẹọịụṣṅɓɗƙƴ]/i.test(raw);
}

export function translatePhrase(input, { language = 'Yorùbá', direction = 'auto' } = {}) {
  const resolved = normalizeLanguageName(language);
  const code = languageCodeFor(resolved);
  const text = String(input ?? '').trim();
  const base = {
    input: text,
    language: resolved,
    direction: 'en-native',
    output: '',
    status: 'missing',
    statusLabel: STATUS_LABELS.missing,
    confidence: 'low',
    tones: '',
    gloss: [],
    note: '',
  };
  if (!text) return { ...base, note: 'Type A Word Or A Short Phrase First.' };

  const index = phraseIndex(resolved);
  const key = stripDiacritics(text);
  const looseKey = loosen(text);
  const tokens = key.split(' ').filter(Boolean);
  let resolvedDirection = direction;

  if (resolvedDirection === 'auto') {
    const englishHit = index.english.has(key) || index.englishLoose.has(looseKey)
      || tokens.some((token) => GLOSSARY[token]);
    const nativeHit = index.native.has(key) || index.nativeLoose.has(looseKey)
      || tokens.some((token) => nativeGlossary(resolved).has(token));
    if (englishHit && !nativeHit) resolvedDirection = 'en-native';
    else if (nativeHit && !englishHit) resolvedDirection = 'native-en';
    else resolvedDirection = matchPattern(text) ? 'en-native' : 'native-en';
  }

  const englishEntry = index.english.get(key) ?? index.englishLoose.get(looseKey);
  const nativeEntry = index.native.get(key) ?? index.nativeLoose.get(looseKey);
  const typedWithoutMarks = !hasDiacritics(text);
  const canonicalNeedsMarks = hasDiacritics(nativeEntry?.native || '');

  if (nativeEntry && !englishEntry) {
    if (typedWithoutMarks && canonicalNeedsMarks && direction === 'auto') {
      return {
        ...base,
        direction: 'native-en',
        output: nativeEntry.native,
        native: nativeEntry.native,
        english: nativeEntry.en,
        status: 'curated',
        statusLabel: 'Curated Spelling',
        confidence: 'high',
        tones: describeTones(nativeEntry.native, resolved),
        note: `You typed without diacritics; the standard spelling is “${nativeEntry.native}” (${nativeEntry.en}). Diacritics are part of the word, so keep them in written work.`,
      };
    }
    if (resolvedDirection === 'native-en' || resolvedDirection === 'auto') {
      return {
        ...base,
        direction: 'native-en',
        output: nativeEntry.en,
        native: nativeEntry.native,
        status: 'curated',
        statusLabel: STATUS_LABELS.curated,
        confidence: 'high',
        tones: describeTones(nativeEntry.native, resolved),
        note: typedWithoutMarks && canonicalNeedsMarks
          ? `Curated Lesson Phrase. Standard Spelling: “${nativeEntry.native}”.`
          : 'Curated Lesson Phrase, Matched With Or Without Diacritics.',
      };
    }
  }

  if (englishEntry && !nativeEntry) {
    return {
      ...base,
      direction: 'en-native',
      output: englishEntry.native,
      english: englishEntry.en,
      status: 'curated',
      statusLabel: STATUS_LABELS.curated,
      confidence: 'high',
      tones: describeTones(englishEntry.native, resolved),
      note: 'Curated Lesson Phrase. Tone Marks Are Part Of The Spelling, So Keep Them In Written Work.',
    };
  }

  if (englishEntry && nativeEntry) {
    if (resolvedDirection === 'native-en') {
      return {
        ...base,
        direction: 'native-en',
        output: nativeEntry.en,
        native: nativeEntry.native,
        status: 'curated',
        statusLabel: STATUS_LABELS.curated,
        confidence: 'high',
        tones: describeTones(nativeEntry.native, resolved),
        note: 'Curated Lesson Phrase, Matched With Or Without Diacritics.',
      };
    }
    return {
      ...base,
      direction: 'en-native',
      output: englishEntry.native,
      english: englishEntry.en,
      status: 'curated',
      statusLabel: STATUS_LABELS.curated,
      confidence: 'high',
      tones: describeTones(englishEntry.native, resolved),
      note: 'Curated Lesson Phrase. Tone Marks Are Part Of The Spelling, So Keep Them In Written Work.',
    };
  }

  const pattern = matchPattern(text);
  if (resolvedDirection === 'en-native' && pattern) {
    const template = PATTERN_TEMPLATES[resolved]?.[pattern.key];
    const slotKey = stripDiacritics(pattern.slot);
    const glossaryEntry = GLOSSARY[slotKey];
    const slot = pattern.properNoun ? pattern.slot : glossaryEntry?.[code];
    if (template && slot) {
      const output = template(slot, slotKey);
      if (!output) {
        return {
          ...base,
          direction: 'en-native',
          note: `The Noun-Class Agreement For “${pattern.slot}” Has Not Been Reviewed In This Lesson Data, So No Sentence Was Composed.`,
        };
      }
      return {
        ...base,
        direction: 'en-native',
        output,
        status: 'composed',
        statusLabel: STATUS_LABELS.composed,
        confidence: 'medium',
        tones: describeTones(output, resolved),
        gloss: [{ source: pattern.slot, target: slot, known: true }],
        note: 'Built From One Of The Lesson Sentence Patterns. Longer Sentences Need A Fluent Speaker’s Check.',
      };
    }
    return {
      ...base,
      direction: 'en-native',
      output: '',
      status: 'missing',
      statusLabel: STATUS_LABELS.missing,
      note: `The Pattern Is Taught, But “${pattern.slot}” Is Not In The Reviewed Lesson Glossary Yet. Try Water, House, Mother, Father, Child, Food, School, Book, Friend, Market, Peace, Love, Money, Road, Eye, Hand, Bird, Fish, Tree Or Sun.`,
    };
  }

  const gloss = glossTokens(text, resolved, resolvedDirection);
  const known = gloss.filter((item) => item.known);
  if (known.length) {
    const output = gloss.map((item) => (item.known ? item.target : '…')).join(' ');
    return {
      ...base,
      direction: resolvedDirection,
      output,
      status: 'gloss',
      statusLabel: STATUS_LABELS.gloss,
      confidence: 'low',
      tones: resolvedDirection === 'native-en' ? describeTones(text, resolved) : '',
      gloss,
      note: `${known.length} of ${gloss.length} word${gloss.length === 1 ? '' : 's'} found in the lesson glossary. Word order and grammar are not adjusted — this is a gloss, not a finished sentence.`,
    };
  }

  return {
    ...base,
    direction: resolvedDirection,
    note: `No Curated Entry For “${text}” in ${resolved} yet. Nothing is guessed here: choose a lesson phrase or ask a fluent speaker to confirm a new word before using it in written work.`,
  };
}

/* ---------------------------------------------------------------------------
   Code reasoning — the Code Playground explains the same construct in English
   and in the learner's language. Terms with no settled technical equivalent are
   labelled as descriptive.
   ------------------------------------------------------------------------- */

export const CODE_TERMS = Object.freeze({
  yo: {
    name: 'Yorùbá',
    words: [
      { en: 'Code', native: 'Kóòdù' },
      { en: 'Variable', native: 'Àpótí ìpamọ́', descriptive: true },
      { en: 'Condition', native: 'Ìpò tí a ṣàyẹ̀wò', descriptive: true },
      { en: 'Loop', native: 'Àṣẹ àtúnṣe', descriptive: true },
      { en: 'Output', native: 'Ìfiránṣẹ́ jáde', descriptive: true },
      { en: 'Event', native: 'Ìṣẹ̀lẹ̀' },
      { en: 'Speed', native: 'Ìyára' },
      { en: 'Collision', native: 'Ìfarakanra', descriptive: true },
      { en: 'Score', native: 'Àmì' },
      { en: 'Error', native: 'Àṣìṣe' },
    ],
    reason: {
      output: (value) => `Kọ̀ǹpútà gbọ́ àṣẹ rẹ, ó sì fi “${value}” hàn lójú ìbòjú.`,
      variable: 'Àpótí ìpamọ́ ni orúkọ kan fún nọ́mbà tàbí ọ̀rọ̀. Àmì (score) àti Ìyára (speed) jẹ́ àpótí ìpamọ́.',
      condition: 'Bí ohun kan bá ṣẹlẹ̀, kọ̀ǹpútà yóò yan ìgbésẹ̀ mìíràn. Bí bọ́ọ̀lù bá kan ọ̀pá, ó yípa.',
      loop: 'Àṣẹ àtúnṣe ń sọ pé kí iṣẹ́ kan máa ṣẹlẹ̀ lẹ́ẹ̀kọ̀ọ̀kan títí ète yóò fi pé.',
      event: 'Ìṣẹ̀lẹ̀ ni ohun tí ó ṣẹlẹ̀, bí títẹ̀ bọ́tìnì tàbí gbígbọ́ orin.',
      collision: 'Ìfarakanra ni nígbà tí ohun méjì bá kan ara wọn, bí bọ́ọ̀lù àti ọ̀pá.',
      speed: 'Ìyára sọ bí ohun ṣe ń lọ kánkán; nọ́mbà tó pọ̀ túmọ̀ sí ìrìn tó yára.',
      error: 'Àṣìṣe ni àṣẹ tí kọ̀ǹpútà kò lóye. Ka ìfiránṣẹ́ àṣìṣe, kí o sì tún kóòdù ṣe.',
    },
  },
  ig: {
    name: 'Igbo',
    words: [
      { en: 'Code', native: 'Koodu' },
      { en: 'Variable', native: 'Igbe Nchekwa', descriptive: true },
      { en: 'Condition', native: 'Ọnọdụ koodu', descriptive: true },
      { en: 'Loop', native: 'Ntụgharị mmegharị', descriptive: true },
      { en: 'Output', native: 'Mpụta' },
      { en: 'Event', native: 'Omume' },
      { en: 'Speed', native: 'Ọsọ' },
      { en: 'Collision', native: 'Nkụkọ ihe abụọ', descriptive: true },
      { en: 'Score', native: 'Akara' },
      { en: 'Error', native: 'Njehie' },
    ],
    reason: {
      output: (value) => `Kọmputa gụrụ ntụziaka gị wee gosipụta “${value}” na ihuenyo.`,
      variable: 'Igbe nchekwa bụ aha maka nọmba ma ọ bụ okwu. Akara (score) na Ọsọ (speed) bụ igbe nchekwa.',
      condition: 'Ọ bụrụ na ihe emee, kọmputa na-ahọrọ usoro ọzọ. Ọ bụrụ na bọọlụ kụrụ osisi, ọ na-atụgharị.',
      loop: 'Ntụziaka mmegharị na-agwa kọmputa ka ọ megharịa otu ihe ruo mgbe ebumnuche ruru.',
      event: 'Omume bụ ihe na-eme: ịpị bọtịnụ ma ọ bụ ịnụ ụda.',
      collision: 'Nkụkọ bụ mgbe ihe abụọ metụrụ onwe ha, dịka bọọlụ na osisi.',
      speed: 'Ọsọ na-egosi otú ihe si aga ngwa ngwa; nọmba ka ukwuu pụtara njem ka ukwuu.',
      error: 'Njehie bụ ntụziaka kọmputa na-aghọtaghị. Gụọ ozi njehie wee dezie koodu.',
    },
  },
  ha: {
    name: 'Hausa',
    words: [
      { en: 'Code', native: 'Koodu / Lamba' },
      { en: 'Variable', native: 'Akwatin Ajiya', descriptive: true },
      { en: 'Condition', native: 'Sharadi' },
      { en: 'Loop', native: 'Maimaitawa' },
      { en: 'Output', native: 'Fitarwa' },
      { en: 'Event', native: 'Aukuwa' },
      { en: 'Speed', native: 'Gudu' },
      { en: 'Collision', native: 'Karo' },
      { en: 'Score', native: 'Maki' },
      { en: 'Error', native: 'Kuskure' },
    ],
    reason: {
      output: (value) => `Kwamfuta Ta Karanta Umarninka Sannan Ta Nuna “${value}” a allo.`,
      variable: 'Akwatin ajiya suna ne don lamba ko kalma. Maki (score) da Gudu (speed) akwatunan ajiya ne.',
      condition: 'Idan wani abu ya faru, kwamfuta za ta zaɓi wani mataki. Idan ƙwallo ta bugi katako, tana juyawa.',
      loop: 'Umarnin maimaitawa yana gaya wa kwamfuta ta maimaita aiki ɗaya har manufa ta cimma.',
      event: 'Aukuwa shine abin da ya faru: danna maɓalli ko jin sauti.',
      collision: 'Karo shine lokacin da abu biyu suka taɓa juna, kamar ƙwallo da katako.',
      speed: 'Gudu yana nuna yadda abu ke tafiya da sauri; babban lamba yana nufin nisa mai yawa.',
      error: 'Kuskure shine umarnin da kwamfuta ba ta fahimta ba. Karanta saƙon kuskure sannan ka gyara koodu.',
    },
  },
  sw: {
    name: 'Kiswahili',
    words: [
      { en: 'Code', native: 'Msimbo' },
      { en: 'Variable', native: 'Kisanduku Cha Data' },
      { en: 'Condition', native: 'Sharti' },
      { en: 'Loop', native: 'Kitanzi' },
      { en: 'Output', native: 'Matokeo' },
      { en: 'Event', native: 'Tukio' },
      { en: 'Speed', native: 'Kasi' },
      { en: 'Collision', native: 'Mgongano' },
      { en: 'Score', native: 'Alama' },
      { en: 'Error', native: 'Hitilafu' },
    ],
    reason: {
      output: (value) => `Kompyuta Ilisoma Amri Yako Na Kuonyesha “${value}” Kwenye Skrini.`,
      variable: 'Kisanduku cha data ni jina la nambari au neno. Alama (score) na Kasi (speed) ni visanduku vya data.',
      condition: 'Kama Jambo Fulani Likitokea, Kompyuta Huchagua Hatua Nyingine. Kama Mpira Ukigonga Ubao, Hugeuka.',
      loop: 'Amri Ya Kurudia Humwambia Kompyuta Irudie Kazi Moja Hadi Lengo Litimie.',
      event: 'Tukio Ni Kile Kinachotokea: Kubonyeza Kitufe Au Kusikia Sauti.',
      collision: 'Mgongano Ni Pale Vitu Viwili Vinapogusana, Kama Mpira Na Ubao.',
      speed: 'Kasi huonyesha jinsi kitu kinavyosonga haraka; nambari kubwa humaanisha umbali zaidi.',
      error: 'Hitilafu Ni Amri Ambayo Kompyuta Haikuelewa. Soma Ujumbe Wa Hitilafu Kisha Urekebishe Msimbo.',
    },
  },
});

const ENGLISH_CODE_REASONING = Object.freeze({
  output: (value) => `The Computer Reads The Instruction In Order And Displays “${value}” On The Screen.`,
  variable: 'A Variable Is A Named Box That Stores A Value. The Score And The Speed Are Both Variables: Each Has A Name And A Value That Can Change.',
  condition: 'A condition asks a question (“if …”). When the answer is true the program runs one block; otherwise it runs the else block. That is why a paddle bounces only when the ball reaches it.',
  loop: 'A Loop Repeats The Same Steps Until A Goal Is Reached Or The Program Is Told To Stop. Without A Stop Condition A Loop Would Run For Ever.',
  event: 'An Event Is A Moment The Program Listens For — A Key Press, A Click, A Timer Tick. The Code Inside The Handler Runs Only When That Moment Happens.',
  collision: 'A Collision Is Detected When Two Shapes Overlap. The Program Then Reacts: The Ball Bounces, A Point Is Added, Or A Life Is Lost.',
  speed: 'Speed Is How Far An Object Moves Each Frame. A Higher Number Covers More Distance In The Same Time, So The Game Feels Faster.',
  error: 'An Error Means The Program Met An Instruction It Could Not Run. Read The Message, Find The Line It Names, Change One Thing, Then Run Again.',
});

const GAME_WORD_GROUPS = Object.freeze({
  yo: [
    'Play — Ṣeré · Pause — Dúró díẹ̀ · Restart — Bẹ̀rẹ̀ lẹ́ẹ̀kan sí i · Score — Àmì · Level — Ìpele',
    'Code — Kóòdù · Variable — Àpótí ìpamọ́ · Condition — Ìpò tí a ṣàyẹ̀wò · Loop — Àṣẹ àtúnṣe · Output — Ìfiránṣẹ́ jáde',
    'Speed — Ìyára · Size — Ìwọ̀n · Lives — Ẹ̀mí · Level — Ìpele · Colour — Àwọ̀',
    'Move — Gbé · Hide — Farapamọ́ · Collect — Kó jọ · Start — Bẹ̀rẹ̀',
    'Change — Yí padà · Create — Ṣẹ̀dà · Game — Eré · Rules — Àwọn òfin',
  ],
  ig: [
    'Play — Gwuo egwu · Pause — Kwụsịtụ · Restart — Malite ọzọ · Score — Akara · Level — Ọkwa',
    'Code — Koodu · Variable — Igbe nchekwa · Condition — Ọnọdụ koodu · Loop — Ntụgharị mmegharị · Output — Mpụta',
    'Speed — Ọsọ · Size — Nha · Lives — Ndụ · Level — Ọkwa · Colour — Agba',
    'Move — Gagharịa · Hide — Zoo · Collect — Chịkọta · Start — Malite',
    'Change — Gbanwee · Create — Mepụta · Game — Egwuregwu · Rules — Iwu',
  ],
  ha: [
    'Play — Yi Wasa · Pause — Dakatar · Restart — Sake Farawa · Score — Maki · Level — Mataki',
    'Code — Koodu / Lamba · Variable — Akwatin Ajiya · Condition — Sharadi · Loop — Maimaitawa · Output — Fitarwa',
    'Speed — Gudu · Size — Girma · Lives — Rayuka · Level — Mataki · Colour — Launi',
    'Move — Motsa · Hide — Ɓoye · Collect — Tattara · Start — Fara',
    'Change — Canja · Create — Ƙirƙira · Game — Wasa · Rules — Dokoki',
  ],
  sw: [
    'Play — Cheza · Pause — Sitisha · Restart — Anza Tena · Score — Alama · Level — Kiwango',
    'Code — Msimbo · Variable — Kisanduku Cha Data · Condition — Sharti · Loop — Kitanzi · Output — Matokeo',
    'Speed — Kasi · Size — Ukubwa · Lives — Maisha · Level — Kiwango · Colour — Rangi',
    'Move — Sogea · Hide — Jificha · Collect — Kusanya · Start — Anza',
    'Change — Badilisha · Create — Unda · Game — Mchezo · Rules — Sheria',
  ],
});

export function gameWordGroups(languageCode) {
  return GAME_WORD_GROUPS[languageCode] ?? GAME_WORD_GROUPS.yo;
}

export function detectCodeConstruct(input) {
  const text = String(input ?? '').toLowerCase();
  if (/\b(loop|repeat|while|for each|iterate|again and again)\b/.test(text)) return 'loop';
  if (/\b(collide|collision|hit|touch|bounce|overlap)\b/.test(text)) return 'collision';
  if (/\b(if|else|when|condition|branch)\b/.test(text)) return 'condition';
  if (/\b(event|click|press|keydown|key)\b/.test(text)) return 'event';
  if (/\b(speed|fast|slow|velocity|pace)\b/.test(text)) return 'speed';
  if (/\b(error|bug|wrong|crash|fail)\b/.test(text)) return 'error';
  if (/\b(variable|let|const|score|lives|size|store|value)\b/.test(text)) return 'variable';
  return 'output';
}

export function explainCodeReasoning(input, languageCode = 'yo') {
  const entry = CODE_TERMS[languageCode] ?? CODE_TERMS.yo;
  const construct = detectCodeConstruct(input);
  const value = String(input ?? '').trim() || 'Hello, Ìdíléwa!';
  const english = ENGLISH_CODE_REASONING[construct];
  const native = entry.reason[construct];
  return {
    construct,
    languageName: entry.name,
    languageCode: CODE_TERMS[languageCode] ? languageCode : 'yo',
    english: typeof english === 'function' ? english(value) : english,
    native: typeof native === 'function' ? native(value) : native,
    words: entry.words,
    descriptive: entry.words.filter((word) => word.descriptive).map((word) => word.en),
  };
}

/* ---------------------------------------------------------------------------
   Ìjìròrò tutor replies — one deterministic knowledge base, five required parts
   in every answer: target, pronunciation/tone, meaning, note, follow-up.
   ------------------------------------------------------------------------- */

const LESSON_SETS = Object.freeze({
  'Yorùbá': {
    greeting: { native: 'Ẹ káàárọ̀', english: 'Good Morning.', note: 'Ẹ is the polite form for an elder or for more than one person; “O káàárọ̀” is for one age-mate. Greetings come before business.', followUp: 'Say It Twice — Once Slowly, Then At Speaking Speed.' },
    numbers: [['Ọ̀kan', 'one'], ['Èjì', 'two'], ['Ẹ̀ta', 'three'], ['Ẹ̀rin', 'four'], ['Àrún', 'five']],
    family: [['Ìyá', 'mother'], ['Bàbá', 'father'], ['Ọmọ', 'child'], ['Ẹ̀gbọ́n', 'Older Sibling'], ['Àbúrò', 'Younger Sibling']],
    pattern: 'Mo fẹ́ kọ́ èdè Yorùbá — I want to learn Yorùbá.',
  },
  Igbo: {
    greeting: { native: 'Ụtụtụ ọma', english: 'Good Morning.', note: '“Kedu?” is the everyday “how are you?”; answer with “Ọ dị mma” (I am well). Greet elders first.', followUp: 'Greet One Person At Home And Tell Me What They Answered.' },
    numbers: [['Otu', 'one'], ['Abụọ', 'two'], ['Atọ', 'three'], ['Anọ', 'four'], ['Ise', 'five']],
    family: [['Nne', 'mother'], ['Nna', 'father'], ['Nwa', 'child'], ['Nwanne', 'sibling'], ['Nna Nna', 'grandfather']],
    pattern: 'Achọrọ m ịmụ Igbo — I want to learn Igbo.',
  },
  Hausa: {
    greeting: { native: 'Ina Kwana', english: 'Good morning (how did you sleep?).', note: 'The answer is “Lafiya lau” (fine, peacefully). Ask after the household before raising your own business.', followUp: 'Practise The Question And The Answer As A Pair.' },
    numbers: [['Ɗaya', 'one'], ['Biyu', 'two'], ['Uku', 'three'], ['Huɗu', 'four'], ['Biyar', 'five']],
    family: [['Uwa', 'mother'], ['Uba', 'father'], ['Yaro', 'child (boy)'], ['Ɗan’uwa', 'sibling'], ['Kaka', 'grandparent']],
    pattern: 'Ina Son Koyon Hausa — I Want To Learn Hausa.',
  },
  Kiswahili: {
    greeting: { native: 'Habari Za Asubuhi', english: 'Good morning (news of the morning).', note: 'Answer “Nzuri” (good) or “Salama” (peaceful). To an elder say “Shikamoo”, answered with “Marahaba”.', followUp: 'Try The Elder Greeting And Its Answer With Someone At Home.' },
    numbers: [['Moja', 'one'], ['Mbili', 'two'], ['Tatu', 'three'], ['Nne', 'four'], ['Tano', 'five']],
    family: [['Mama', 'mother'], ['Baba', 'father'], ['Mtoto', 'child'], ['Ndugu', 'Sibling · Relative'], ['Bibi', 'grandmother']],
    pattern: 'Ninataka Kujifunza Kiswahili — I Want To Learn Kiswahili.',
  },
});

function lessonCount(level) {
  return level === 'Elementary' ? 3 : level === 'Intermediate' ? 4 : 5;
}

function replyParts({ target, pronunciation, meaning, note, followUp }) {
  return [
    `Target: ${target}`,
    `Pronunciation: ${pronunciation}`,
    `Meaning: ${meaning}`,
    `Note: ${note}`,
    `Your turn: ${followUp}`,
  ].join('\n');
}

function phraseReply(language, phrase, english, note, followUp) {
  return replyParts({
    target: phrase,
    pronunciation: describeTones(phrase, language) || 'No tone marks in this phrase; keep the syllables even.',
    meaning: english,
    note,
    followUp,
  });
}

const INTENT_PATTERNS = [
  { intent: 'vowels', pattern: /\b(vowels?|faweli|udaume|wasali|irabo|nasals?)\b/i },
  { intent: 'consonants', pattern: /\b(consonants?|konsonan|konsonanti|mgbochiume|digraphs?|implosives?|gb|kp)\b/i },
  { intent: 'tones', pattern: /\b(tones?|pitch|stress|pronounc\w*|voice|ohùn|ohun|olu|murya|sauti)\b/i },
  { intent: 'heritage', pattern: /\b(heritage|culture|stor(?:y|ies)|proverbs?|owe|ilu|methali|etiquette|respect|asa)\b/i },
  { intent: 'code', pattern: /\b(code|coding|loops?|variables?|conditions?|programs?|computer|koodu|msimbo)\b/i },
  { intent: 'numbers', pattern: /\b(numbers?|count|counting|one|two|three|digits)\b/i },
  { intent: 'family', pattern: /\b(family|mother|father|child|sibling|parents|brother|sister)\b/i },
  { intent: 'greeting', pattern: /\b(hello|hi|hey|greet\w*|morning|afternoon|evening|kaaro|ndewo|sannu|habari|jambo)\b/i },
  { intent: 'lesson', pattern: /\b(lesson|lessons|advanced|intermediate|elementary|practice|sentences?)\b/i },
];

export function detectTutorIntent(input) {
  const text = String(input ?? '');
  for (const rule of INTENT_PATTERNS) {
    if (rule.pattern.test(text)) return rule.intent;
  }
  if (/^how do you say\b|^what does\b|^translate\b/i.test(text.trim())) return 'translate';
  return 'translation';
}

export function buildTutorReply(input, { language = 'Yorùbá', level = 'Elementary' } = {}) {
  const normalizedLanguage = normalizeLanguageName(language);
  const resolved = LESSON_SETS[normalizedLanguage] ? normalizedLanguage : 'Yorùbá';
  const resolvedLevel = LAB_LEVELS.includes(level) ? level : 'Elementary';
  const set = LESSON_SETS[resolved];
  const info = getPhonetics(resolved);
  const count = lessonCount(resolvedLevel);
  const intent = detectTutorIntent(input);

  if (intent === 'vowels') {
    const vowels = info.vowels.slice(0, count);
    return {
      intent,
      text: replyParts({
        target: vowels.map((vowel) => vowel.sym).join(' · '),
        pronunciation: vowels.map((vowel) => `${vowel.sym} ${vowel.ipa} — ${vowel.example} (${vowel.english})`).join('; '),
        meaning: `Vowels of ${resolved}.`,
        note: `${info.note} ${resolvedLevel === 'Advanced'
          ? resolved === 'Yorùbá'
            ? 'Compare ẹ with e and ọ with o in your own recording.'
            : 'Compare the sound contrasts shown in these examples in your own recording.'
          : resolved === 'Yorùbá'
            ? 'Listen for the dot below the letter: it marks a different vowel, not decoration.'
            : 'Use the language-specific examples to hear how each vowel differs.'}`,
        followUp: 'Listen To Each Example, Then Say It Aloud.',
      }),
      speech: { text: vowels[0].example, language: resolved },
    };
  }

  if (intent === 'consonants') {
    const consonants = info.consonants.slice(0, count);
    return {
      intent,
      text: replyParts({
        target: consonants.map((item) => item.sym).join(' · '),
        pronunciation: consonants.map((item) => `${item.sym} ${item.ipa} — ${item.example} (${item.english})`).join('; '),
        meaning: `Consonants of ${resolved}.`,
        note: 'Place Your Tongue And Lips First, Then Release The Sound. Gb And Kp Are Single Sounds, Not Two Letters Read In A Row.',
        followUp: 'Listen To A Trusted Speaker, Then Repeat The Sound Slowly Before Adding It To A Word.',
      }),
      speech: { text: consonants[0].example, language: resolved },
    };
  }

  if (intent === 'tones') {
    const tones = info.tones.slice(0, resolvedLevel === 'Elementary' ? 1 : 2);
    const isStressLanguage = resolved === 'Kiswahili';
    return {
      intent,
      text: replyParts({
        target: tones.map((tone) => tone.contrast).join(' · '),
        pronunciation: tones.map((tone) => `${tone.contrast} — ${tone.tones}`).join('; '),
        meaning: tones.map((tone) => `${tone.contrast} = ${tone.meanings}`).join('; '),
        note: `${tones[0].cue} ${info.note}`,
        followUp: isStressLanguage
          ? 'Say each word naturally and give the second-to-last syllable a clear beat; do not force a pitch rise.'
          : 'Say The Pair Once With A Clear Rise And Once With A Clear Fall, Then Check The Contour In The Voice Mirror.',
      }),
      speech: { text: tones[0].contrast.split(' · ')[0], language: resolved },
    };
  }

  if (intent === 'heritage') {
    const story = getHeritageStories(resolved)[0];
    return {
      intent,
      text: replyParts({
        target: story.native,
        pronunciation: describeTones(story.native, resolved),
        meaning: `Literal: ${story.literal} Idiomatic: ${story.idiomatic}`,
        note: `${story.moral} Wording and customs vary by community; confirm the example with a fluent local speaker. Question: ${story.question} (${story.options.join(' / ')})`,
        followUp: 'Open Heritage Stories And Choose The Answer That Fits The Proverb.',
      }),
      speech: { text: story.native, language: resolved },
    };
  }

  if (intent === 'code') {
    const reasoning = explainCodeReasoning(String(input ?? ''), languageCodeFor(resolved));
    const codeWord = CODE_TERMS[languageCodeFor(resolved)].words[0];
    return {
      intent,
      text: replyParts({
        target: `${codeWord.en} — ${codeWord.native}`,
        pronunciation: describeTones(codeWord.native, resolved) || 'Read The Term As Written.',
        meaning: reasoning.english,
        note: reasoning.native,
        followUp: 'Open The Code Playground, Change One Value In The Message Or The Speed, And Predict The Result Before Running It.',
      }),
      speech: { text: codeWord.native, language: resolved },
    };
  }

  return completeTutorReply({ input, resolved, resolvedLevel, set, intent, count });
}

export function completeTutorReply({ input, resolved, resolvedLevel, set, intent, count }) {
  if (intent === 'numbers' || intent === 'family') {
    const items = (intent === 'numbers' ? set.numbers : set.family).slice(0, count);
    return {
      intent,
      text: replyParts({
        target: items.map(([native]) => native).join(' · '),
        pronunciation: items.map(([native, english]) => `${native} (${english}) — ${describeTones(native, resolved)}`).join('; '),
        meaning: intent === 'numbers' ? 'Numbers One To Five.' : 'Family Words.',
        note: resolvedLevel === 'Advanced'
          ? `${set.pattern} Notice how the possessive follows the noun in this language family.`
          : 'Learn One Word At A Time And Use It In A Full Phrase Before Adding The Next.',
        followUp: intent === 'numbers' ? 'Count Three Objects Near You Aloud.' : 'Name Two People At Home With The Words Above.',
      }),
      speech: { text: items[0][0], language: resolved },
    };
  }

  if (intent === 'lesson') {
    const [nativeSentence, englishSentence] = set.pattern.split(' — ');
    return {
      intent,
      text: replyParts({
        target: nativeSentence,
        pronunciation: describeTones(nativeSentence, resolved),
        meaning: englishSentence || 'A Lesson Sentence Pattern.',
        note: resolvedLevel === 'Advanced'
          ? 'At This Level, Change One Word And Keep The Word Order: The Verb Of Wanting Comes First, Then The Action.'
          : 'Sentence Patterns Are The Quickest Way To Move From Single Words To Real Conversation. Learn This Frame, Then Swap One Word.',
        followUp: 'Replace One Word In The Sentence With A Family Word Or A Food Word You Already Know.',
      }),
      speech: { text: nativeSentence, language: resolved },
    };
  }

  if (intent === 'greeting') {
    const greeting = set.greeting;
    return {
      intent,
      text: phraseReply(resolved, greeting.native, greeting.english, greeting.note, greeting.followUp),
      speech: { text: greeting.native, language: resolved },
    };
  }

  const translation = translatePhrase(input, { language: resolved, direction: 'auto' });
  if (translation.status !== 'missing') {
    return {
      intent: 'translate',
      text: replyParts({
        target: translation.statusLabel === 'Curated Spelling'
          ? translation.native ?? translation.output
          : translation.output,
        pronunciation: translation.tones || describeTones(translation.output, resolved),
        meaning: translation.direction === 'native-en'
          ? `English: ${translation.english ?? translation.output}`
          : `English source: ${translation.input}`,
        note: `${translation.statusLabel}. ${translation.note}`,
        followUp: 'Say It Aloud, Then Ask Me For One More Word From The Same Lesson.',
      }),
      speech: {
        text: translation.direction === 'native-en'
          ? translation.native ?? translation.input
          : translation.output,
        language: resolved,
      },
    };
  }

  return {
    intent: 'menu',
    text: replyParts({
      target: set.greeting.native,
      pronunciation: describeTones(set.greeting.native, resolved),
      meaning: set.greeting.english,
      note: `I Do Not Have A Curated Answer For “${String(input ?? '').trim()}”, And I Will Not Invent One. I Can Teach Vowels, Consonants, Tones, Numbers, Family Words, Proverbs, Code Reasoning, Or Translate A Word From The Lesson Glossary.`,
      followUp: 'Try “Teach Me Vowels”, “Tell Me A Proverb”, Or “How Do You Say Water?”.',
    }),
    speech: { text: set.greeting.native, language: resolved },
  };
}

/* ---------------------------------------------------------------------------
   Browser wiring. Everything below is guarded: the module also loads on pages
   that do not contain these sections (or in Node, where it does nothing).
   ------------------------------------------------------------------------- */

const VOICE_DEFAULTS = Object.freeze({ H: 1.24, L: 0.8, M: 1, stress: 1, plain: 1 });

let audioContext = null;
let activeRecording = null;
let recordingPending = false;
let recordingTimeout = 0;
let recordedUrl = '';
let userContour = [];
let userBaseline = 0;
let animationHandle = 0;
let currentPhrase = '';
let currentLanguage = 'Yorùbá';
let heritageIndex = 0;
let heritageLanguage = 'Yorùbá';
let tutorStarted = false;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!audioContext) audioContext = new Ctor();
    if (audioContext.state === 'suspended') {
      audioContext.resume().catch((error) => {
        setStatus(`Audio could not start (${error?.name || 'browser error'}). Use the browser's audio controls and try again.`);
      });
    }
    return audioContext;
  } catch (error) {
    setStatus(`Audio is unavailable (${error?.name || 'browser error'}).`);
    return null;
  }
}

function setStatus(message, elementIds = ['labAudioStatus']) {
  elementIds.forEach((id) => {
    const node = document.getElementById(id);
    if (node) node.textContent = message;
  });
}

function pickVoice(synth, locale) {
  if (!synth || typeof synth.getVoices !== 'function') return null;
  const voices = synth.getVoices() || [];
  const wanted = String(locale || '').toLowerCase();
  const base = wanted.split('-')[0];
  return voices.find((voice) => voice.lang?.toLowerCase() === wanted)
    || voices.find((voice) => voice.lang?.toLowerCase().startsWith(base))
    || null;
}

/**
 * Speak a phrase with the device voice, or synthesise the tone contour when the
 * device has no voice for the language. Never alerts; the outcome is reported
 * through a status line when one is on screen.
 */
export function speakPhrase(text, localeOrLanguage = 'en-US', rate = 1) {
  const phrase = String(text ?? '').trim();
  if (!phrase || typeof window === 'undefined') return 'none';
  const looksLikeLocale = /^[a-z]{2}(-[a-z]{2,})?$/i.test(String(localeOrLanguage ?? ''));
  const locale = looksLikeLocale ? String(localeOrLanguage) : speechLocaleFor(localeOrLanguage);
  const language = locale.toLowerCase().startsWith('en') ? 'English' : normalizeLanguageName(localeOrLanguage);
  const synth = window.speechSynthesis;

  if (synth && typeof window.SpeechSynthesisUtterance === 'function') {
    const voice = pickVoice(synth, locale);
    if (voice || language === 'English') {
      try {
        const utterance = new window.SpeechSynthesisUtterance(phrase);
        utterance.lang = locale;
        utterance.rate = Math.min(1.4, Math.max(0.5, rate));
        if (voice) utterance.voice = voice;
        synth.cancel();
        synth.speak(utterance);
        setStatus('Playing The Device Voice.');
        return 'device';
      } catch {
        // fall through to the tone guide
      }
    }
  }

  if (language === 'English') {
    setStatus('This Browser Has No Speech Voice Available, So Nothing Was Played.');
    return 'none';
  }

  if (playToneContour(phrase, language, { rate })) {
    setStatus('No Device Voice For This Language, So The Marked Tone Contour Was Played Instead.');
    return 'tones';
  }
  setStatus('No Device Voice Is Available, And This Spelling Does Not Provide A Reliable Pitch Contour To Synthesize.');
  return 'none';
}

function hasReliablePitchTargets(phrase, language) {
  const resolved = normalizeLanguageName(language);
  const contour = toneContour(phrase, resolved);
  if (!contour.length || resolved === 'Kiswahili') return false;
  if (resolved === 'Yorùbá') return true;
  return contour.every((point) => point.tone === 'H' || point.tone === 'L');
}

/** Play the phrase's tone contour as a sequence of short tones. */
export function playToneContour(phrase, language = 'Yorùbá', { rate = 1, baseHz = 0 } = {}) {
  if (!hasReliablePitchTargets(phrase, language)) {
    setStatus('No Reliable Lexical-Tone Target Is Available For This Language Or Spelling.');
    return false;
  }
  const ctx = getAudioContext();
  if (!ctx) return false;
  const contour = toneContour(phrase, language);
  const register = baseHz > 0 ? baseHz : 196;
  const step = 0.34 / Math.min(1.5, Math.max(0.5, rate));
  try {
    const master = ctx.createGain();
    master.gain.value = 0.22;
    master.connect(ctx.destination);
    contour.forEach((item, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const multiplier = VOICE_DEFAULTS[item.tone] ?? 1;
      oscillator.type = 'triangle';
      oscillator.frequency.value = register * multiplier;
      const start = ctx.currentTime + index * step;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.9, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + step * 0.92);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(start);
      oscillator.stop(start + step);
    });
    return true;
  } catch (error) {
    setStatus(`Tone playback failed (${error?.name || 'audio error'}).`);
    return false;
  }
}

/** Normalised autocorrelation pitch detector for a short time-domain buffer. */
export function detectPitch(buffer, sampleRate) {
  if (!buffer?.length || !sampleRate) return 0;
  let energy = 0;
  for (let index = 0; index < buffer.length; index += 1) energy += buffer[index] * buffer[index];
  const rms = Math.sqrt(energy / buffer.length);
  if (rms < 0.008) return 0;

  const size = buffer.length;
  const correlations = new Float32Array(size);
  for (let lag = 0; lag < size; lag += 1) {
    let sum = 0;
    for (let index = 0; index < size - lag; index += 1) sum += buffer[index] * buffer[index + lag];
    correlations[lag] = sum;
  }

  let dip = 0;
  while (dip < size - 1 && correlations[dip] > correlations[dip + 1]) dip += 1;

  let best = -1;
  let bestIndex = -1;
  for (let index = dip; index < size; index += 1) {
    if (correlations[index] > best) {
      best = correlations[index];
      bestIndex = index;
    }
  }
  if (bestIndex <= 0) return 0;

  const previous = correlations[bestIndex - 1] ?? 0;
  const current = correlations[bestIndex];
  const next = correlations[bestIndex + 1] ?? 0;
  const a = (previous + next - 2 * current) / 2;
  const b = (next - previous) / 2;
  const peak = a ? bestIndex - b / (2 * a) : bestIndex;
  const frequency = sampleRate / peak;
  return frequency >= 70 && frequency <= 500 ? Math.round(frequency) : 0;
}

const VOICE_MIRROR_MARKUP = `
  <div class="id-voice-mirror__head">
    <div>
      <p class="id-voice-mirror__eyebrow">Acoustic Voice Mirror</p>
      <h2 class="id-voice-mirror__title">Tone Studio</h2>
    </div>
    <span class="id-voice-mirror__badge" id="voiceProfileBadge">Register: Not Calibrated</span>
  </div>
  <p class="id-lab-copy" id="vmPhraseLine">The Current Stage Phrase Loads Here.</p>
  <div class="id-syllable-row" id="syllableBreakdown"></div>
  <canvas class="id-contour" id="toneCanvas" width="640" height="140" role="img" aria-label="Target Tone Contour For The Current Phrase"></canvas>
  <div class="id-lab-actions">
    <button type="button" class="secondary" id="vmRecordBtn">Record My Voice</button>
    <button type="button" class="secondary" id="vmTargetBtn">Hear Target Tones</button>
    <button type="button" class="secondary" id="vmPlayBtn">Play My Recording</button>
    <button type="button" class="secondary" id="vmMirrorBtn">Mirror In My Register</button>
  </div>
  <p class="id-lab-feedback" id="vmFeedback" aria-live="polite">Recording lasts up to 10 seconds and stays in this browser tab; nothing is uploaded. The microphone is requested only after you press Record.</p>
  <p class="muted" id="labAudioStatus" role="status"></p>
`;

function readLessonContext() {
  const phraseNode = document.getElementById('lessonNative');
  const titleNode = document.getElementById('courseTitle');
  const phrase = phraseNode?.textContent?.trim() || '';
  const title = titleNode?.textContent || '';
  return { phrase, language: normalizeLanguageName(title.split('·')[0] || title) };
}

function mountVoiceMirror() {
  const panel = document.getElementById('voiceMirrorPanel');
  if (!panel || panel.dataset.ready === 'true') return false;
  panel.innerHTML = VOICE_MIRROR_MARKUP;
  panel.dataset.ready = 'true';
  document.getElementById('vmRecordBtn')?.addEventListener('click', () => toggleVoiceRecording());
  document.getElementById('vmTargetBtn')?.addEventListener('click', () => {
    if (playToneContour(currentPhrase, currentLanguage, { baseHz: userBaseline })) {
      setStatus(`Target Tones Played${userBaseline ? ` around your ${userBaseline} Hz register` : ' at a practice register'}.`);
    }
  });
  document.getElementById('vmPlayBtn')?.addEventListener('click', playOwnRecording);
  document.getElementById('vmMirrorBtn')?.addEventListener('click', mirrorRegister);
  return true;
}

function drawContour(target, samples = []) {
  const canvas = document.getElementById('toneCanvas');
  const context = canvas?.getContext?.('2d');
  if (!canvas || !context) return;
  const width = canvas.width;
  const height = canvas.height;
  const styles = typeof window !== 'undefined' && window.getComputedStyle
    ? window.getComputedStyle(document.documentElement)
    : null;
  const ink = styles?.getPropertyValue('--id-forest').trim() || '#1b4332';
  const accent = styles?.getPropertyValue('--id-clay').trim() || '#b08968';
  const grid = styles?.getPropertyValue('--id-stone-200').trim() || '#e2e8e4';

  context.clearRect(0, 0, width, height);
  context.strokeStyle = grid;
  context.lineWidth = 1;
  [0.25, 0.5, 0.75].forEach((ratio) => {
    context.beginPath();
    context.moveTo(0, height * ratio);
    context.lineTo(width, height * ratio);
    context.stroke();
  });

  const points = target.length ? target : [{ multiplier: 1 }];
  const stepX = width / Math.max(1, points.length);
  const yFor = (multiplier) => height - ((multiplier - 0.7) / 0.66) * height;

  context.strokeStyle = ink;
  context.lineWidth = 3;
  context.beginPath();
  points.forEach((point, index) => {
    const x = stepX * index + stepX / 2;
    const y = yFor(point.multiplier ?? 1);
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.stroke();

  context.fillStyle = ink;
  points.forEach((point, index) => {
    const x = stepX * index + stepX / 2;
    const y = yFor(point.multiplier ?? 1);
    context.beginPath();
    context.arc(x, y, 4, 0, Math.PI * 2);
    context.fill();
  });

  if (samples.length > 1) {
    const median = samples.slice().sort((a, b) => a - b)[Math.floor(samples.length / 2)] || 1;
    context.strokeStyle = accent;
    context.lineWidth = 2;
    context.beginPath();
    samples.forEach((sample, index) => {
      const x = (width / (samples.length - 1)) * index;
      const y = yFor(Math.min(1.5, Math.max(0.7, sample / median)));
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
  }

  canvas.setAttribute(
    'aria-label',
    target.length
      ? `Target tone contour: ${target.map((point) => `${point.text} ${TONE_LABELS[point.tone] ?? point.tone}`).join(', ')}${samples.length > 1 ? '. Your recording is drawn as a second line.' : ''}`
      : 'No Reliable Pitch Contour Is Available For This Phrase.',
  );
}

function syncVoiceMirror() {
  if (!mountVoiceMirror()) return;
  const context = readLessonContext();
  if (context.phrase) {
    currentPhrase = context.phrase;
    currentLanguage = context.language;
  }
  if (!currentPhrase) return;

  const line = document.getElementById('vmPhraseLine');
  if (line) line.textContent = `${currentPhrase} · ${describeTones(currentPhrase, currentLanguage)}`;

  const breakdown = document.getElementById('syllableBreakdown');
  if (breakdown) {
    breakdown.replaceChildren();
    parseSyllables(currentPhrase, currentLanguage).forEach((syllable, index) => {
      const pill = document.createElement('span');
      pill.className = 'id-syllable';
      pill.dataset.tone = syllable.tone;
      pill.textContent = `${index + 1}. ${syllable.text} · ${TONE_LABELS[syllable.tone] ?? syllable.tone}`;
      breakdown.appendChild(pill);
    });
  }

  const hasTarget = hasReliablePitchTargets(currentPhrase, currentLanguage);
  const recording = Boolean(activeRecording);
  const recordButton = document.getElementById('vmRecordBtn');
  const targetButton = document.getElementById('vmTargetBtn');
  const playButton = document.getElementById('vmPlayBtn');
  const mirrorButton = document.getElementById('vmMirrorBtn');
  const feedback = document.getElementById('vmFeedback');
  if (recordButton) recordButton.disabled = recordingPending || (!hasTarget && !recording);
  if (targetButton) targetButton.disabled = !hasTarget;
  if (playButton) playButton.disabled = !recordedUrl;
  if (mirrorButton) mirrorButton.disabled = !hasTarget || !userBaseline;
  if (!hasTarget && !recording && feedback) {
    feedback.textContent = currentLanguage === 'Kiswahili'
      ? 'Kiswahili uses predictable stress rather than lexical tone; this pitch-only mirror cannot assess it.'
      : 'This Spelling Does Not Mark Enough Tone Information For A Reliable Pitch Comparison. Listen To A Fluent Speaker Instead.';
  }
  const canvas = document.getElementById('toneCanvas');
  if (canvas) canvas.hidden = !hasTarget;
  drawContour(hasTarget ? toneContour(currentPhrase, currentLanguage) : [], hasTarget ? userContour : []);
}

function segmentMeans(samples, count) {
  const size = Math.max(1, Math.floor(samples.length / count));
  return Array.from({ length: count }, (_, index) => {
    const slice = samples.slice(index * size, index * size + size);
    return slice.length ? slice.reduce((total, value) => total + value, 0) / slice.length : Number.NaN;
  });
}

/**
 * Compare the learner's pitch shape with the target shape. This is shape
 * feedback for practice — it is never presented as a pronunciation score.
 */
export function contourFeedback(target, samples, language = 'Yorùbá') {
  if (!target.length) return 'Choose A Stage Phrase First.';
  const resolved = normalizeLanguageName(language);
  if (resolved === 'Kiswahili') {
    return 'Kiswahili uses predictable penultimate stress, not lexical tone. This pitch-only tool cannot assess stress; listen to a trusted speaker and emphasize the second-to-last syllable.';
  }
  if (resolved !== 'Yorùbá' && target.some((point) => point.tone !== 'H' && point.tone !== 'L')) {
    return 'This Spelling Does Not Mark Enough Tone Information For A Reliable Pitch Comparison. Listen To A Fluent Speaker Instead.';
  }
  if (!samples.length || samples.length < 4) {
    return 'Not Enough Voiced Pitch Was Captured. Hold Each Syllable A Little Longer, Closer To The Microphone, And Try Again.';
  }
  const baseline = samples.slice().sort((a, b) => a - b)[Math.floor(samples.length / 2)] || 1;
  const segments = segmentMeans(samples, target.length).map((value) => value / baseline);
  const mismatches = [];
  const matches = [];

  target.forEach((point, index) => {
    const wanted = (point.multiplier ?? 1) - 1;
    const userValue = segments[index];
    if (!Number.isFinite(userValue)) return;
    const did = userValue - 1;
    const label = `${point.text} (${TONE_LABELS[point.tone] ?? point.tone})`;
    if (Math.sign(wanted) === Math.sign(did) && Math.abs(did) > 0.04) {
      matches.push(`${label} ${did > 0 ? 'rose' : 'dropped'} with the target`);
    } else if (Math.abs(wanted) >= 0.05) {
      mismatches.push(`${label} should ${wanted > 0 ? 'rise to a high tone' : 'drop to a low tone'}, but your pitch ${Math.abs(did) < 0.04 ? 'stayed level' : did > 0 ? 'rose' : 'dropped'}`);
    } else {
      matches.push(`${label} stayed level as it should`);
    }
  });

  const opening = matches.length
    ? `Good: ${matches.slice(0, 2).join('; ')}.`
    : 'Your Contour Did Not Follow The Target Shape Yet.';
  const correction = mismatches.length
    ? ` Work on this next: ${mismatches.slice(0, 2).join('; ')}.`
    : ' Now keep the same shape at speaking speed.';
  return `${opening}${correction} Repeat once slowly, then compare again. This compares pitch shape only; it is practice feedback, not a pronunciation certificate.`;
}

async function toggleVoiceRecording() {
  const button = document.getElementById('vmRecordBtn');
  const feedback = document.getElementById('vmFeedback');
  if (activeRecording) {
    try {
      if (activeRecording.state !== 'inactive') activeRecording.stop();
    } catch (error) {
      if (feedback) feedback.textContent = `Recording could not stop (${error?.name || 'browser error'}).`;
    }
    return;
  }
  if (recordingPending) return;
  if (!hasReliablePitchTargets(currentPhrase, currentLanguage)) {
    if (feedback) {
      feedback.textContent = currentLanguage === 'Kiswahili'
        ? 'Kiswahili uses predictable stress rather than lexical tone; this pitch-only mirror cannot assess it.'
        : 'This Spelling Does Not Mark Enough Tone Information For A Reliable Pitch Comparison. Listen To A Fluent Speaker Instead.';
    }
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
    if (feedback) feedback.textContent = 'This Browser Cannot Record Audio. You Can Still Hear The Target Tones And Compare By Ear.';
    return;
  }

  recordingPending = true;
  if (button) {
    button.disabled = true;
    button.textContent = 'Requesting Microphone…';
  }
  let stream = null;
  let source = null;
  let recorder = null;
  let recorderError = '';
  const releaseAfterStopFailure = (error) => {
    recorderError = [recorderError, `could not stop (${error?.name || 'browser error'})`]
      .filter(Boolean)
      .join('; ');
    if (recordingTimeout) window.clearTimeout(recordingTimeout);
    recordingTimeout = 0;
    window.cancelAnimationFrame(animationHandle);
    stream?.getTracks().forEach((track) => track.stop());
    try {
      source?.disconnect();
    } catch (cleanupError) {
      recorderError += `; audio cleanup failed (${cleanupError?.name || 'browser error'})`;
    }
    activeRecording = null;
    if (button) {
      button.disabled = false;
      button.textContent = 'Record My Voice';
    }
    if (feedback) feedback.textContent = `Recording failed (${recorderError}).`;
  };
  const stopRecorder = () => {
    if (!recorder || recorder.state === 'inactive') return;
    try {
      recorder.stop();
    } catch (error) {
      releaseAfterStopFailure(error);
    }
  };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const context = getAudioContext();
    if (!context) {
      stream.getTracks().forEach((track) => track.stop());
      if (feedback) feedback.textContent = 'Audio Analysis Is Not Available In This Browser.';
      return;
    }
    const phrase = currentPhrase;
    const language = currentLanguage;
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    source = context.createMediaStreamSource(stream);
    source.connect(analyser);
    const buffer = new Float32Array(analyser.fftSize);
    const chunks = [];
    let frames = 0;
    let autoStopped = false;
    userContour = [];

    recorder = new window.MediaRecorder(stream);
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data?.size) chunks.push(event.data);
    });
    recorder.addEventListener('error', (event) => {
      recorderError = event.error?.name || event.error?.message || 'Recording Error';
      stopRecorder();
    });
    recorder.addEventListener('stop', () => {
      if (recordingTimeout) window.clearTimeout(recordingTimeout);
      recordingTimeout = 0;
      window.cancelAnimationFrame(animationHandle);
      try {
        source?.disconnect();
      } catch (error) {
        recorderError = [recorderError, `audio cleanup failed (${error?.name || 'browser error'})`]
          .filter(Boolean)
          .join('; ');
      } finally {
        stream.getTracks().forEach((track) => track.stop());
        activeRecording = null;
        if (button) {
          button.disabled = false;
          button.textContent = 'Record My Voice';
        }
      }

      if (recorderError) {
        if (feedback) feedback.textContent = `Recording failed (${recorderError}).`;
        syncVoiceMirror();
        return;
      }
      if (chunks.length) {
        if (recordedUrl) URL.revokeObjectURL(recordedUrl);
        recordedUrl = URL.createObjectURL(new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' }));
      }
      if (userContour.length) {
        userBaseline = Math.round(userContour.slice().sort((a, b) => a - b)[Math.floor(userContour.length / 2)]);
        const badge = document.getElementById('voiceProfileBadge');
        if (badge) badge.textContent = `Register: ${userBaseline} Hz`;
      }
      const target = toneContour(phrase, language);
      drawContour(target, userContour);
      if (feedback) {
        const result = contourFeedback(target, userContour, language);
        feedback.textContent = autoStopped
          ? `Recording stopped at the 10-second limit. ${result}`
          : result;
      }
      syncVoiceMirror();
    });

    recorder.start();
    activeRecording = recorder;
    if (button) button.textContent = 'Stop Recording';
    if (feedback) feedback.textContent = 'Listening — Say The Phrase Once, Clearly, Then Stop. Recording Is Processed Locally.';

    const sample = () => {
      if (activeRecording !== recorder) return;
      frames += 1;
      try {
        if (frames % 2 === 0) {
          analyser.getFloatTimeDomainData(buffer);
          const pitch = detectPitch(buffer, context.sampleRate);
          if (pitch) userContour.push(pitch);
        }
      } catch (error) {
        recorderError = `audio analysis failed (${error?.name || 'browser error'})`;
        stopRecorder();
        return;
      }
      animationHandle = window.requestAnimationFrame(sample);
    };
    sample();
    recordingTimeout = window.setTimeout(() => {
      if (activeRecording !== recorder || recorder.state === 'inactive') return;
      autoStopped = true;
      recorder.stop();
    }, 10_000);
  } catch (error) {
    recorderError = `recording failed (${error?.name || 'browser error'})`;
    if (recorder && activeRecording === recorder) {
      stopRecorder();
      if (activeRecording === recorder) return;
    }
    stream?.getTracks().forEach((track) => track.stop());
    try {
      source?.disconnect();
    } catch (cleanupError) {
      recorderError += `; audio cleanup failed (${cleanupError?.name || 'browser error'})`;
    }
    if (feedback) {
      feedback.textContent = error?.name === 'NotAllowedError'
        ? 'Microphone access was refused. Allow it in the browser settings and try again; no audio was recorded.'
        : `${recorderError}. No Audio Was Uploaded.`;
    }
  } finally {
    recordingPending = false;
    if (button) {
      button.disabled = false;
      if (!activeRecording) button.textContent = 'Record My Voice';
    }
  }
}

function playOwnRecording() {
  const feedback = document.getElementById('vmFeedback');
  if (!recordedUrl) {
    if (feedback) feedback.textContent = 'Record Your Voice First, Then The Playback Becomes Available.';
    return;
  }
  const audio = new Audio(recordedUrl);
  audio.play().catch(() => {
    if (feedback) feedback.textContent = 'The Recording Could Not Be Played In This Browser.';
  });
}

function mirrorRegister() {
  const feedback = document.getElementById('vmFeedback');
  if (!userBaseline) {
    if (feedback) feedback.textContent = 'Record Your Voice Once So The Studio Can Learn Your Pitch Register.';
    playToneContour(currentPhrase, currentLanguage);
    return;
  }
  const played = playToneContour(currentPhrase, currentLanguage, { baseHz: userBaseline });
  if (played && feedback) {
    feedback.textContent = `Target contour played at ${userBaseline} Hz, the register measured from your recording.`;
  }
}

function renderHeritage() {
  const panel = document.getElementById('heritagePanel');
  if (!panel) return;
  const stories = getHeritageStories(heritageLanguage);
  const story = stories[heritageIndex % stories.length];

  panel.replaceChildren();

  const controls = document.createElement('div');
  controls.className = 'id-lab-controls';

  const label = document.createElement('label');
  label.className = 'muted';
  label.setAttribute('for', 'heritageLang');
  label.textContent = 'Language';

  const select = document.createElement('select');
  select.id = 'heritageLang';
  LAB_LANGUAGES.forEach((language) => {
    const option = document.createElement('option');
    option.value = language;
    option.textContent = language;
    option.selected = language === heritageLanguage;
    select.appendChild(option);
  });
  select.addEventListener('change', () => {
    heritageLanguage = normalizeLanguageName(select.value);
    heritageIndex = 0;
    renderHeritage();
  });

  const nextButton = document.createElement('button');
  nextButton.type = 'button';
  nextButton.className = 'secondary';
  nextButton.textContent = 'Next Story';
  nextButton.addEventListener('click', () => {
    heritageIndex = (heritageIndex + 1) % stories.length;
    renderHeritage();
  });

  const counter = document.createElement('span');
  counter.className = 'muted';
  counter.textContent = `Story ${(heritageIndex % stories.length) + 1} of ${stories.length}`;

  controls.append(label, select, nextButton, counter);

  const article = document.createElement('article');
  article.className = 'id-heritage';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'id-heritage__eyebrow';
  eyebrow.textContent = `Proverb example · ${heritageLanguage}`;

  const heading = document.createElement('h2');
  heading.textContent = story.title;

  const reviewNote = document.createElement('p');
  reviewNote.className = 'id-lab-copy';
  reviewNote.textContent = 'Wording, Interpretation, And Customs May Vary By Community. Use This Example For Practice And Confirm It With A Fluent Local Speaker.';

  const native = document.createElement('p');
  native.className = 'id-heritage__proverb';
  native.lang = speechLocaleFor(heritageLanguage);
  native.textContent = story.native;

  const tones = document.createElement('p');
  tones.className = 'id-heritage__tones';
  tones.textContent = describeTones(story.native, heritageLanguage);

  const meanings = document.createElement('dl');
  meanings.className = 'id-heritage__meanings';
  [['Literal Meaning', story.literal], ['Idiomatic Meaning', story.idiomatic]].forEach(([term, value]) => {
    const dt = document.createElement('dt');
    dt.textContent = term;
    const dd = document.createElement('dd');
    dd.textContent = value;
    meanings.append(dt, dd);
  });

  const storyText = document.createElement('p');
  storyText.textContent = story.english;

  const moral = document.createElement('p');
  moral.className = 'id-heritage__moral';
  moral.textContent = story.moral;

  const vocabulary = document.createElement('ul');
  vocabulary.className = 'id-heritage__vocab';
  story.vocabulary.forEach((item) => {
    const entry = document.createElement('li');
    const strong = document.createElement('strong');
    strong.lang = speechLocaleFor(heritageLanguage);
    strong.textContent = item.native;
    entry.append(strong, document.createTextNode(` — ${item.english}`));
    vocabulary.appendChild(entry);
  });

  const hear = document.createElement('button');
  hear.type = 'button';
  hear.className = 'secondary';
  hear.textContent = 'Hear The Proverb';
  hear.addEventListener('click', () => speakPhrase(story.native, heritageLanguage, 0.85));

  const question = document.createElement('h3');
  question.textContent = story.question;

  const choices = document.createElement('div');
  choices.className = 'id-heritage__choices';
  const feedback = document.createElement('p');
  feedback.className = 'id-lab-feedback';
  feedback.setAttribute('aria-live', 'polite');
  feedback.textContent = 'Choose The Answer That Fits The Proverb.';

  story.options.forEach((option, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    button.dataset.correct = String(index === story.correct);
    button.textContent = option;
    button.addEventListener('click', () => {
      const correct = index === story.correct;
      Array.from(choices.children).forEach((child) => child.setAttribute('aria-pressed', 'false'));
      button.setAttribute('aria-pressed', 'true');
      feedback.textContent = correct
        ? `Correct. ${story.explanation}`
        : `Not Quite — The Answer Is “${story.options[story.correct]}”. ${story.explanation}`;
    });
    choices.appendChild(button);
  });

  article.append(eyebrow, heading, reviewNote, native, tones, meanings, storyText, moral, vocabulary, hear, question, choices, feedback);
  panel.append(controls, article);
}

function tutorState() {
  return {
    language: normalizeLanguageName(document.getElementById('aiLang')?.value || currentLanguage),
    level: document.getElementById('aiLevel')?.value || 'Elementary',
  };
}

const TUTOR_AGE_GROUP = '9-12';
const MAX_SPOKEN_REPLY = 900;
let tutorHistory = [];
let tutorConversationId = '';
let tutorBusy = false;
let labAudio = null;

/**
 * Speak a phrase with the Ìdíléwa voice service and fall back to the device
 * voice when the service is unreachable, so sound never silently disappears.
 */
async function playLabSpeech(text, language) {
  const phrase = String(text ?? '').trim().slice(0, MAX_SPOKEN_REPLY);
  if (!phrase || typeof window === 'undefined') return;
  try {
    const blob = await synthesizeSpeech({
      text: phrase,
      language: languageCodeFor(language),
    });
    const url = URL.createObjectURL(blob);
    if (labAudio) {
      labAudio.pause();
      labAudio = null;
    }
    labAudio = new Audio(url);
    labAudio.addEventListener('ended', () => URL.revokeObjectURL(url), { once: true });
    await labAudio.play();
    return;
  } catch {
    speakPhrase(phrase, language, 0.85);
  }
}

function appendTutorBubble(text, { mine = false, speech = null, pending = false } = {}) {
  const log = document.getElementById('chatLog');
  if (!log) return null;
  const bubble = document.createElement('div');
  bubble.className = `chatBubble${mine ? ' mine' : ''}${pending ? ' id-pending' : ''}`;
  bubble.textContent = text;
  if (!mine && speech?.text) {
    const listen = document.createElement('button');
    listen.type = 'button';
    listen.className = 'Secondary Id-Bubble-Action';
    listen.textContent = 'Hear It';
    listen.addEventListener('click', () => playLabSpeech(speech.text, speech.language || tutorState().language));
    bubble.appendChild(listen);
  }
  log.appendChild(bubble);
  log.scrollTop = log.scrollHeight;
  return bubble;
}

function appendTutorNote(text) {
  const log = document.getElementById('chatLog');
  if (!log) return;
  const note = document.createElement('p');
  note.className = 'id-lab-copy id-tutor-note';
  note.textContent = text;
  log.appendChild(note);
  log.scrollTop = log.scrollHeight;
}

function setTutorBusy(busy) {
  tutorBusy = busy;
  const send = document.querySelector('#aiChat .Chatcontrols Button.Primary');
  if (send) {
    send.disabled = busy;
    send.textContent = busy ? 'Thinking…' : 'Send';
  }
  const field = document.getElementById('chatInput');
  if (field) field.disabled = busy;
}

function resetTutor() {
  const log = document.getElementById('chatLog');
  if (!log) return;
  const { language, level } = tutorState();
  log.replaceChildren();
  tutorHistory = [];
  tutorConversationId = '';
  const greeting = LESSON_SETS[language].greeting;
  appendTutorBubble(
    `Ìjìròrò here, your ${language} tutor on the ${level} track.\n\nTarget: ${greeting.native}\nPronunciation: ${describeTones(greeting.native, language)}\nMeaning: ${greeting.english}\nNote: When the live tutor is online, answers are generated for your question and checked against the lesson notes. When it is offline, the lesson knowledge base answers instead.\nYour turn: ask for vowels, consonants, tones, numbers, family words, a proverb, code reasoning, or “how do you say water?”.`,
    { speech: { text: greeting.native, language } },
  );
  tutorStarted = true;
}

function ensureTutorWelcome() {
  const log = document.getElementById('chatLog');
  if (!log) return;
  if (!tutorStarted || !log.childElementCount) resetTutor();
}

async function sendTutorMessage(customText) {
  const field = document.getElementById('chatInput');
  const value = String(customText ?? field?.value ?? '').trim();
  if (!value || tutorBusy) return;
  ensureTutorWelcome();
  appendTutorBubble(value, { mine: true });
  if (field && customText === undefined) field.value = '';

  const { language, level } = tutorState();
  const history = tutorHistory.slice(-12);
  tutorHistory.push({ role: 'user', text: value });

  const pending = appendTutorBubble('Ìjìròrò Is Thinking…', { pending: true });
  setTutorBusy(true);
  try {
    const { sendAiChatMessage } = await import('./aiChatClient.js');
    const result = await sendAiChatMessage({
      language: languageCodeFor(language),
      ageGroup: TUTOR_AGE_GROUP,
      level,
      message: value,
      conversationId: tutorConversationId,
      messages: history,
    });
    pending?.remove();
    tutorConversationId = result.conversationId || tutorConversationId;
    tutorHistory.push({ role: 'assistant', text: result.reply });
    appendTutorBubble(result.reply, { speech: { text: result.reply, language } });
  } catch (error) {
    pending?.remove();
    const reply = buildTutorReply(value, { language, level });
    tutorHistory.push({ role: 'assistant', text: reply.text });
    appendTutorBubble(reply.text, { speech: reply.speech });
    appendTutorNote(
      `The Live Tutor Is Unavailable Right Now${error?.status === 429 ? ' (too many messages)' : ''}. `
      + 'This Answer Comes From The Ìdíléwa Lesson Notes.',
    );
  } finally {
    setTutorBusy(false);
  }
}

function tutorRecordingLanguage() {
  return languageCodeFor(tutorState().language);
}

async function recordTutorQuestion(button) {
  if (tutorBusy) return;
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia
    || typeof MediaRecorder === 'undefined') {
    appendTutorNote('This Browser Cannot Record Audio. Type Your Question Instead.');
    return;
  }

  button.disabled = true;
  button.textContent = 'Listening…';
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    button.disabled = false;
    button.textContent = 'Speak';
    appendTutorNote('Microphone Access Was Blocked. Allow It In Your Browser, Or Type Your Question.');
    return;
  }

  const chunks = [];
  const recorder = new MediaRecorder(stream);
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data?.size) chunks.push(event.data);
  });
  const stopped = new Promise((resolve) => recorder.addEventListener('stop', resolve, { once: true }));
  const stopTimer = window.setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), 15_000);
  recorder.start();

  try {
    await stopped;
    window.clearTimeout(stopTimer);
    const audio = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
    if (!audio.size) throw new Error('empty');
    const { text } = await transcribeSpeech(audio, tutorRecordingLanguage());
    const field = document.getElementById('chatInput');
    if (field) field.value = text;
    await sendTutorMessage();
  } catch {
    appendTutorNote('That Recording Could Not Be Transcribed. Try Again, Or Type Your Question.');
  } finally {
    window.clearTimeout(stopTimer);
    stream.getTracks().forEach((track) => track.stop());
    button.disabled = false;
    button.textContent = 'Speak';
  }
}

function wireTutorMicrophone() {
  const controls = document.querySelector('#aiChat .Chatcontrols');
  if (!controls || controls.querySelector('[data-idilewa-mic]')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.dataset.idilewaMic = 'true';
  button.textContent = 'Speak';
  button.setAttribute('aria-label', 'Speak Your Question Instead Of Typing It');
  button.addEventListener('click', () => recordTutorQuestion(button));
  controls.appendChild(button);
}

function wireTutor() {
  const section = document.getElementById('aiChat');
  if (!section || section.dataset.ready === 'true') return;
  section.dataset.ready = 'true';
  document.getElementById('aiLang')?.addEventListener('change', resetTutor);
  document.getElementById('aiLevel')?.addEventListener('change', resetTutor);
  wireTutorMicrophone();
  ensureTutorWelcome();
}

function studioLanguage() {
  const select = document.getElementById('studioLang');
  return normalizeLanguageName(select?.value || currentLanguage);
}

function studioDirection() {
  const direction = document.getElementById('direction')?.textContent || '';
  return direction.trim().toLowerCase().startsWith('english') ? 'en-native' : 'native-en';
}

function renderTranslationDetail(result) {
  const panel = document.getElementById('translationDetail');
  if (!panel) return;
  panel.replaceChildren();

  const status = document.createElement('p');
  status.className = 'id-translation__status';
  status.textContent = result.status === 'missing'
    ? 'Not Translated'
    : `${result.statusLabel} · confidence ${result.confidence}`;
  panel.appendChild(status);

  if (result.tones) {
    const tones = document.createElement('p');
    tones.className = 'id-translation__row';
    const label = document.createElement('span');
    label.textContent = 'Tones';
    const value = document.createElement('span');
    value.textContent = result.tones;
    tones.append(label, value);
    panel.appendChild(tones);
  }

  if (result.gloss.length) {
    const list = document.createElement('ul');
    list.className = 'id-translation__gloss';
    result.gloss.forEach((item) => {
      const entry = document.createElement('li');
      entry.textContent = item.known
        ? `${item.source} — ${item.target}`
        : `${item.source} — not in the lesson glossary`;
      list.appendChild(entry);
    });
    panel.appendChild(list);
  }

  const note = document.createElement('p');
  note.className = 'id-lab-copy';
  note.textContent = result.note;
  panel.appendChild(note);

  if (result.output) {
    const listen = document.createElement('button');
    listen.type = 'button';
    listen.className = 'secondary';
    listen.textContent = 'Hear The Translation';
    listen.addEventListener('click', () => {
      playLabSpeech(
        result.direction === 'native-en' ? result.input : result.output,
        result.language,
      );
    });
    panel.appendChild(listen);
  }
}

async function runStudioTranslation() {
  const source = document.getElementById('source');
  const target = document.getElementById('target');
  const message = document.getElementById('studioMsg');
  const language = studioLanguage();
  const text = source?.value ?? '';
  const direction = studioDirection();
  const result = translatePhrase(text, { language, direction });

  if (target) target.value = result.output;
  if (message) {
    message.textContent = result.status === 'missing'
      ? result.note
      : `${result.statusLabel} · ${direction === 'en-native' ? `English to ${language}` : `${language} to English`}`;
  }
  renderTranslationDetail(result);

  if (text.trim()) {
    const nativeCode = languageCodeFor(language);
    const sourceCode = direction === 'en-native' ? 'en' : nativeCode;
    const targetCode = direction === 'en-native' ? nativeCode : 'en';
    try {
      const live = await translateWithService({
        text: text.trim(),
        sourceLanguage: sourceCode,
        targetLanguage: targetCode,
      });
      if (target) target.value = live.translated_text;
      if (message) message.textContent = `Live translation · ${sourceCode.toUpperCase()} to ${targetCode.toUpperCase()}`;
    } catch {
      // Keep the curated lesson translation already rendered above.
    }
  }

  return result;
}

function syncCodeVocabulary() {
  const select = document.getElementById('academyLanguage');
  const code = select?.value || 'yo';
  const groups = gameWordGroups(code);
  const bodies = document.querySelectorAll('#codeLab .Id-Accordion-Rack .Id-Learning-Accordion .Id-Acc-Body P');
  bodies.forEach((node, index) => {
    if (groups[index]) node.textContent = groups[index];
  });
  const status = document.getElementById('academyLanguageStatus');
  const entry = CODE_TERMS[code] ?? CODE_TERMS.yo;
  if (status) status.textContent = `English + ${entry.name} · game controls, coding words and code reasoning update together`;
}

function runCodeExplanation() {
  const input = document.getElementById('codeMessage');
  const result = document.getElementById('codeResult');
  const select = document.getElementById('academyLanguage');
  const code = select?.value || 'yo';
  const value = input?.value ?? '';
  const reasoning = explainCodeReasoning(value, code);
  if (!result) return;
  result.textContent = [
    `Output: ${value}`,
    '',
    `English reasoning: ${reasoning.english}`,
    `${reasoning.languageName}: ${reasoning.native}`,
    '',
    'Key Coding Words:',
    reasoning.words.map((word) => `${word.en} — ${word.native}${word.descriptive ? ' (descriptive equivalent)' : ''}`).join(' · '),
  ].join('\n');
}

function wireCodeLab() {
  const select = document.getElementById('academyLanguage');
  if (!select || select.dataset.ready === 'true') return;
  select.dataset.ready = 'true';
  select.addEventListener('change', syncCodeVocabulary);
  syncCodeVocabulary();
}

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Wire the lab to the homepage. Safe to call more than once; every step is
 * guarded so pages without these sections are untouched.
 */
export function installLanguageLab() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;

  window.speakText = (text, localeOrLanguage, rate = 1) => speakPhrase(text, localeOrLanguage, rate);

  window.recordDemo = function recordDemo() {
    const panel = document.getElementById('voiceMirrorPanel');
    panel?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
    syncVoiceMirror();
    if (!activeRecording) toggleVoiceRecording();
  };

  window.translateText = runStudioTranslation;
  window.sendIdilewaChat = () => sendTutorMessage();
  window.chatPrompt = (text) => sendTutorMessage(text);
  window.answerHeritage = () => renderHeritage();
  window.runIdilewaCode = runCodeExplanation;

  window.IjiroroAI = {
    send: (text) => sendTutorMessage(text),
    resetWelcome: resetTutor,
    ensureWelcome: ensureTutorWelcome,
  };
  window.IdilewaVoice = {
    playPhraseToneGuide: (phrase, language, rate = 1) => playToneContour(phrase, language || currentLanguage, { rate }),
    toggleRecord: toggleVoiceRecording,
    syncWithCurrentLesson: syncVoiceMirror,
    playTargetContour: () => playToneContour(currentPhrase, currentLanguage, { baseHz: userBaseline }),
    playOwnRecording,
    playMirroredRegister: mirrorRegister,
  };
  window.IdilewaHeritage = { render: renderHeritage };
  window.IdilewaCodeTranslator = {
    syncAll: syncCodeVocabulary,
    explainCode: (input) => explainCodeReasoning(input, document.getElementById('academyLanguage')?.value || 'yo'),
  };
  window.IdilewaLanguageLab = {
    translate: (text, options) => translatePhrase(text, options),
    tutor: (text, options) => buildTutorReply(text, options),
    contour: (phrase, language) => toneContour(phrase, language),
    describeTones,
  };

  const previousGo = window.go;
  if (typeof previousGo === 'function' && !window.__idilewaLanguageLabGo) {
    window.__idilewaLanguageLabGo = true;
    window.go = function go(id) {
      const result = previousGo.apply(this, arguments);
      if (id === 'learning') syncVoiceMirror();
      if (id === 'heritageLab') renderHeritage();
      if (id === 'aiChat') ensureTutorWelcome();
      if (id === 'studio') runStudioTranslation();
      if (id === 'codeLab') syncCodeVocabulary();
      return result;
    };
  }

  mountVoiceMirror();
  syncVoiceMirror();
  renderHeritage();
  wireTutor();
  wireCodeLab();

  const requestedView = new URLSearchParams(window.location.search).get('view');
  if (requestedView && requestedView !== 'home' && document.getElementById(requestedView)) {
    window.setTimeout(() => {
      if (typeof window.go !== 'function') {
        setStatus(`The Requested View “${requestedView}” Could Not Be Opened.`);
        return;
      }
      window.go(requestedView);
    }, 0);
  }

  return true;
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => installLanguageLab(), { once: true });
  } else {
    installLanguageLab();
  }
}


















/* END OF MODULE PART 2 */

