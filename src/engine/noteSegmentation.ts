// src/engine/noteSegmentation.ts
// Diretiva 011 (Fase C, conversão): segmentação de notas por ATAQUE (onset), não por grade de tempo.
//
// Antes, o conversor media a altura a cada meio tempo do BPM estimado e criava uma nota nova a cada medida:
// uma nota sustentada virava várias (um arpejo de 4 notas saía com 8), e o início de cada nota ficava preso à
// grade, não ao ataque real. Aqui:
//   1. o envelope RMS (janelas de 512 amostras) acha os ataques: subida de energia ≥ ~3 dB em relação ao vale
//      recente, ou saída do silêncio, com no mínimo 70 ms entre ataques;
//   2. cada segmento vai do ataque até o próximo ataque ou até a energia cair abaixo de 8% do pico do segmento;
//   3. a altura é medida 40 ms depois do ataque (pulando o transiente) e de 120 em 120 ms dentro do segmento;
//      medidas iguais seguidas viram uma nota só, e uma mudança de altura sem novo ataque (legato) abre nota nova.
// Limites conhecidos (declarados na interface): uma nota por vez por ataque (estratégia monofônica); a polifônica
// usa o crivo harmônico existente e devolve a voz de maior confiança por medida.

import { extractFrameNotes, type PitchAnalysisStrategy } from './audioAnalysis';

export interface SegmentedNote {
  timestamp: number; // s
  duration: number; // s
  midi: number;
  frequency: number;
  cents: number;
  clarity: number;
}

export interface SegmentationOptions {
  strategy?: PitchAnalysisStrategy;
  minMidi?: number;
  maxMidi?: number;
  minClarity?: number;
  /** Hz; o padrão (70) corta graves do baixo — o conversor usa ~38 Hz para baixo (E1 = 41 Hz) */
  minFrequency?: number;
}

const HOP = 512;
const WINDOW = 2048;
const MIN_INTER_ONSET_S = 0.07;
const PITCH_OFFSET_S = 0.04;
const PITCH_STEP_S = 0.12;
const MIN_NOTE_S = 0.06;

function envelope(samples: Float32Array): Float32Array {
  const n = Math.floor(samples.length / HOP);
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const o = i * HOP;
    for (let j = 0; j < HOP; j++) { const v = samples[o + j] || 0; s += v * v; }
    env[i] = Math.sqrt(s / HOP);
  }
  return env;
}

/** Índices de quadro (HOP) onde começam notas. */
export function detectOnsets(samples: Float32Array, sampleRate: number): number[] {
  const env = envelope(samples);
  const fps = sampleRate / HOP;
  const peak = env.reduce((m, v) => Math.max(m, v), 0);
  const silence = Math.max(0.004, peak * 0.02);
  const minGap = Math.max(1, Math.round(MIN_INTER_ONSET_S * fps));
  const onsets: number[] = [];
  let last = -minGap;
  const at = (i: number) => (i < 0 ? 0 : env[i]); // antes do início do áudio conta como silêncio
  for (let i = 0; i < env.length - 1; i++) {
    if (env[i] < silence) continue;
    // vale recente: mínimo dos 4 quadros anteriores
    let valley = at(i - 1);
    for (let k = 2; k <= 4; k++) valley = Math.min(valley, at(i - k));
    const fromSilence = at(i - 1) < silence;
    const rise = env[i] / Math.max(valley, 1e-6);
    const isLocalPeakOfRise = env[i] >= at(i - 1) && (env[i + 1] <= env[i] * 1.15 || rise > 3);
    if ((fromSilence || rise >= 1.41) && isLocalPeakOfRise && i - last >= minGap) {
      // recua até o início da subida (o ataque começa antes do pico do quadro)
      let start = i;
      while (start - 1 > last && start - 1 >= 0 && env[start - 1] < env[start] && env[start - 1] >= silence * 0.5) start--;
      onsets.push(start);
      last = i;
    }
  }
  return onsets;
}

function pitchAt(samples: Float32Array, sampleRate: number, t: number, opts: Required<SegmentationOptions>) {
  const i = Math.floor(t * sampleRate);
  if (i < 0 || i + WINDOW > samples.length) return null;
  const r = extractFrameNotes(samples.subarray(i, i + WINDOW), sampleRate, { strategy: opts.strategy, minFrequency: opts.minFrequency });
  const best = r.notes.filter((n) => n.confidence >= opts.minClarity && n.midi >= opts.minMidi && n.midi <= opts.maxMidi)
    .sort((a, b) => b.confidence - a.confidence)[0];
  return best ? { midi: best.midi, frequency: best.frequency, cents: best.cents, clarity: best.confidence } : null;
}

export function segmentNotes(samples: Float32Array, sampleRate: number, options: SegmentationOptions = {}): SegmentedNote[] {
  const opts: Required<SegmentationOptions> = {
    strategy: options.strategy ?? 'monophonic',
    minMidi: options.minMidi ?? 28,
    maxMidi: options.maxMidi ?? 88,
    minClarity: options.minClarity ?? 0.35,
    minFrequency: options.minFrequency ?? 70,
  };
  const env = envelope(samples);
  const fps = sampleRate / HOP;
  const onsets = detectOnsets(samples, sampleRate);
  const notes: SegmentedNote[] = [];

  for (let k = 0; k < onsets.length; k++) {
    const startF = onsets[k];
    const nextF = k + 1 < onsets.length ? onsets[k + 1] : env.length;
    // fim do segmento: próximo ataque ou queda para 8% do pico do segmento
    let segPeak = 0;
    for (let f = startF; f < nextF; f++) segPeak = Math.max(segPeak, env[f]);
    let endF = nextF;
    for (let f = startF + 1; f < nextF; f++) {
      if (env[f] < segPeak * 0.08) { endF = f; break; }
    }
    const segStart = startF / fps;
    const segEnd = endF / fps;

    let current: SegmentedNote | null = null;
    // uma mudança de altura dentro do mesmo ataque só abre nota nova se se repetir na medida seguinte
    // (uma medida isolada costuma ser harmônico/oitava no decaimento, não uma nota tocada)
    let pending: { t: number; p: NonNullable<ReturnType<typeof pitchAt>> } | null = null;
    for (let t = segStart + PITCH_OFFSET_S; t < segEnd; t += PITCH_STEP_S) {
      const p = pitchAt(samples, sampleRate, t, opts);
      if (!p) continue;
      if (!current) { current = { timestamp: segStart, duration: 0, ...p }; continue; }
      if (current.midi === p.midi) { current.clarity = Math.max(current.clarity, p.clarity); pending = null; continue; }
      if (!pending || pending.p.midi !== p.midi) { pending = { t, p }; continue; }
      const startNew = pending.t - PITCH_OFFSET_S;
      current.duration = Math.max(0, startNew - current.timestamp);
      if (current.duration >= MIN_NOTE_S) notes.push(current);
      current = { timestamp: startNew, duration: 0, ...pending.p };
      pending = null;
    }
    if (current) {
      current.duration = Math.max(MIN_NOTE_S, segEnd - current.timestamp);
      notes.push(current);
    }
  }
  return notes.map((n) => ({ ...n, timestamp: Number(n.timestamp.toFixed(3)), duration: Number(n.duration.toFixed(3)) }));
}
