/**
 * Idilewa — Web Audio API UI Sound Effects ("Duolingo Juice")
 *
 * Synthesizes gentle, pleasant micro-interaction audio with zero external
 * audio file dependencies and persistent mute state in localStorage.
 *   - playTapPop()          -> crisp tactile pop on button/tile taps
 *   - playCorrectChime()    -> cheerful rising chime on correct answers
 *   - playWrongThud()       -> soft low thud on mistakes / locked nodes
 *   - playCelebrateFanfare()-> bright short triad on stage completion
 */

const MUTE_KEY = 'idilewa-sfx-muted';
let audioCtx = null;
const listeners = new Set();

function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

let muted = readMuted();

function getContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function emitMute() {
  listeners.forEach((fn) => {
    try {
      fn(muted);
    } catch {
      /* ignore listener errors */
    }
  });
}

export function isMuted() {
  return muted;
}

export function setMuted(next) {
  muted = Boolean(next);
  try {
    localStorage.setItem(MUTE_KEY, muted ? 'true' : 'false');
  } catch {
    /* ignore */
  }
  emitMute();
  return muted;
}

export function toggleMute() {
  const next = setMuted(!muted);
  if (!next) playTapPop();
  return next;
}

export function onMuteChange(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function tone({ freqStart, freqEnd = freqStart, duration = 0.09, type = 'sine', gainPeak = 0.12, delay = 0 }) {
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;

  try {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainPeak, start + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.01);
  } catch {
    /* fail silently on restricted audio devices */
  }
}

export function playTapPop() {
  tone({ freqStart: 420, freqEnd: 620, duration: 0.055, type: 'triangle', gainPeak: 0.08 });
}

export function playCorrectChime() {
  tone({ freqStart: 523.25, freqEnd: 523.25, duration: 0.14, type: 'sine', gainPeak: 0.13, delay: 0 });
  tone({ freqStart: 659.25, freqEnd: 659.25, duration: 0.18, type: 'sine', gainPeak: 0.13, delay: 0.08 });
  tone({ freqStart: 783.99, freqEnd: 783.99, duration: 0.24, type: 'triangle', gainPeak: 0.11, delay: 0.16 });
}

export function playWrongThud() {
  tone({ freqStart: 190, freqEnd: 118, duration: 0.18, type: 'triangle', gainPeak: 0.14, delay: 0 });
  tone({ freqStart: 145, freqEnd: 96, duration: 0.16, type: 'sine', gainPeak: 0.1, delay: 0.09 });
}

export function playCelebrateFanfare() {
  tone({ freqStart: 523.25, duration: 0.13, type: 'triangle', gainPeak: 0.11, delay: 0 });
  tone({ freqStart: 659.25, duration: 0.13, type: 'triangle', gainPeak: 0.11, delay: 0.09 });
  tone({ freqStart: 783.99, duration: 0.15, type: 'triangle', gainPeak: 0.11, delay: 0.18 });
  tone({ freqStart: 1046.5, duration: 0.34, type: 'sine', gainPeak: 0.12, delay: 0.28 });
}

if (typeof window !== 'undefined') {
  window.IdilewaSFX = {
    playTapPop,
    playCorrectChime,
    playWrongThud,
    playCelebrateFanfare,
    isMuted,
    setMuted,
    toggleMute,
  };
}
