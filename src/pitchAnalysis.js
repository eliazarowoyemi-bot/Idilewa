/**
 * A small normalised autocorrelation pitch detector.
 *
 * Shared by the tone studio and the pronunciation recorder so both draw and
 * score the same contour. It answers 0 for silence and for anything outside a
 * human speaking range, which keeps room noise out of tone feedback.
 */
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

/** Root mean square of a time-domain frame, used as the audio texture signal. */
export function frameRms(buffer) {
  if (!buffer?.length) return 0;
  let energy = 0;
  for (let index = 0; index < buffer.length; index += 1) energy += buffer[index] * buffer[index];
  return Math.sqrt(energy / buffer.length);
}
