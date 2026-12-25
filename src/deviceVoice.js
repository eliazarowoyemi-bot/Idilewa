/**
 * The device's own speech engine, used only when it really speaks the language.
 *
 * A browser with no Yorùbá voice does not stay silent: it reads Yorùbá with an
 * English voice, which drops every tone mark and teaches the wrong word. A
 * missing voice has to mean "no device voice", never "close enough".
 */

export function deviceVoiceFor(voices, locale) {
  const wanted = String(locale || '').toLowerCase();
  if (!wanted) return null;
  const list = Array.isArray(voices) ? voices : [];
  const base = wanted.split('-')[0];
  return list.find((voice) => String(voice?.lang || '').toLowerCase() === wanted)
    || list.find((voice) => String(voice?.lang || '').toLowerCase().startsWith(`${base}-`))
    || list.find((voice) => String(voice?.lang || '').toLowerCase() === base)
    || null;
}

/**
 * Speak `text` on the device.
 * Returns 'device' when it spoke, 'no-voice' when the device has no voice for
 * that language, and 'unsupported' when the browser has no speech engine.
 */
export function speakOnDevice(text, locale, { rate = 1, pitch = 1, window: win = globalThis.window } = {}) {
  const phrase = String(text ?? '').trim();
  if (!phrase) return 'unsupported';
  if (!win?.speechSynthesis || typeof win.SpeechSynthesisUtterance !== 'function') return 'unsupported';
  const voice = deviceVoiceFor(win.speechSynthesis.getVoices?.() || [], locale);
  const isEnglish = String(locale || '').toLowerCase().startsWith('en');
  // English always has a fallback meaning; a tone language never does.
  if (!voice && !isEnglish) return 'no-voice';
  try {
    const utterance = new win.SpeechSynthesisUtterance(phrase);
    utterance.lang = locale;
    utterance.rate = rate;
    utterance.pitch = pitch;
    if (voice) utterance.voice = voice;
    win.speechSynthesis.cancel();
    win.speechSynthesis.speak(utterance);
    return 'device';
  } catch {
    return 'unsupported';
  }
}
