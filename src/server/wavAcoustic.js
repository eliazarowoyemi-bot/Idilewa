import { detectPitch, frameRms } from '../pitchAnalysis.js';

const FRAME_SIZE = 1024;
const HOP = 512;
const MAX_SECONDS = 12;

function readSample(buffer, offset, format, bits) {
  if (format === 3 && bits === 32) return buffer.readFloatLE(offset);
  if (format !== 1) return null;
  if (bits === 16) return buffer.readInt16LE(offset) / 32768;
  if (bits === 24) {
    const value = buffer.readIntLE(offset, 3);
    return (value & 0x800000 ? value - 0x1000000 : value) / 8388608;
  }
  if (bits === 32) return buffer.readInt32LE(offset) / 2147483648;
  return null;
}

function decodeWav(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) return null;
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') return null;

  let offset = 12;
  let fmt = null;
  let data = null;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === 'fmt ') {
      if (size < 16 || start + size > buffer.length) return null;
      fmt = {
        format: buffer.readUInt16LE(start),
        channels: buffer.readUInt16LE(start + 2),
        sampleRate: buffer.readUInt32LE(start + 4),
        bits: buffer.readUInt16LE(start + 14),
      };
    } else if (id === 'data') {
      data = buffer.subarray(start, Math.min(start + size, buffer.length));
    }
    offset = start + size + (size % 2);
  }

  if (!fmt || !data || !fmt.channels || !fmt.sampleRate) return null;
  if (![1, 3].includes(fmt.format) || ![16, 24, 32].includes(fmt.bits)) return null;
  const bytesPerSample = fmt.bits / 8;
  const frameSize = bytesPerSample * fmt.channels;
  if (!frameSize) return null;
  return { ...fmt, data, bytesPerSample, frameSize };
}

/**
 * Turn a WAV response into the same acoustic profile the browser records.
 * Returns null for a format this deployment cannot read, so a reference voice
 * is never rejected just because its container is unfamiliar.
 */
export function acousticProfileFromWav(buffer) {
  const wav = decodeWav(buffer);
  if (!wav) return null;
  const available = Math.floor(wav.data.length / wav.frameSize);
  const sampleCount = Math.min(available, Math.floor(wav.sampleRate * MAX_SECONDS));
  if (sampleCount < FRAME_SIZE) return null;

  const samples = new Float32Array(sampleCount);
  for (let index = 0; index < sampleCount; index += 1) {
    let value = 0;
    for (let channel = 0; channel < wav.channels; channel += 1) {
      value += readSample(wav.data, (index * wav.channels + channel) * wav.bytesPerSample, wav.format, wav.bits) || 0;
    }
    samples[index] = value / wav.channels;
  }

  let frames = 0;
  let voicedFrames = 0;
  let rmsSum = 0;
  let peakRms = 0;
  const pitchSamples = [];
  for (let start = 0; start + FRAME_SIZE <= samples.length; start += HOP) {
    const frame = samples.subarray(start, start + FRAME_SIZE);
    const rms = frameRms(frame);
    frames += 1;
    rmsSum += rms;
    peakRms = Math.max(peakRms, rms);
    const pitch = detectPitch(frame, wav.sampleRate);
    if (pitch) {
      voicedFrames += 1;
      if (pitchSamples.length < 500) pitchSamples.push(pitch);
    }
  }

  if (!frames) return null;
  return {
    durationMs: Math.round((sampleCount / wav.sampleRate) * 1000),
    frames,
    voicedFrames,
    voicedRatio: Number((voicedFrames / frames).toFixed(3)),
    averageRms: Number((rmsSum / frames).toFixed(4)),
    peakRms: Number(peakRms.toFixed(4)),
    pitchSamples,
  };
}
