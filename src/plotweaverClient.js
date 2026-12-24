function getApiBase() {
  const hostname = typeof window !== 'undefined'
    ? window.location?.hostname?.toLowerCase() || ''
    : '';
  if (hostname === 'idilewa.com') return '';
  if (hostname === 'www.idilewa.com') return 'https://idilewa.com';

  const configured = import.meta.env?.VITE_PLOTWEAVER_API_BASE_URL?.trim().replace(/\/+$/, '');
  const normalizedConfigured = configured?.replace(
    /^(https?:\/\/)www\.idilewa\.com(?=\/|$)/i,
    '$1idilewa.com',
  );
  if (normalizedConfigured) return normalizedConfigured;
  if (hostname.endsWith('.github.io')
    || hostname === 'localhost'
    || hostname === '127.0.0.1') {
    return 'https://idilewa.com';
  }
  return '';
}

function endpoint(path) {
  return `${getApiBase()}/api/plotweaver/${path}`;
}

/**
 * Which provider answered a voice call. The server tries the paid Plotweaver
 * studio first and falls back to the Ìdíléwa voice service, and it names the
 * winner in `X-Voice-Provider` so a page can say whose voice is speaking.
 */
function providerOf(response, fallback = 'plotweaver') {
  const header = response?.headers?.get?.('x-voice-provider');
  return header ? header.trim().toLowerCase() : fallback;
}

function withProvider(blob, provider) {
  if (blob && typeof blob === 'object') {
    try {
      Object.defineProperty(blob, 'provider', { value: provider, enumerable: false });
    } catch {
      // A frozen Blob still plays; only the label is lost.
    }
  }
  return blob;
}

async function responseError(response) {
  let result;
  try {
    result = await response.json();
  } catch {
    result = null;
  }
  if (response.status === 402 && result?.code === 'credits_exhausted') {
    const { reportCreditExhaustion } = await import('./creditsClient.js');
    reportCreditExhaustion(result);
  }
  const reason = result?.providerMessage ? ` (${result.providerMessage})` : '';
  return new Error(
    result?.error
      ? `${result.error}${reason}`
      : `Idilewa voice service request failed (${response.status}).`,
  );
}

export async function getPlotweaverLanguages(service) {
  const query = service ? `?service=${encodeURIComponent(service)}` : '';
  const response = await fetch(endpoint(`languages${query}`), {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw await responseError(response);
  const languages = await response.json();
  if (!Array.isArray(languages)) throw new Error('Idilewa voice service returned an invalid language list.');
  return languages.filter((language) => typeof language?.code === 'string'
    && typeof language?.name === 'string'
    && Array.isArray(language?.services));
}

/**
 * Whether the deployment can speak, clone and transcribe. Used by the
 * Development Centre to show a learner what the studio can do right now.
 */
export async function getPlotweaverStatus() {
  const response = await fetch(endpoint('status'), {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!response.ok) throw await responseError(response);
  const status = await response.json();
  return {
    studioVoice: status?.studioVoice === true,
    fallbackVoice: status?.fallbackVoice === true,
    voiceCloning: status?.voiceCloning === true,
    transcription: status?.transcription === true,
    translation: status?.translation === true,
  };
}

export async function getPlotweaverVoices({ language, type } = {}) {
  const query = new URLSearchParams();
  if (language) query.set('language', language);
  if (type) query.set('type', type);
  const suffix = query.size ? `?${query}` : '';
  const response = await fetch(endpoint(`voices${suffix}`), {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw await responseError(response);
  const voices = await response.json();
  if (!Array.isArray(voices)) throw new Error('Idilewa voice service returned an invalid voice list.');
  return voices.filter((voice) => typeof voice?.voice_id === 'string'
    && typeof voice?.name === 'string');
}

export async function getRecommendedPlotweaverVoice(language) {
  const voices = await getPlotweaverVoices({ language, type: 'builtin' });
  const supportsLanguage = (voice) => Array.isArray(voice.languages)
    && voice.languages.includes(language);
  const isNative = (voice) => voice.is_native === true
    && Array.isArray(voice.native_languages)
    && voice.native_languages.includes(language);
  const voice = voices.find((item) => item.recommended === true
      && isNative(item) && supportsLanguage(item))
    || voices.find((item) => isNative(item) && supportsLanguage(item));

  if (!voice) {
    throw new Error(`No native Plotweaver voice is available for ${language}.`);
  }
  return voice;
}

export async function synthesizePlotweaverSpeech({ text, language, voiceId, signal }) {
  const response = await fetch(endpoint('speech'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'audio/wav' },
    body: JSON.stringify({
      text,
      language,
      ...(voiceId ? { voice_id: voiceId } : {}),
    }),
    signal,
  });
  if (!response.ok) throw await responseError(response);
  return withProvider(await response.blob(), providerOf(response));
}

export function speakWithDeviceVoice(text, language) {
  const voiceWindow = typeof window === 'undefined' ? null : window;
  if (!voiceWindow?.speechSynthesis
    || typeof voiceWindow.SpeechSynthesisUtterance !== 'function') {
    return Promise.reject(new Error('Device speech is not available in this browser.'));
  }

  const utterance = new voiceWindow.SpeechSynthesisUtterance(text);
  utterance.lang = language;
  return new Promise((resolve, reject) => {
    utterance.onend = resolve;
    utterance.onerror = (event) => reject(new Error(
      `Device speech could not play this phrase${event?.error ? ` (${event.error})` : ''}.`,
    ));
    try {
      voiceWindow.speechSynthesis.cancel();
      voiceWindow.speechSynthesis.speak(utterance);
    } catch (error) {
      reject(error);
    }
  });
}

export async function translateWithPlotweaver({ text, sourceLanguage, targetLanguage, signal }) {
  const response = await fetch(endpoint('translations'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      text,
      source_language: sourceLanguage,
      target_language: targetLanguage,
    }),
    signal,
  });
  if (!response.ok) throw await responseError(response);
  const result = await response.json();
  if (typeof result?.translated_text !== 'string' || !result.translated_text.trim()) {
    throw new Error('Idilewa voice service returned no translated text.');
  }
  return result;
}

export async function transcribeWithPlotweaver(audio, language) {
  const formData = new FormData();
  const extension = audio.type.includes('ogg') ? 'ogg'
    : audio.type.includes('mp4') ? 'm4a'
      : audio.type.includes('wav') ? 'wav'
        : 'webm';
  formData.append('file', audio, `voice-practice.${extension}`);
  formData.append('language', language);
  const response = await fetch(endpoint('transcriptions'), {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: formData,
  });
  if (!response.ok) throw await responseError(response);
  const result = await response.json();
  if (typeof result?.text !== 'string') throw new Error('Idilewa voice service returned no transcription.');
  return { ...result, provider: result.provider || providerOf(response, 'plotweaver') };
}

export async function createPlotweaverVoice(formData) {
  const response = await fetch(endpoint('voices'), {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: formData,
  });
  if (!response.ok) throw await responseError(response);
  return response.json();
}
