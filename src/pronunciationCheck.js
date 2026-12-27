/**
 * Word-level check between a child's spoken recording (transcribed by the
 * Plotweaver speech model) and the word or phrase the lesson expects.
 *
 * Tone marks and underdots are removed before comparing because the model may
 * write them in a different way, but a different word must never pass.
 */

const LETTER_SWAPS = {
  '\u0181': 'b', // Ɓ
  '\u0253': 'b', // ɓ
  '\u018a': 'd', // Ɗ
  '\u0257': 'd', // ɗ
  '\u0198': 'k', // Ƙ
  '\u0199': 'k', // ƙ
  '\u01b3': 'y', // Ƴ
  '\u01b4': 'y', // ƴ
};

export function normalizeSpokenText(value) {
  return String(value ?? '')
    .replace(/[\u0181\u0253\u018a\u0257\u0198\u0199\u01b3\u01b4]/g, (ch) => LETTER_SWAPS[ch] || ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * True only when the child said the expected word or phrase. Extra short words
 * are allowed, but every expected word must appear, in order, exactly.
 */
export function spokenMatchesTarget(transcript, expected) {
  const heard = normalizeSpokenText(transcript);
  const want = normalizeSpokenText(expected);
  if (!heard || !want) return false;
  if (heard === want) return true;

  const heardTokens = heard.split(' ');
  const wantTokens = want.split(' ');
  let matched = 0;
  for (const token of heardTokens) {
    if (matched < wantTokens.length && token === wantTokens[matched]) matched += 1;
  }
  if (matched === 0) return false;
  const allowedExtra = 2;
  return matched === wantTokens.length && heardTokens.length - wantTokens.length <= allowedExtra;
}
