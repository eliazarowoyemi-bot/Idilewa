/**
 * Browser side of the pronunciation check.
 *
 * Records one phrase, measures its texture (voiced frames, volume, pitch
 * contour) in the browser and posts both the audio and those measurements to
 * /api/assess-speech. The server transcribes the recording and returns the real
 * word, tone and clarity scores, so the page never guesses a result.
 */
import { detectPitch, frameRms } from './pitchAnalysis.js';
import { normalizeLanguageCode } from './speechAssessment.js';

const DEFAULT_MAX_MS = 10_000;

function extensionForType(type = '') {
  if (/wav/i.test(type)) return 'wav';
  if (/mp4|m4a/i.test(type)) return 'm4a';
  if (/ogg/i.test(type)) return 'ogg';
  if (/mpeg|mp3/i.test(type)) return 'mp3';
  return 'webm';
}

/**
 * Watch a live microphone stream and describe what the clip actually contains.
 * Returns a stop() that closes the audio graph and hands back the profile.
 */
export function createAcousticCapture(stream, { window: browserWindow = globalThis.window } = {}) {
  const AudioContextCtor = browserWindow?.AudioContext || browserWindow?.webkitAudioContext;
  if (!AudioContextCtor || !stream) return { stop: () => null };

  let context;
  let source;
  let analyser;
  let frame = 0;
  try {
    context = new AudioContextCtor();
    source = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
  } catch {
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
      if (context && context.state !== 'closed') {
        void context.close().catch(() => {});
      }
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

  const stream = await media.getUserMedia({ audio: true });
  let recorder;
  try {
    recorder = mimeType
      ? new MediaRecorderCtor(stream, { mimeType })
      : new MediaRecorderCtor(stream);
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error(`Audio recording could not start: ${error instanceof Error ? error.message : 'unknown error'}.`);
  }

  const chunks = [];
  const capture = createAcousticCapture(stream, { window: browserWindow });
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

/** Post a recording and its acoustic profile. Resolves to the assessment. */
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

  const form = new FormData();
  form.append('audio', recording, `practice.${extensionForType(recording.type)}`);
  form.append('expected', phrase);
  form.append('language', normalizeLanguageCode(language));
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

export function assessmentPassed(result) {
  return result?.status === 'passed';
}
