// A compact, offline tempo/onset analysis. The worker owns the decoded mono samples;
// only beat timestamps and a half-second phrase envelope survive analysis.
export const MUSIC_SAMPLE_RATE = 11025;
export const MIN_MUSIC_BPM = 55;
export const MAX_MUSIC_BPM = 200;
const FFT_SIZE = 512;
const HOP = 256;
const TWO_PI = Math.PI * 2;
const clamp01 = value => Math.max(0, Math.min(1, value));

function fft(real, imaginary) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const realValue = real[i], imaginaryValue = imaginary[i];
      real[i] = real[j]; real[j] = realValue;
      imaginary[i] = imaginary[j]; imaginary[j] = imaginaryValue;
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const angle = -TWO_PI / size, stepReal = Math.cos(angle), stepImaginary = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let rotationReal = 1, rotationImaginary = 0;
      for (let offset = 0; offset < size / 2; offset++) {
        const a = start + offset, b = a + size / 2;
        const tr = real[b] * rotationReal - imaginary[b] * rotationImaginary;
        const ti = real[b] * rotationImaginary + imaginary[b] * rotationReal;
        real[b] = real[a] - tr; imaginary[b] = imaginary[a] - ti;
        real[a] += tr; imaginary[a] += ti;
        const nextReal = rotationReal * stepReal - rotationImaginary * stepImaginary;
        rotationImaginary = rotationReal * stepImaginary + rotationImaginary * stepReal;
        rotationReal = nextReal;
      }
    }
  }
}

function interpolate(values, index) {
  const left = Math.floor(index), fraction = index - left;
  if (left < 0 || left >= values.length) return 0;
  return values[left] * (1 - fraction) + (values[left + 1] || 0) * fraction;
}

function phraseEnvelope(samples, sampleRate) {
  const step = .5, window = Math.round(step * sampleRate), values = new Float32Array(Math.ceil(samples.length / window));
  for (let frame = 0; frame < values.length; frame++) {
    const start = frame * window, end = Math.min(samples.length, start + window);
    let sum = 0;
    for (let i = start; i < end; i++) sum += samples[i] * samples[i];
    values[frame] = Math.sqrt(sum / Math.max(1, end - start));
  }
  const ordered = Array.from(values).sort((a, b) => a - b);
  const low = ordered[Math.floor(ordered.length * .1)] * .6, high = ordered[Math.floor((ordered.length - 1) * .95)];
  if (high < .00005) return {step, values, peak: high};
  for (let i = 0; i < values.length; i++) values[i] = clamp01((values[i] - low) / Math.max(.00001, high - low));
  // Two gentle passes remove individual drum hits from the cruise envelope.
  for (let i = 1; i < values.length; i++) values[i] = values[i - 1] * .65 + values[i] * .35;
  for (let i = values.length - 2; i >= 0; i--) values[i] = values[i + 1] * .65 + values[i] * .35;
  return {step, values, peak: high};
}

function onsetEnvelope(samples, sampleRate) {
  const count = Math.ceil(samples.length / HOP), flux = new Float32Array(count);
  const real = new Float64Array(FFT_SIZE), imaginary = new Float64Array(FFT_SIZE), previous = new Float64Array(FFT_SIZE / 2);
  const window = new Float64Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) window[i] = .5 - .5 * Math.cos(TWO_PI * i / (FFT_SIZE - 1));
  for (let frame = 0; frame < count; frame++) {
    const start = frame * HOP - FFT_SIZE / 2;
    for (let i = 0; i < FFT_SIZE; i++) { real[i] = (samples[start + i] || 0) * window[i]; imaginary[i] = 0; }
    fft(real, imaginary);
    let novelty = 0;
    // Positive spectral changes catch kick, snare and changing timbre. A logarithm
    // keeps a loud bass note from overwhelming every other rhythmic instrument.
    for (let bin = 1; bin < FFT_SIZE / 2; bin++) {
      const magnitude = Math.log1p(Math.hypot(real[bin], imaginary[bin]) * 4);
      novelty += Math.max(0, magnitude - previous[bin]) * (bin * sampleRate / FFT_SIZE < 180 ? 1.4 : 1);
      previous[bin] = magnitude;
    }
    flux[frame] = novelty;
  }
  const novelty = new Float32Array(count), radius = Math.round(sampleRate / HOP * .18);
  let sum = 0, squareSum = 0, active = 0;
  for (let i = 0; i < count; i++) {
    let local = 0, n = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(count - 1, i + radius); j++) { local += flux[j]; n++; }
    novelty[i] = Math.max(0, flux[i] - local / n * .85);
    sum += novelty[i]; squareSum += novelty[i] * novelty[i];
    if (novelty[i] > .01) active++;
  }
  return {values: novelty, sum, squareSum, active, step: HOP / sampleRate};
}

function correlation(values, lag) {
  let cross = 0, a = 0, b = 0;
  const end = values.length - Math.ceil(lag);
  for (let i = 0; i < end; i++) {
    const x = values[i], y = interpolate(values, i + lag);
    cross += x * y; a += x * x; b += y * y;
  }
  return a && b ? cross / Math.sqrt(a * b) : 0;
}

export function analyzeMusic(samples, sampleRate = MUSIC_SAMPLE_RATE) {
  const duration = samples.length / sampleRate;
  const empty = {status: 'unavailable', bpm: null, confidence: 0, duration, phase: 0, beatTimes: new Float32Array(0), energyStep: .5, energy: new Float32Array(0)};
  if (!Number.isFinite(duration) || duration < 6 || !Number.isFinite(sampleRate) || sampleRate < 1000) return empty;
  const phrase = phraseEnvelope(samples, sampleRate);
  if (phrase.peak < .00005) return empty;
  const onset = onsetEnvelope(samples, sampleRate), values = onset.values;
  if (onset.squareSum < .001 || onset.active < 8) return empty;
  // Broaden the tempo curve a little: sub-hop placement of sharp kick attacks
  // must not favor an integer-frame half tempo over the real pulse interval.
  const tempoValues = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) tempoValues[i] = ((values[i - 2] || 0) + (values[i - 1] || 0) * 2 + values[i] * 3 + (values[i + 1] || 0) * 2 + (values[i + 2] || 0)) / 9;
  const candidates = [];
  let best = null;
  for (let bpm = MIN_MUSIC_BPM; bpm <= MAX_MUSIC_BPM; bpm += .5) {
    const lag = 60 / bpm / onset.step;
    const strength = correlation(tempoValues, lag), second = correlation(tempoValues, lag * 2);
    // A small broad preference resolves ambiguous half/double tempos without
    // claiming certainty about which metrical level a listener would tap.
    const prior = .10 * Math.exp(-Math.pow(Math.log2(bpm / 110), 2) / .7);
    const score = strength * .8 + second * .2 + prior;
    const candidate = {bpm, score, strength};
    candidates.push(candidate);
    if (!best || score > best.score) best = candidate;
  }
  if (best.strength < .13) return empty;
  // Refine the selected peak; a fractional BPM avoids phase drift over a song.
  for (let bpm = Math.max(MIN_MUSIC_BPM, best.bpm - .5), end = Math.min(MAX_MUSIC_BPM, best.bpm + .5); bpm <= end; bpm += .025) {
    const lag = 60 / bpm / onset.step, strength = correlation(tempoValues, lag);
    const score = strength * .8 + correlation(tempoValues, lag * 2) * .2 + .10 * Math.exp(-Math.pow(Math.log2(bpm / 110), 2) / .7);
    if (score > best.score) best = {bpm, strength, score};
  }
  const bpm = Math.round(best.bpm * 100) / 100, period = 60 / bpm;
  let harmonic = 0;
  for (const candidate of candidates) {
    const ratio = candidate.bpm / bpm;
    if (Math.abs(ratio - .5) < .025 || Math.abs(ratio - 2) < .06) harmonic = Math.max(harmonic, candidate.strength);
  }
  const ambiguity = harmonic > best.strength * .82 ? .72 : 1;
  const confidence = clamp01((best.strength - .1) / .65) * ambiguity * Math.min(1, duration / 20);
  if (confidence < .12) return empty;
  // A folded onset histogram also works at an ambiguous half tempo: two equal
  // beat phases would cancel a circular average and put flashes between kicks.
  const phaseBins = new Float64Array(128);
  for (let i = 0; i < values.length; i++) {
    const position = (i * onset.step % period) / period * phaseBins.length;
    const bin = Math.floor(position), fraction = position - bin;
    phaseBins[bin] += values[i] * (1 - fraction);
    phaseBins[(bin + 1) % phaseBins.length] += values[i] * fraction;
  }
  let phaseBin = 0, phaseStrength = -1;
  for (let i = 0; i < phaseBins.length; i++) {
    const strength = phaseBins[(i + 127) % 128] + phaseBins[i] * 2 + phaseBins[(i + 1) % 128];
    if (strength > phaseStrength) { phaseStrength = strength; phaseBin = i; }
  }
  const phase = phaseBin / phaseBins.length * period;
  const times = [];
  for (let predicted = phase; predicted < duration; predicted += period) {
    const center = predicted / onset.step, radius = period * .16 / onset.step;
    let peak = 0, peakIndex = center;
    for (let i = Math.max(0, Math.ceil(center - radius)); i <= Math.min(values.length - 1, Math.floor(center + radius)); i++) {
      if (values[i] > peak) { peak = values[i]; peakIndex = i; }
    }
    // Follow real onsets around the grid, including slight tempo variation.
    times.push(peak > .01 ? peakIndex * onset.step : predicted);
  }
  return {status: 'ready', bpm, confidence, duration, phase, beatTimes: Float32Array.from(times), energyStep: phrase.step, energy: phrase.values};
}

// Mutate a caller-owned frame so render updates do not allocate or retain PCM.
export function sampleMusicAnalysis(analysis, time, frame) {
  const beats = analysis.beatTimes;
  let left = 0, right = beats.length;
  while (left < right) { const middle = (left + right) >>> 1; if (beats[middle] <= time) left = middle + 1; else right = middle; }
  const elapsed = left ? time - beats[left - 1] : Infinity;
  frame.beat = elapsed < .5 ? Math.exp(-elapsed / .13) : 0;
  // Beats passed so far and the time since the latest: lets visuals fire exactly once per beat.
  frame.beatIndex = left; frame.beatElapsed = elapsed;
  // Half-second windows describe their centers; interpolate for smooth cruise.
  const index = Math.max(0, Math.min(analysis.energy.length - 1, time / analysis.energyStep - .5));
  frame.energy = clamp01(interpolate(analysis.energy, index));
  return frame;
}
