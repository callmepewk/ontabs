// src/engine/instrumentPipelines.ts
// Pipelines especializados por instrumento para análise acústica real de áudio PCM.

import { extractHarmonicSieveVoices } from './harmonicSieve';
import { estimatePitchAutocorrelation, computeEnvelopeAndFlux } from './audioAnalysis';

export type InstrumentPipelineKind = 'guitar' | 'bass' | 'piano' | 'drums' | 'vocals';

export interface InstrumentNoteAnalysis {
  timestampMs: number;
  frequencyHz: number;
  midi: number;
  confidence: number;
  ambiguity: number;
  details?: Record<string, unknown>;
}

export interface InstrumentPipelineReport {
  instrument: InstrumentPipelineKind;
  sampleRate: number;
  durationSeconds: number;
  events: InstrumentNoteAnalysis[];
  meanConfidence: number;
  summary: string;
}

function lowPassFilter(pcm: Float32Array, sampleRate: number, cutoffHz: number): Float32Array {
  const alpha = Math.exp((-2 * Math.PI * cutoffHz) / sampleRate);
  const out = new Float32Array(pcm.length);
  let prev = 0;
  for (let i = 0; i < pcm.length; i++) {
    prev = alpha * prev + (1 - alpha) * pcm[i];
    out[i] = prev;
  }
  return out;
}

function highPassFilter(pcm: Float32Array, sampleRate: number, cutoffHz: number): Float32Array {
  const lp = lowPassFilter(pcm, sampleRate, cutoffHz);
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) {
    out[i] = pcm[i] - lp[i];
  }
  return out;
}

export function analyzeGuitarPipeline(pcm: Float32Array, sampleRate: number): InstrumentPipelineReport {
  const winSize = 4096;
  const hop = 2048;
  const events: InstrumentNoteAnalysis[] = [];
  for (let start = 0; start + winSize <= pcm.length; start += hop) {
    const slice = pcm.subarray(start, start + winSize);
    const voices = extractHarmonicSieveVoices(slice, {
      sampleRate,
      windowSize: winSize,
      maxVoices: 4,
      minFreq: 75,
      maxFreq: 1350,
    });
    for (const v of voices) {
      events.push({
        timestampMs: Math.round((start / sampleRate) * 1000),
        frequencyHz: Number(v.frequency.toFixed(2)),
        midi: v.midi,
        confidence: Number(v.saliency.toFixed(3)),
        ambiguity: Number((1 - v.saliency).toFixed(3)),
        details: { harmonicsFound: v.harmonicsFound },
      });
    }
  }
  const meanConfidence = events.length
    ? Number((events.reduce((a, b) => a + b.confidence, 0) / events.length).toFixed(3))
    : 0;
  return {
    instrument: 'guitar',
    sampleRate,
    durationSeconds: Number((pcm.length / sampleRate).toFixed(3)),
    events,
    meanConfidence,
    summary: `Guitar harmonic-sieve pipeline detected ${events.length} pitch events.`,
  };
}

export function analyzeBassPipeline(pcm: Float32Array, sampleRate: number): InstrumentPipelineReport {
  const lp = lowPassFilter(pcm, sampleRate, 280);
  const winSize = 4096;
  const hop = 2048;
  const events: InstrumentNoteAnalysis[] = [];
  for (let start = 0; start + winSize <= lp.length; start += hop) {
    const slice = lp.subarray(start, start + winSize);
    const res = estimatePitchAutocorrelation(slice, sampleRate, 0, slice.length, 38, 280, 0.28);
    if (res) {
      events.push({
        timestampMs: Math.round((start / sampleRate) * 1000),
        frequencyHz: Number(res.frequency.toFixed(2)),
        midi: res.midi,
        confidence: Number(res.clarity.toFixed(3)),
        ambiguity: Number((1 - res.clarity).toFixed(3)),
      });
    }
  }
  const meanConfidence = events.length
    ? Number((events.reduce((a, b) => a + b.confidence, 0) / events.length).toFixed(3))
    : 0;
  return {
    instrument: 'bass',
    sampleRate,
    durationSeconds: Number((pcm.length / sampleRate).toFixed(3)),
    events,
    meanConfidence,
    summary: `Bass low-band (<280 Hz) pipeline detected ${events.length} fundamental events.`,
  };
}

export function analyzePianoPipeline(pcm: Float32Array, sampleRate: number): InstrumentPipelineReport {
  const winSize = 4096;
  const hop = 2048;
  const events: InstrumentNoteAnalysis[] = [];
  for (let start = 0; start + winSize <= pcm.length; start += hop) {
    const slice = pcm.subarray(start, start + winSize);
    const voices = extractHarmonicSieveVoices(slice, {
      sampleRate,
      windowSize: winSize,
      maxVoices: 6,
      minFreq: 27.5,
      maxFreq: 4186,
    });
    for (const v of voices) {
      events.push({
        timestampMs: Math.round((start / sampleRate) * 1000),
        frequencyHz: Number(v.frequency.toFixed(2)),
        midi: v.midi,
        confidence: Number(v.saliency.toFixed(3)),
        ambiguity: Number((1 - v.saliency).toFixed(3)),
      });
    }
  }
  const meanConfidence = events.length
    ? Number((events.reduce((a, b) => a + b.confidence, 0) / events.length).toFixed(3))
    : 0;
  return {
    instrument: 'piano',
    sampleRate,
    durationSeconds: Number((pcm.length / sampleRate).toFixed(3)),
    events,
    meanConfidence,
    summary: `Piano polyphonic sieve pipeline detected ${events.length} note events.`,
  };
}

export function analyzeDrumsPipeline(pcm: Float32Array, sampleRate: number): InstrumentPipelineReport {
  const frameSize = 512;
  const { flux } = computeEnvelopeAndFlux(pcm, sampleRate, frameSize);
  const lowBand = lowPassFilter(pcm, sampleRate, 130);
  const highBand = highPassFilter(pcm, sampleRate, 5000);
  const events: InstrumentNoteAnalysis[] = [];

  let meanFlux = 0;
  for (let i = 0; i < flux.length; i++) meanFlux += flux[i];
  meanFlux /= Math.max(1, flux.length);
  const thresh = meanFlux * 1.8 + 1e-4;

  for (let i = 1; i < flux.length - 1; i++) {
    if (flux[i] > thresh && flux[i] >= flux[i - 1] && flux[i] > flux[i + 1]) {
      const sampleIdx = i * frameSize;
      const endIdx = Math.min(pcm.length, sampleIdx + frameSize);
      let lowE = 0;
      let highE = 0;
      for (let s = sampleIdx; s < endIdx; s++) {
        lowE += lowBand[s] * lowBand[s];
        highE += highBand[s] * highBand[s];
      }
      const kitPiece = lowE > highE * 2.0 ? 'kick' : highE > lowE * 1.5 ? 'hihat_cymbal' : 'snare';
      const midi = kitPiece === 'kick' ? 36 : kitPiece === 'snare' ? 38 : 42;
      const conf = Math.min(0.98, flux[i] / (thresh * 2));
      events.push({
        timestampMs: Math.round((sampleIdx / sampleRate) * 1000),
        frequencyHz: kitPiece === 'kick' ? 60 : kitPiece === 'snare' ? 200 : 7000,
        midi,
        confidence: Number(conf.toFixed(3)),
        ambiguity: Number((1 - conf).toFixed(3)),
        details: { drumPiece: kitPiece },
      });
    }
  }
  const meanConfidence = events.length
    ? Number((events.reduce((a, b) => a + b.confidence, 0) / events.length).toFixed(3))
    : 0;
  return {
    instrument: 'drums',
    sampleRate,
    durationSeconds: Number((pcm.length / sampleRate).toFixed(3)),
    events,
    meanConfidence,
    summary: `Drums sub-band flux pipeline detected ${events.length} percussive hits.`,
  };
}

export function analyzeVocalsPipeline(pcm: Float32Array, sampleRate: number): InstrumentPipelineReport {
  const hp = highPassFilter(pcm, sampleRate, 80);
  const band = lowPassFilter(hp, sampleRate, 1200);
  const winSize = 2048;
  const hop = 1024;
  const events: InstrumentNoteAnalysis[] = [];
  for (let start = 0; start + winSize <= band.length; start += hop) {
    const slice = band.subarray(start, start + winSize);
    const res = estimatePitchAutocorrelation(slice, sampleRate, 0, slice.length, 85, 1100, 0.35);
    if (res) {
      events.push({
        timestampMs: Math.round((start / sampleRate) * 1000),
        frequencyHz: Number(res.frequency.toFixed(2)),
        midi: res.midi,
        confidence: Number(res.clarity.toFixed(3)),
        ambiguity: Number((1 - res.clarity).toFixed(3)),
      });
    }
  }
  const meanConfidence = events.length
    ? Number((events.reduce((a, b) => a + b.confidence, 0) / events.length).toFixed(3))
    : 0;
  return {
    instrument: 'vocals',
    sampleRate,
    durationSeconds: Number((pcm.length / sampleRate).toFixed(3)),
    events,
    meanConfidence,
    summary: `Vocals VAD+F0 pipeline detected ${events.length} voiced pitch frames.`,
  };
}
