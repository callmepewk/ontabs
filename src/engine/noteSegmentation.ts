// src/engine/noteSegmentation.ts
// Diretiva 011 (Fase C, conversão): transcrição por ATAQUE (onset), não por grade de tempo.
//
// Antes, o conversor media a altura a cada meio tempo do BPM estimado e criava uma nota nova a cada medida:
// uma nota sustentada virava várias (um arpejo de 4 notas saía com 8). Aqui:
//   1. envelope RMS com janela que cobre ≥ 2,2 períodos da nota mais grave aceita (baixo E1 = 41 Hz → ~54 ms) e
//      passo de ~11,6 ms. Red Team D011 F-01: com janela de 512 amostras a 44,1 kHz (11,6 ms, menos de um
//      período de E1) o RMS oscilava com a própria forma de onda e cada nota grave virava 15–26 "ataques";
//   2. ataque = subida ≥ ~3 dB sobre o vale recente (ou saída do silêncio), ≥ 70 ms entre ataques. Um "ataque"
//      que repete a MESMA altura da nota anterior só vale se a subida for ≥ 6 dB (senão é batimento/oscilação do
//      decaimento, não uma nova palhetada);
//   3. a altura é medida 40 ms depois do ataque e a cada 120 ms; mudança de altura sem ataque (legato) só abre
//      nota nova se se repetir;
//   4. POLIFONIA (Red Team F-02): em cada ataque o espectro por semitom é examinado; se houver energia forte em
//      notas que não são harmônicos da fundamental medida, o trecho tem várias notas soando juntas (acorde batido).
//      Esse trecho NÃO vira notas (o detector de uma voz inventaria notas inexistentes); vira um ACORDE lido do
//      espectro, quando a leitura é clara, e é contado em `polyphonicSegments` para a interface avisar.
// Limite declarado: a tablatura recebe notas só de trechos de uma nota por vez; acordes batidos viram cifras.

import { extractFrameNotes, goertzelFrequencyEnergy, type PitchAnalysisStrategy } from './audioAnalysis';
import { bestChordForPitchClasses } from './chordsFromNotes';

export interface SegmentedNote {
  timestamp: number; // s
  duration: number; // s
  midi: number;
  frequency: number;
  cents: number;
  clarity: number;
}

export interface SegmentedChord {
  name: string;
  timestamp: number;
  duration: number;
  confidence: number;
  source: 'IDENTIFIED_FROM_AUDIO';
}

export interface TranscriptionResult {
  notes: SegmentedNote[];
  chords: SegmentedChord[];
  /** trechos com várias notas soando juntas (não transcritos como notas) */
  polyphonicSegments: number;
  onsets: number;
}

export interface SegmentationOptions {
  strategy?: PitchAnalysisStrategy;
  minMidi?: number;
  maxMidi?: number;
  minClarity?: number;
  /** Hz; o padrão (70) corta graves do baixo — o conversor usa ~38 Hz para baixo (E1 = 41 Hz) */
  minFrequency?: number;
  /** liga a detecção de polifonia (padrão: ligada) */
  detectPolyphony?: boolean;
}

const MIN_INTER_ONSET_S = 0.07;
const PITCH_OFFSET_S = 0.04;
const PITCH_STEP_S = 0.12;
const MIN_NOTE_S = 0.06;
const SAME_PITCH_REATTACK_RISE = 2.0; // ≥ 6 dB

interface Frames { env: Float32Array; hop: number; fps: number }

function envelope(samples: Float32Array, sampleRate: number, minFrequency: number): Frames {
  const hop = Math.max(64, Math.round(0.0116 * sampleRate));
  const win = Math.max(hop, Math.round(Math.max(0.023, 2.2 / Math.max(20, minFrequency)) * sampleRate));
  const n = Math.floor(samples.length / hop);
  const env = new Float32Array(n);
  // janela "olhando para trás": o envelope só sobe quando o ataque entra na janela → início ≈ quadro do ataque
  const sq = new Float64Array(samples.length + 1);
  for (let i = 0; i < samples.length; i++) sq[i + 1] = sq[i] + samples[i] * samples[i];
  for (let i = 0; i < n; i++) {
    const end = Math.min(samples.length, (i + 1) * hop);
    const start = Math.max(0, end - win);
    env[i] = Math.sqrt((sq[end] - sq[start]) / Math.max(1, end - start));
  }
  return { env, hop, fps: sampleRate / hop };
}

interface Onset { frame: number; rise: number; fromSilence: boolean }

function findOnsets(fr: Frames): Onset[] {
  const { env, fps } = fr;
  const peak = env.reduce((m, v) => Math.max(m, v), 0);
  const silence = Math.max(0.004, peak * 0.02);
  const minGap = Math.max(1, Math.round(MIN_INTER_ONSET_S * fps));
  const onsets: Onset[] = [];
  let last = -minGap;
  const at = (i: number) => (i < 0 ? 0 : env[i]); // antes do início do áudio conta como silêncio
  for (let i = 0; i < env.length - 1; i++) {
    if (env[i] < silence) continue;
    let valley = at(i - 1);
    for (let k = 2; k <= 4; k++) valley = Math.min(valley, at(i - k));
    const fromSilence = at(i - 1) < silence;
    const rise = env[i] / Math.max(valley, 1e-6);
    const isLocalPeakOfRise = env[i] >= at(i - 1) && (env[i + 1] <= env[i] * 1.15 || rise > 3);
    if ((fromSilence || rise >= 1.41) && isLocalPeakOfRise && i - last >= minGap) {
      let start = i;
      while (start - 1 > last && start - 1 >= 0 && env[start - 1] < env[start] && env[start - 1] >= silence * 0.5) start--;
      onsets.push({ frame: start, rise, fromSilence });
      last = i;
    }
  }
  return onsets;
}

/** Índices de quadro onde começam notas (API usada por testes/diagnóstico). */
export function detectOnsets(samples: Float32Array, sampleRate: number, minFrequency = 70): number[] {
  return findOnsets(envelope(samples, sampleRate, minFrequency)).map((o) => o.frame);
}

function pitchAt(samples: Float32Array, sampleRate: number, t: number, opts: Required<SegmentationOptions>) {
  // ≥ 4 períodos da nota mais grave aceita (antes: 2048 amostras fixas — ~2 períodos de E1 a 44,1 kHz)
  const win = Math.max(2048, Math.round((4 / Math.max(20, opts.minFrequency)) * sampleRate));
  const i = Math.floor(t * sampleRate);
  if (i < 0 || i + win > samples.length) return null;
  const r = extractFrameNotes(samples.subarray(i, i + win), sampleRate, { strategy: opts.strategy, minFrequency: opts.minFrequency });
  const best = r.notes.filter((n) => n.confidence >= opts.minClarity && n.midi >= opts.minMidi && n.midi <= opts.maxMidi)
    .sort((a, b) => b.confidence - a.confidence)[0];
  return best ? { midi: best.midi, frequency: best.frequency, cents: best.cents, clarity: best.confidence } : null;
}

/** Energia por semitom (Goertzel com janela de Hann) num trecho. */
function semitoneSpectrum(samples: Float32Array, sampleRate: number, start: number, length: number, lo: number, hi: number): number[] {
  const w = new Float32Array(length);
  for (let i = 0; i < length; i++) w[i] = (samples[start + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (length - 1)));
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) out.push(goertzelFrequencyEnergy(w, 0, length, 440 * 2 ** ((m - 69) / 12), sampleRate));
  return out;
}

/**
 * Há várias notas soando juntas? Notas fortes que não são harmônicos (×1…×10) da fundamental medida, nem vizinhas
 * de um harmônico (vazamento da janela), indicam polifonia. Devolve também a leitura de acorde do trecho.
 */
function analysePolyphony(samples: Float32Array, sampleRate: number, segStart: number, segEnd: number, f0midi: number, opts: Required<SegmentationOptions>) {
  const len = Math.min(Math.round(0.186 * sampleRate), Math.floor((segEnd - segStart - 0.03) * sampleRate)); // até ~8192 a 44,1 kHz
  const start = Math.floor((segStart + 0.03) * sampleRate);
  type Res = { polyphonic: boolean; chord: null | { name: string; confidence: number }; newFundamental?: number | null };
  if (len < Math.round(0.06 * sampleRate) || start + len > samples.length) return { polyphonic: false, chord: null } as Res;
  const lo = Math.max(24, opts.minMidi - 1);
  const hi = 96;
  const spec = semitoneSpectrum(samples, sampleRate, start, len, lo, hi);
  const max = Math.max(...spec);
  if (max <= 0) return { polyphonic: false, chord: null } as Res;
  const strong = spec.map((e, k) => ({ m: lo + k, e })).filter((x) => x.e >= 0.2 * max);
  // só máximos locais contam (o vazamento da janela deixa "ombros" nos semitons vizinhos)
  const peaks = strong.filter((x) => (spec[x.m - lo - 1] ?? 0) <= x.e && (spec[x.m - lo + 1] ?? 0) <= x.e);
  const harmonics = new Set<number>();
  for (let k = 1; k <= 10; k++) {
    const h = f0midi + Math.round(12 * Math.log2(k));
    harmonics.add(h - 1); harmonics.add(h); harmonics.add(h + 1);
  }
  // cordas que já soavam antes do ataque (arpejo com cordas soltas soando) não contam: só notas NOVAS neste ataque
  const preLen = Math.min(len, Math.round(0.1 * sampleRate));
  const preStart = Math.floor((segStart - 0.01) * sampleRate) - preLen;
  const pre = preStart >= 0 ? semitoneSpectrum(samples, sampleRate, preStart, preLen, lo, hi) : null;
  // Goertzel normalizado pelo comprimento ≈ amplitude: dá para comparar antes × depois em valor absoluto.
  // Nota "nova" = ganhou energia neste ataque (corda tocada agora ou tocada de novo), não só continuou soando.
  const isNew = (m: number, e: number) => !pre || e > 1.6 * pre[m - lo];
  const foreign = peaks.filter((x) => !harmonics.has(x.m) && x.m <= f0midi + 31 && isNew(x.m, x.e));
  const polyphonic = foreign.length >= 2;
  // com outras cordas ainda soando, o detector de uma voz pode achar um "período comum" (subharmônico) que não é
  // nenhuma nota tocada. A nota nova deste ataque é o pico NOVO mais grave cujos harmônicos explicam os demais.
  let newFundamental: number | null = null;
  if (!polyphonic && pre && Math.max(...pre) > 0.15 * max) {
    const newPeaks = peaks.filter((x) => isNew(x.m, x.e) && x.e >= 0.3 * max).sort((a, b) => a.m - b.m);
    if (newPeaks.length) newFundamental = newPeaks[0].m;
  }
  if (!polyphonic) return { polyphonic, chord: null, newFundamental };
  // leitura de acorde: classes de altura dos picos fortes na região das fundamentais (até E5)
  const weights = new Array(12).fill(0);
  let bass: number | null = null;
  for (const x of peaks) {
    if (x.m > 76) continue;
    weights[x.m % 12] += x.e;
    if (bass === null || x.m < bass) bass = x.m;
  }
  const chord = bestChordForPitchClasses(weights, bass === null ? null : bass % 12, true);
  return { polyphonic, chord } as Res;
}

export function transcribe(samples: Float32Array, sampleRate: number, options: SegmentationOptions = {}): TranscriptionResult {
  const opts: Required<SegmentationOptions> = {
    strategy: options.strategy ?? 'monophonic',
    minMidi: options.minMidi ?? 28,
    maxMidi: options.maxMidi ?? 88,
    minClarity: options.minClarity ?? 0.35,
    minFrequency: options.minFrequency ?? 70,
    detectPolyphony: options.detectPolyphony ?? true,
  };
  const fr = envelope(samples, sampleRate, opts.minFrequency);
  const { env, fps } = fr;
  const onsets = findOnsets(fr);
  const notes: SegmentedNote[] = [];
  const chords: SegmentedChord[] = [];
  let polyphonicSegments = 0;

  for (let k = 0; k < onsets.length; k++) {
    const startF = onsets[k].frame;
    const nextF = k + 1 < onsets.length ? onsets[k + 1].frame : env.length;
    let segPeak = 0;
    for (let f = startF; f < nextF; f++) segPeak = Math.max(segPeak, env[f]);
    let endF = nextF;
    for (let f = startF + 1; f < nextF; f++) {
      if (env[f] < segPeak * 0.08) { endF = f; break; }
    }
    const segStart = startF / fps;
    const segEnd = endF / fps;

    const segNotes: SegmentedNote[] = [];
    let current: SegmentedNote | null = null;
    let currentHits = 0;
    let pending: { t: number; p: NonNullable<ReturnType<typeof pitchAt>> } | null = null;
    let measurements = 0;
    for (let t = segStart + PITCH_OFFSET_S; t < segEnd; t += PITCH_STEP_S) {
      const p = pitchAt(samples, sampleRate, t, opts);
      if (!p) continue;
      measurements++;
      if (!current) { current = { timestamp: segStart, duration: 0, ...p }; currentHits = 1; continue; }
      if (current.midi === p.midi) { current.clarity = Math.max(current.clarity, p.clarity); currentHits++; pending = null; continue; }
      if (!pending || pending.p.midi !== p.midi) { pending = { t, p }; continue; }
      const startNew = pending.t - PITCH_OFFSET_S;
      current.duration = Math.max(0, startNew - current.timestamp);
      // uma leitura isolada logo no ataque, logo desmentida, é erro do detector (ex.: subharmônico com outras
      // cordas soando), não uma nota: a nota confirmada herda o início do ataque
      if (currentHits < 2 && segNotes.length === 0) {
        current = { timestamp: segStart, duration: 0, ...pending.p };
      } else {
        if (current.duration >= MIN_NOTE_S) segNotes.push(current);
        current = { timestamp: startNew, duration: 0, ...pending.p };
      }
      currentHits = 2;
      pending = null;
    }
    if (current) {
      current.duration = Math.max(MIN_NOTE_S, segEnd - current.timestamp);
      // segmento curto com uma única leitura conta; leitura única desmentida por outra (pending) não
      if (!(currentHits < 2 && pending && measurements >= 2)) segNotes.push(current);
    }
    if (!segNotes.length) continue;

    if (opts.detectPolyphony) {
      const poly = analysePolyphony(samples, sampleRate, segStart, segEnd, segNotes[0].midi, opts);
      if (poly.polyphonic) {
        polyphonicSegments++;
        const prevChord = chords[chords.length - 1];
        if (poly.chord) {
          if (prevChord && prevChord.name === poly.chord.name && Math.abs(prevChord.timestamp + prevChord.duration - segStart) < 0.15) {
            prevChord.duration = Number((segEnd - prevChord.timestamp).toFixed(3));
          } else {
            chords.push({ name: poly.chord.name, timestamp: Number(segStart.toFixed(3)), duration: Number((segEnd - segStart).toFixed(3)), confidence: poly.chord.confidence, source: 'IDENTIFIED_FROM_AUDIO' });
          }
        }
        continue;
      }
      const nf = poly.newFundamental;
      if (nf != null && nf !== segNotes[0].midi && nf >= opts.minMidi && nf <= opts.maxMidi && Math.abs(nf - segNotes[0].midi) % 12 !== 0) {
        segNotes[0] = { ...segNotes[0], midi: nf, frequency: 440 * 2 ** ((nf - 69) / 12), cents: 0 };
      }
    }

    // re-ataque da mesma altura com subida pequena = oscilação do decaimento, não nova nota
    const prev = notes[notes.length - 1];
    const first = segNotes[0];
    if (prev && !onsets[k].fromSilence && onsets[k].rise < SAME_PITCH_REATTACK_RISE && first.midi === prev.midi
      && first.timestamp - (prev.timestamp + prev.duration) < 0.15) {
      prev.duration = Math.max(prev.duration, first.timestamp + first.duration - prev.timestamp);
      segNotes.shift();
    }
    notes.push(...segNotes);
  }
  const round = (n: SegmentedNote) => ({ ...n, timestamp: Number(n.timestamp.toFixed(3)), duration: Number(n.duration.toFixed(3)) });
  return { notes: notes.map(round), chords, polyphonicSegments, onsets: onsets.length };
}

export function segmentNotes(samples: Float32Array, sampleRate: number, options: SegmentationOptions = {}): SegmentedNote[] {
  return transcribe(samples, sampleRate, options).notes;
}
