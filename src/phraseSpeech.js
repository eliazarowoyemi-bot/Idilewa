import { speakOnDevice } from './deviceVoice.js';
import { synthesizeSpeech } from './voiceClient.js';

const LANGUAGE_CODES = {
  'yorùbá': 'yo',
  yoruba: 'yo',
  'èdè yorùbá': 'yo',
  igbo: 'ig',
  'asụsụ igbo': 'ig',
  hausa: 'ha',
  swahili: 'sw',
  kiswahili: 'sw',
  'nigerian pidgin': 'pcm',
  pidgin: 'pcm',
  english: 'en',
};

const DEVICE_LOCALES = {
  yo: 'yo-NG',
  ig: 'ig-NG',
  ha: 'ha-NG',
  sw: 'sw-KE',
  pcm: 'en-NG',
  en: 'en-US',
};

/** Yorùbá, a display name or a BCP-47 locale all become the studio's code. */
export function speechLanguage(language) {
  const raw = String(language ?? '').trim();
  if (!raw) return 'en';
  const named = LANGUAGE_CODES[raw.toLowerCase()];
  if (named) return named;
  const base = raw.toLowerCase().replace(/_/g, '-').split('-')[0];
  return /^[a-z]{2,3}$/.test(base) ? base : 'en';
}

export function deviceLocale(language) {
  const code = speechLanguage(language);
  return DEVICE_LOCALES[code] || code;
}

function playBlob(blob, rate, window) {
  const url = window.URL.createObjectURL(blob);
  const audio = new window.Audio(url);
  audio.playbackRate = Math.min(1.5, Math.max(0.5, Number(rate) || 1));
  audio.addEventListener('ended', () => window.URL.revokeObjectURL(url), { once: true });
  return audio.play();
}

/**
 * The Ìdíléwa studio voice speaks first, because it is a native speaker of the
 * language. The device voice is only an outage fallback: a laptop with an
 * English voice reads Yorùbá as accented English, and that is the robotic
 * sound this order exists to prevent.
 */
export async function speakPhrase(text, language = 'en', {
  rate = 1,
  window = globalThis.window,
  synthesize = synthesizeSpeech,
} = {}) {
  const phrase = String(text ?? '').trim();
  if (!phrase) return 'none';
  try {
    const blob = await synthesize({ text: phrase, language: speechLanguage(language) });
    if (!blob) throw new Error('The studio returned no audio.');
    await playBlob(blob, rate, window);
    return 'studio';
  } catch {
    return speakOnDevice(phrase, deviceLocale(language), { rate, window });
  }
}
