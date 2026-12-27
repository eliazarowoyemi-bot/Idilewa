/**
 * Browser side of the pronunciation check.
 *
 * Records one phrase, measures its texture (voiced frames, volume, pitch
 * contour) in the browser and posts both the audio and those measurements to
 * /api/assess-speech. The server transcribes the recording and returns the real
 * word, tone and clarity scores, so the page never guesses a result.
 */
import { detectPitch, frameRms } from './pitchAnalysis.js';
import { assessPronunciation, normalizeLanguageCode } from './speechAssessment.js';

const DEFAULT_MAX_MS = 10_000;
const ASSESSMENT_CACHE_MS = 120_000;
const ASSESSMENT_CACHE_LIMIT = 20;
const assessmentCache = new Map();
const inFlightAssessments = new Map();

/**
 * Audio constraints that keep the upload small and the voice clean. The
 * sample rate is ideal rather than required, because some mobile browsers
 * refuse a hard 16 kHz constraint.
 */
export function speechAudioConstraints() {
  return {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: { ideal: 1 },
    sampleRate: { ideal: 16_000 },
  };
}

/** Opus at 32 kbps is clear speech at a fraction of a default recording. */
export function speechRecorderOptions(mimeType = '') {
  return {
    ...(mimeType ? { mimeType } : {}),
    audioBitsPerSecond: 32_000,
  };
}

/**
 * True when the local acoustic profile contains no usable speech. The check is
 * deliberately conservative: it only refuses a clip that is both very quiet
 * and has almost no pitched frames, so a soft or shy learner still gets a
 * transcription.
 */
export function isSilentAcoustic(acoustic) {
  if (!acoustic || typeof acoustic !== 'object') return false;
  const durationMs = Number(acoustic.durationMs) || 0;
  const voicedRatio = Number(acoustic.voicedRatio) || 0;
  const peakRms = Number(acoustic.peakRms) || 0;
  const hasPitch = Array.isArray(acoustic.pitchSamples) && acoustic.pitchSamples.length > 0;
  if (durationMs < 300) return true;
  return !hasPitch && voicedRatio < 0.02 && peakRms < 0.01;
}

function assessmentFingerprint({ recording, lessonKey, lessonId, acoustic }) {
  return [
    lessonKey || lessonId || '',
    recording?.size || 0,
    recording?.type || '',
    acoustic?.durationMs || 0,
    acoustic?.voicedFrames || 0,
    acoustic?.averageRms || 0,
    acoustic?.peakRms || 0,
    Array.isArray(acoustic?.pitchSamples) ? acoustic.pitchSamples.length : 0,
  ].join('|');
}

function readAssessmentCache(key) {
  const entry = assessmentCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > ASSESSMENT_CACHE_MS) {
    assessmentCache.delete(key);
    return null;
  }
  return entry.result;
}

function writeAssessmentCache(key, result) {
  if (assessmentCache.size >= ASSESSMENT_CACHE_LIMIT) {
    assessmentCache.delete(assessmentCache.keys().next().value);
  }
  assessmentCache.set(key, { at: Date.now(), result });
}

/** Test hook: one conversation should start with a clean cache. */
export function clearAssessmentCache() {
  assessmentCache.clear();
  inFlightAssessments.clear();
}

function extensionForType(type = '') {
  if (/wav/i.test(type)) return 'wav';
  if (/mp4|m4a/i.test(type)) return 'm4a';
  if (/ogg/i.test(type)) return 'ogg';
  if (/mpeg|mp3/i.test(type)) return 'mp3';
  return 'webm';
}

function closeAudioContext(context) {
  if (!context || context.state === 'closed') return;
  try {
    const closing = context.close?.();
    if (closing && typeof closing.catch === 'function') closing.catch(() => {});
  } catch {
    /* A context that is already gone needs no cleanup. */
  }
}

/**
 * Watch a live microphone stream and describe what the clip actually contains.
 * Returns a stop() that closes the audio graph and hands back the profile.
 */
export function createAcousticCapture(stream, {
  window: browserWindow = globalThis.window,
  context: providedContext = null,
} = {}) {
  const AudioContextCtor = browserWindow?.AudioContext || browserWindow?.webkitAudioContext;
  if (!stream || (!providedContext && !AudioContextCtor)) return { stop: () => null };

  let context = providedContext;
  let source;
  let analyser;
  let frame = 0;
  try {
    if (!context) context = new AudioContextCtor();
    // iOS starts a new context suspended. Resuming here keeps the pitch trace
    // alive even when the user gesture has already been consumed by getUserMedia.
    if (context.state === 'suspended' && typeof context.resume === 'function') {
      void context.resume().catch(() => {});
    }
    source = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
  } catch {
    closeAudioContext(context);
    return { stop: () => null };
  }

  const samples = new Float32Array(analyser.fftSize);
  const stats = {
    startedAt: Date.now(),
    frames: 0,
    voicedFrames: 0,
    rmsSum: 0,
    peakRms: 0,
    pitchSamples: [],
  };
  let stopped = false;

  const schedule = browserWindow?.requestAnimationFrame
    ? (callback) => browserWindow.requestAnimationFrame(callback)
    : (callback) => setTimeout(callback, 16);
  const cancel = browserWindow?.cancelAnimationFrame
    ? (handle) => browserWindow.cancelAnimationFrame(handle)
    : (handle) => clearTimeout(handle);

  const tick = () => {
    if (stopped || !analyser) return;
    try {
      analyser.getFloatTimeDomainData(samples);
      const rms = frameRms(samples);
      stats.frames += 1;
      stats.rmsSum += rms;
      stats.peakRms = Math.max(stats.peakRms, rms);
      const pitch = detectPitch(samples, context.sampleRate);
      if (pitch) {
        stats.voicedFrames += 1;
        if (stats.pitchSamples.length < 500) stats.pitchSamples.push(pitch);
      }
    } catch {
      // A closed context simply ends the trace; the recording still stands.
      stopped = true;
      return;
    }
    frame = schedule(tick);
  };
  tick();

  return {
    stop() {
      if (stopped) return null;
      stopped = true;
      cancel(frame);
      try {
        source?.disconnect();
      } catch {
        // The graph may already be gone.
      }
      closeAudioContext(context);
      return {
        durationMs: Math.max(0, Date.now() - stats.startedAt),
        frames: stats.frames,
        voicedFrames: stats.voicedFrames,
        voicedRatio: stats.frames ? Number((stats.voicedFrames / stats.frames).toFixed(3)) : 0,
        averageRms: stats.frames ? Number((stats.rmsSum / stats.frames).toFixed(4)) : 0,
        peakRms: Number(stats.peakRms.toFixed(4)),
        pitchSamples: stats.pitchSamples.slice(0, 500),
      };
    },
  };
}

/**
 * Start a manual recording. `stop()` resolves with the audio blob and its
 * acoustic profile; the recording also stops itself at `maxMs`.
 */
export async function startSpeechRecording({
  window: browserWindow = globalThis.window,
  maxMs = DEFAULT_MAX_MS,
  mimeType = '',
} = {}) {
  const media = browserWindow?.navigator?.mediaDevices || globalThis.navigator?.mediaDevices;
  const MediaRecorderCtor = browserWindow?.MediaRecorder || globalThis.MediaRecorder;
  if (!media?.getUserMedia || typeof MediaRecorderCtor === 'undefined') {
    throw new Error('This browser cannot record audio. Use a browser with microphone support.');
  }

  const AudioContextCtor = browserWindow?.AudioContext || browserWindow?.webkitAudioContext;
  let audioContext = null;
  if (AudioContextCtor) {
    try {
      audioContext = new AudioContextCtor();
      // Create and unlock the context inside the tap, before the microphone
      // permission await, so iOS does not leave it suspended.
      if (audioContext.state === 'suspended' && typeof audioContext.resume === 'function') {
        void audioContext.resume().catch(() => {});
      }
    } catch {
      audioContext = null;
    }
  }

  let stream;
  try {
    stream = await media.getUserMedia({ audio: speechAudioConstraints() });
  } catch (error) {
    closeAudioContext(audioContext);
    throw error;
  }
  let recorder;
  try {
    recorder = new MediaRecorderCtor(stream, speechRecorderOptions(mimeType));
  } catch (error) {
    try {
      recorder = mimeType
        ? new MediaRecorderCtor(stream, { mimeType })
        : new MediaRecorderCtor(stream);
    } catch (fallbackError) {
      stream.getTracks().forEach((track) => track.stop());
      closeAudioContext(audioContext);
      throw new Error(`Audio recording could not start: ${fallbackError instanceof Error ? fallbackError.message : 'unknown error'}.`);
    }
  }

  const chunks = [];
  const capture = createAcousticCapture(stream, { window: browserWindow, context: audioContext });
  const startedAt = Date.now();
  let timer = 0;
  let finished = false;

  const cleanup = () => {
    if (timer) clearTimeout(timer);
    timer = 0;
    stream.getTracks().forEach((track) => track.stop());
  };

  const result = new Promise((resolve, reject) => {
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data?.size) chunks.push(event.data);
    });
    recorder.addEventListener('error', (event) => {
      const message = event?.error?.message || event?.error?.name || 'recording error';
      cleanup();
      capture.stop();
      reject(new Error(`Recording failed (${message}).`));
    });
    recorder.addEventListener('stop', () => {
      if (finished) return;
      finished = true;
      cleanup();
      const acoustic = capture.stop();
      const blob = new Blob(chunks, {
        type: chunks[0]?.type || recorder.mimeType || 'audio/webm',
      });
      if (!blob.size) {
        reject(new Error('No audio was recorded. Try again.'));
        return;
      }
      resolve({
        blob,
        acoustic: acoustic
          ? { ...acoustic, durationMs: Math.max(acoustic.durationMs, Date.now() - startedAt) }
          : null,
      });
    });
  });

  try {
    recorder.start();
  } catch (error) {
    cleanup();
    capture.stop();
    throw new Error(`Audio recording could not start: ${error instanceof Error ? error.message : 'unknown error'}.`);
  }
  timer = setTimeout(() => {
    if (recorder.state === 'recording') {
      try {
        recorder.stop();
      } catch {
        // stop() below reports the failure.
      }
    }
  }, maxMs);

  return {
    get state() {
      return recorder.state;
    },
    stop() {
      if (recorder.state === 'recording') {
        try {
          recorder.stop();
        } catch {
          // A recorder that already stopped is not an error for the learner.
        }
      }
      return result;
    },
    cancel() {
      try {
        if (recorder.state === 'recording') recorder.stop();
      } catch {
        // Nothing to release.
      }
      cleanup();
      capture.stop();
    },
  };
}

async function postAssessment({
  recording,
  phrase,
  language,
  lessonId,
  lessonKey,
  translation,
  acoustic,
  accessToken,
  browserWindow,
}) {
  const form = new FormData();
  form.append('audio', recording, `practice.${extensionForType(recording.type)}`);
  form.append('expected', phrase);
  form.append('language', language);
  if (lessonId !== null && lessonId !== undefined) form.append('lessonId', String(lessonId));
  if (lessonKey) form.append('lessonKey', String(lessonKey).slice(0, 120));
  if (translation) form.append('translation', String(translation).slice(0, 500));
  if (acoustic) form.append('acoustic', JSON.stringify(acoustic));

  const fetchImpl = browserWindow?.fetch || globalThis.fetch;
  const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
  const response = await fetchImpl('/api/assess-speech', {
    method: 'POST',
    body: form,
    cache: 'no-store',
    headers,
  });

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The pronunciation service returned an invalid response. Try again.');
  }

  if (!response.ok) {
    const error = new Error(
      typeof result?.error === 'string' ? result.error : 'The recording could not be checked.',
    );
    error.status = response.status;
    throw error;
  }
  if (typeof result?.wordAccuracy !== 'number' || typeof result?.status !== 'string') {
    throw new Error('The pronunciation service returned an incomplete result. Try again.');
  }
  return result;
}

/**
 * Post a recording and its acoustic profile. Resolves to the assessment.
 * Silence is refused locally, before any audio leaves the device, and the same
 * clip is never uploaded twice.
 */
export async function assessSpeech({
  recording,
  expected,
  language = 'yo',
  lessonId = null,
  lessonKey = '',
  translation = '',
  acoustic = null,
  accessToken = '',
  window: browserWindow = globalThis.window,
} = {}) {
  const phrase = String(expected ?? '').trim();
  if (!recording || !recording.size) throw new Error('Record the phrase before asking for a check.');
  if (!phrase) throw new Error('This lesson has no phrase to compare against.');
  const code = normalizeLanguageCode(language);

  if (isSilentAcoustic(acoustic)) {
    const result = assessPronunciation({
      expected: phrase,
      recognised: '',
      language: code,
      lessonId,
      translation,
      acoustic,
    });
    return {
      ...result,
      provider: 'local',
      localOnly: true,
      xpAwarded: 0,
      xpNote: 'No audio was sent because the recording was silent.',
    };
  }

  const key = assessmentFingerprint({ recording, lessonKey, lessonId, acoustic });
  const cached = readAssessmentCache(key);
  if (cached) {
    return {
      ...cached,
      xpAwarded: 0,
      xpNote: cached.xpAwarded
        ? 'This recording was already checked.'
        : cached.xpNote || 'This recording was already checked.',
    };
  }
  const pending = inFlightAssessments.get(key);
  if (pending) return pending;

  const task = postAssessment({
    recording,
    phrase,
    language: code,
    lessonId,
    lessonKey,
    translation,
    acoustic,
    accessToken,
    browserWindow,
  }).then((result) => {
    writeAssessmentCache(key, result);
    return result;
  }).finally(() => {
    inFlightAssessments.delete(key);
  });
  inFlightAssessments.set(key, task);
  return task;
}

export function assessmentPassed(result) {
  return result?.status === 'passed';
}
