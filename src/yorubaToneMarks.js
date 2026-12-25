/**
 * Yorùbá tone marks and sub-dots.
 *
 * Unmarked Yorùbá is ambiguous: "oko" can be ọkọ̀ (vehicle), ọ̀kọ̀ (spear) or
 * ọkọ (husband). Speech engines read unmarked text flat, so typed Yorùbá comes
 * out as English-accented syllables instead of Yorùbá. These helpers let the
 * voice service notice the missing marks before it speaks.
 */

const TONE_OR_DOT = /[\u0300\u0301\u1e62\u1e63\u1eb8\u1eb9\u1ecb\u1ecd\u1ecc\u1ee4\u1ee5\u00c0\u00c1\u00c8\u00c9\u00cc\u00cd\u00d2\u00d3\u00d9\u00da\u0144\u01f9\u00e0\u00e1\u00e8\u00e9\u00ec\u00ed\u00f2\u00f3\u00f9\u00fa]/;
const LETTER = /[a-zẹọṣ]/i;
const VOWEL = /[aeiouẹọ]/i;

/** Compose combining marks so one spelling has one code point sequence. */
export function normalizeYoruba(text) {
  return String(text ?? '').normalize('NFC');
}

/** Whether the text already carries a tone mark or a sub-dot. */
export function hasYorubaToneMarks(text) {
  return TONE_OR_DOT.test(normalizeYoruba(text));
}

/**
 * Whether the text looks like unmarked Yorùbá, where a speaker would have to
 * guess the tones. Marked text and text without vowels both answer false.
 */
export function needsYorubaToneMarks(text) {
  const value = normalizeYoruba(text).trim();
  if (!value || hasYorubaToneMarks(value)) return false;
  return LETTER.test(value) && VOWEL.test(value);
}

/** Whether a language code is Yorùbá, including regional forms like yo-NG. */
export function isYorubaLanguage(language) {
  return /^yo\b/i.test(String(language ?? '').trim());
}
