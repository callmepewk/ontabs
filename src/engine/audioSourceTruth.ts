// src/engine/audioSourceTruth.ts
// OnTabs TRINITY-2027: Three-Representation Audio Governance & Acoustic Fidelity Metrics
// Enforces strict separation between:
//   1. AUDIO_SOURCE (actual recorded/captured PCM waveform)
//   2. MUSICAL_REPRESENTATION (estimated notes, chords, BPM, onsets with confidence)
//   3. SYNTHETIC_REPRESENTATION (explicitly labeled MIDI/SoundFont virtual playback)

export type AudioRepresentationKind =
  | 'AUDIO_SOURCE'
  | 'MUSICAL_REPRESENTATION'
  | 'SYNTHETIC_REPRESENTATION';

export type SeparationClaimLabel =
  | 'ORIGINAL_RECORDING'
  | 'NEURAL_SEPARATED_STEM'
  | 'DETERMINISTIC_FILTERED_LAYER'
  | 'ISOLATED_ACOUSTIC_STEM'
  | 'VIRTUAL_SYNTH_PLAYBACK';

export class AcousticIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AcousticIntegrityError';
  }
}

export interface AudioSourceMetadata {
  kind: 'AUDIO_SOURCE';
  sourceId: string;
  sampleRate: number;
  channels: number;
  sampleCount: number;
  durationSeconds: number;
  rms: number;
  peak: number;
  waveformDigest: string;
  preservedOriginal: true;
}

export interface WaveformFidelityMetrics {
  siSdrDb: number;
  sdrDb: number;
  correlation: number;
  temporalAlignmentDriftMs: number;
  hasClipping: boolean;
  processingLatencyMs: number;
}

export function computeWaveformDigest(samples: Float32Array): string {
  // Fast deterministic 64-bit FNV-1a-style hex digest over Float32 PCM samples
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const step = Math.max(1, Math.floor(samples.length / 4096));
  for (let i = 0; i < samples.length; i += step) {
    const q = Math.round(samples[i] * 32767);
    h1 ^= q & 0xffff;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (q >>> 8) & 0xffff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function registerOriginalAudioSource(
  sourceId: string,
  samples: Float32Array,
  sampleRate: number,
  channels = 1
): AudioSourceMetadata {
  if (samples.length === 0 || sampleRate <= 0) {
    throw new AcousticIntegrityError('Cannot register empty audio source or invalid sample rate.');
  }
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    const av = Math.abs(v);
    if (av > peak) peak = av;
    sumSq += v * v;
  }
  return {
    kind: 'AUDIO_SOURCE',
    sourceId,
    sampleRate,
    channels,
    sampleCount: samples.length,
    durationSeconds: Number((samples.length / sampleRate).toFixed(4)),
    rms: Number(Math.sqrt(sumSq / samples.length).toFixed(6)),
    peak: Number(peak.toFixed(6)),
    waveformDigest: computeWaveformDigest(samples),
    preservedOriginal: true,
  };
}

/**
 * Prevents presenting MIDI/virtual synthesizer playback as an isolated real acoustic stem.
 */
export function assertHonestRepresentationClaim(
  kind: AudioRepresentationKind,
  claimLabel: SeparationClaimLabel
): void {
  if (
    kind === 'SYNTHETIC_REPRESENTATION' &&
    (claimLabel === 'ISOLATED_ACOUSTIC_STEM' ||
      claimLabel === 'NEURAL_SEPARATED_STEM' ||
      claimLabel === 'ORIGINAL_RECORDING')
  ) {
    throw new AcousticIntegrityError(
      `Misleading audio claim blocked: ${kind} cannot be labeled as ${claimLabel}.`
    );
  }
}

/**
 * Computes real Scale-Invariant SDR (SI-SDR), SDR, Pearson correlation, and peak clipping
 * between a reference ground-truth waveform and an estimated/separated waveform.
 */
export function computeWaveformFidelityMetrics(
  reference: Float32Array,
  estimate: Float32Array,
  sampleRate: number,
  processingLatencyMs = 0
): WaveformFidelityMetrics {
  const n = Math.min(reference.length, estimate.length);
  if (n === 0) {
    throw new AcousticIntegrityError('Empty waveform passed to fidelity metrics.');
  }

  let refDotEst = 0;
  let refEnergy = 0;
  let estEnergy = 0;
  let errEnergy = 0;
  let peak = 0;

  for (let i = 0; i < n; i++) {
    const r = reference[i];
    const e = estimate[i];
    if (Math.abs(e) > peak) peak = Math.abs(e);
    refDotEst += r * e;
    refEnergy += r * r;
    estEnergy += e * e;
    const diff = r - e;
    errEnergy += diff * diff;
  }

  const eps = 1e-12;
  const alpha = refDotEst / (refEnergy + eps);
  let targetEnergy = 0;
  let noiseEnergy = 0;
  for (let i = 0; i < n; i++) {
    const sTarget = alpha * reference[i];
    const eNoise = estimate[i] - sTarget;
    targetEnergy += sTarget * sTarget;
    noiseEnergy += eNoise * eNoise;
  }

  const siSdrDb = 10 * Math.log10((targetEnergy + eps) / (noiseEnergy + eps));
  const sdrDb = 10 * Math.log10((refEnergy + eps) / (errEnergy + eps));
  const correlation = refDotEst / (Math.sqrt(refEnergy * estEnergy) + eps);
  const driftSamples = Math.abs(reference.length - estimate.length);

  return {
    siSdrDb: Number(siSdrDb.toFixed(2)),
    sdrDb: Number(sdrDb.toFixed(2)),
    correlation: Number(correlation.toFixed(4)),
    temporalAlignmentDriftMs: Number(((driftSamples / sampleRate) * 1000).toFixed(2)),
    hasClipping: peak > 1.0,
    processingLatencyMs: Number(processingLatencyMs.toFixed(2)),
  };
}
