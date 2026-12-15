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
// Red Team D011 (rodada 2): 1,5 período da nota mais grave — o bastante para não oscilar com a forma de onda do baixo
// e curto o bastante para ver o vale entre duas palhetadas da mesma nota
const WINDOW_PERIODS = 1.5;
const PITCH_OFFSET_S = 0.04;
// 40 ms: duas leituras iguais confirmam uma nota de ~80 ms (legato/hammer-on de semicolcheia)
const PITCH_STEP_S = 0.04;
const MIN_NOTE_S = 0.06;
const SAME_PITCH_REATTACK_RISE = 1.41; // Red Team N-01: 6 dB fundia notas repetidas de verdade; vale a mesma regra de ataque

interface Frames { env: Float32Array; hf: Float32Array; hop: number; fps: number }

function envelope(samples: Float32Array, sampleRate: number, minFrequency: number): Frames {
  const hop = Math.max(64, Math.round(0.0116 * sampleRate));
  const win = Math.max(hop, Math.round(Math.max(0.0116, WINDOW_PERIODS / Math.max(20, minFrequency)) * sampleRate));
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
  // envelope do sinal derivado (realça agudos/transientes), janela de 2 passos
  const dq = new Float64Array(samples.length + 1);
  for (let i = 1; i < samples.length; i++) { const d = samples[i] - samples[i - 1]; dq[i + 1] = dq[i] + d * d; }
  const hf = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const end = Math.min(samples.length, (i + 1) * hop);
    const start = Math.max(0, end - 2 * hop);
    hf[i] = Math.sqrt((dq[end] - dq[start]) / Math.max(1, end - start));
  }
  return { env, hf, hop, fps: sampleRate / hop };
}

interface Onset { frame: number; rise: number; fromSilence: boolean }

function findOnsets(fr: Frames): Onset[] {
  const { env, fps } = fr;
  const peak = env.reduce((m, v) => Math.max(m, v), 0);
  const silence = Math.max(0.004, peak * 0.02);
  const minGap = Math.max(1, Math.round(MIN_INTER_ONSET_S * fps));
  const hf = fr.hf;
  const hfAt = (i: number) => (i < 0 ? 0 : hf[i]);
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
    // ataque visto pelo "brilho": a palhetada tem um surto de agudos mesmo quando o volume total quase não muda
    // (mesma corda re-palhetada soando) — envelope do sinal derivado, janela curta
    let hfValley = hfAt(i - 1);
    for (let k = 2; k <= 4; k++) hfValley = Math.min(hfValley, hfAt(i - k));
    const hfRise = hf[i] / Math.max(hfValley, 1e-6);
    const hfOnset = hfRise >= 2.0 && hf[i] >= hfAt(i - 1) && env[i] >= silence * 2;
    if ((fromSilence || rise >= 1.41 || hfOnset) && (isLocalPeakOfRise || hfOnset) && i - last >= minGap) {
      let start = i;
      while (start - 1 > last && start - 1 >= 0 && env[start - 1] < env[start] && env[start - 1] >= silence * 0.5) start--;
      onsets.push({ frame: start, rise: hfOnset ? Math.max(rise, hfRise) : rise, fromSilence });
      last = i;
    }
  }
  return onsets;
}

/** Índices de quadro onde começam notas (API usada por testes/diagnóstico). */
export function detectOnsets(samples: Float32Array, sampleRate: number, minFrequency = 70): number[] {
  return findOnsets(envelope(samples, sampleRate, minFrequency)).map((o) => o.frame);
}

/** ≥ 4 períodos da nota mais grave aceita (e ≥ 1024 amostras). */
function pitchWindow(sampleRate: number, minFrequency: number): number {
  return Math.max(1024, Math.round((4 / Math.max(20, minFrequency)) * sampleRate));
}

function pitchAt(samples: Float32Array, sampleRate: number, t: number, opts: Required<SegmentationOptions>) {
  // ≥ 4 períodos da nota mais grave aceita (antes: 2048 amostras fixas — ~2 períodos de E1 a 44,1 kHz)
  const win = pitchWindow(sampleRate, opts.minFrequency);
  const i = Math.floor(t * sampleRate);
  if (i < 0 || i + win > samples.length) return null;
  const r = extractFrameNotes(samples.subarray(i, i + win), sampleRate, { strategy: opts.strategy, minFrequency: opts.minFrequency });
  const best = r.notes.filter((n) => n.confidence >= opts.minClarity && n.midi >= opts.minMidi && n.midi <= opts.maxMidi)
    .sort((a, b) => b.confidence - a.confidence)[0];
  return best ? { midi: best.midi, frequency: best.frequency, cents: best.cents, clarity: best.confidence } : null;
}

/** A nota `m` tem energia no seu semitom comparável à da nota `ref` (e não é só um período comum de outras)? */
function hasOwnEnergy(samples: Float32Array, sampleRate: number, t: number, winSec: number, m: number, ref: number): boolean {
  const start = Math.floor(t * sampleRate);
  const len = Math.min(Math.round(Math.max(winSec, 0.09) * sampleRate), samples.length - start);
  if (len < 256) return true;
  const [eM, eRef] = semitoneSpectrum(samples, sampleRate, start, len, Math.min(m, ref), Math.max(m, ref)).filter((_, k, arr) => k === 0 || k === arr.length - 1);
  const em = m <= ref ? eM : eRef; const er = m <= ref ? eRef : eM;
  return em >= 0.15 * er;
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
function analysePolyphony(samples: Float32Array, sampleRate: number, segStart: number, segEnd: number, f0midi: number, opts: Required<SegmentationOptions>, offset = 0.03, preRef = segStart) {
  // até 186 ms (resolução para separar semitons graves), mas nunca além do fim da primeira nota do trecho: se um ataque
  // não foi visto, uma janela longa pegaria duas notas seguidas e pareceria acorde
  const len = Math.min(Math.round(0.186 * sampleRate), Math.floor((segEnd - segStart - offset) * sampleRate));
  const start = Math.floor((segStart + offset) * sampleRate);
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
  const preStart = Math.floor((preRef - 0.01) * sampleRate) - preLen;
  const pre = preStart >= 0 ? semitoneSpectrum(samples, sampleRate, preStart, preLen, lo, hi) : null;
  // Goertzel normalizado pelo comprimento ≈ amplitude: dá para comparar antes × depois em valor absoluto.
  // Nota "nova" = ganhou energia neste ataque (corda tocada agora ou tocada de novo), não só continuou soando.
  const isNew = (m: number, e: number) => !pre || e > 1.6 * pre[m - lo];
  const foreign = peaks.filter((x) => !harmonics.has(x.m) && x.m <= f0midi + 31 && isNew(x.m, x.e));
  // Fundamental "fantasma": o detector de uma voz devolveu uma altura sem energia própria (nem agora, nem antes do
  // ataque) — típico de um período comum entre várias notas (acorde aberto, terças) ou entre a nota nova e cordas
  // ainda soando. Red Team D011 N-02/N-03: só nesse caso a altura medida é substituída ou o trecho vira acorde.
  const binOf = (arr: number[] | null, m: number) => (arr && m >= lo && m <= hi ? arr[m - lo] : 0);
  const f0Now = Math.max(binOf(spec, f0midi - 1), binOf(spec, f0midi), binOf(spec, f0midi + 1));
  const f0Pre = pre ? Math.max(binOf(pre, f0midi - 1), binOf(pre, f0midi), binOf(pre, f0midi + 1)) : 0;
  const preMax = pre ? Math.max(...pre) : 0;
  const phantom = f0Now < 0.1 * max && (!pre || preMax <= 0 || f0Pre < 0.1 * preMax);
  const newStrong = peaks.filter((x) => isNew(x.m, x.e) && x.e >= 0.3 * max && x.m > f0midi + 1).sort((a, b) => a.m - b.m);
  const newClasses = new Set(newStrong.map((x) => x.m % 12));
  const polyphonic = foreign.length >= 2 || (phantom && newClasses.size >= 2);
  let newFundamental: number | null = null;
  if (!polyphonic && phantom && newStrong.length) newFundamental = newStrong[0].m;
  if (!polyphonic) return { polyphonic, chord: null, newFundamental };
  // leitura de acorde: classes de altura dos picos fortes na região das fundamentais (até E5)
  const weights = new Array(12).fill(0);
  let bass: number | null = null;
  // Red Team D011 N-06: harmônicos (12.º/17.º/19.º… semitons acima de uma nota mais forte) não são notas do acorde —
  // a 3.ª parcial do E3 (B4) transformava A5 em "Asus2"
  const isPartialOfLower = (x: { m: number; e: number }) => peaks.some((y) => y.m < x.m && y.e >= 0.6 * x.e && [19, 28, 31, 34].includes(x.m - y.m));
  for (const x of peaks) {
    if (x.m > 76 || isPartialOfLower(x)) continue;
    weights[x.m % 12] += x.e;
    if (bass === null || x.m < bass) bass = x.m;
  }
  const chord = bestChordForPitchClasses(weights, bass === null ? null : bass % 12, true);
  return { polyphonic, chord } as Res;
}

export function transcribe(samples: Float32Array, sampleRate: number, options: SegmentationOptions = {}): TranscriptionResult {
  // Red Team D011 (rodada 2): os mesmos sinais davam resultados piores a 44,1/48 kHz do que a 22,05 kHz (o detector
  // de altura e as janelas foram calibrados nessa faixa). Acima de 32 kHz o áudio é filtrado e reduzido à metade —
  // nada musical da guitarra/baixo passa de 11 kHz como fundamental.
  if (sampleRate >= 32000) {
    const half = new Float32Array(Math.floor(samples.length / 2));
    for (let i = 0; i < half.length; i++) {
      const a = samples[2 * i - 1] ?? samples[0];
      const b = samples[2 * i];
      const c = samples[2 * i + 1] ?? b;
      half[i] = 0.25 * a + 0.5 * b + 0.25 * c;
    }
    return transcribe(half, sampleRate / 2, options);
  }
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
  let pendingClusterStart: number | null = null;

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
    const winSec = pitchWindow(sampleRate, opts.minFrequency) / sampleRate;
    for (let t = segStart + PITCH_OFFSET_S; t < segEnd; t += PITCH_STEP_S) {
      // Red Team D011 (rodada 2): a janela não pode alcançar o próximo ataque (lia a nota seguinte antes da hora)
      if (measurements > 0 && t + winSec > segEnd + 0.005) break;
      const p = pitchAt(samples, sampleRate, t, opts);
      if (!p) continue;
      measurements++;
      if (!current) { current = { timestamp: segStart, duration: 0, ...p }; currentHits = 1; continue; }
      if (current.midi === p.midi) { current.clarity = Math.max(current.clarity, p.clarity); currentHits++; pending = null; continue; }
      if (!pending || pending.p.midi !== p.midi) { pending = { t, p }; continue; }
      // mudança de altura sem ataque só vale se a nova nota tem energia própria: com várias cordas soando, o detector
      // às vezes lê um "período comum" grave que não é nota nenhuma (ex.: F2 no meio de um C4 sobre C3/E3/G3)
      if (p.midi < current.midi && !hasOwnEnergy(samples, sampleRate, pending.t, winSec, p.midi, current.midi)) { pending = null; continue; }
      // salto para cima exatamente num harmônico da nota que soa, sem ataque, é o detector pulando de parcial
      if ([12, 19, 24, 28, 31, 36].includes(p.midi - current.midi)) { pending = null; continue; }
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
    // leitura grave sem energia própria (período comum de duas notas mais agudas que soam juntas) não é nota
    for (let i = segNotes.length - 1; i >= 0 && segNotes.length > 1; i--) {
      const higher = segNotes.filter((x) => x.midi > segNotes[i].midi).sort((a, b) => b.duration - a.duration)[0];
      if (higher && !hasOwnEnergy(samples, sampleRate, segNotes[i].timestamp + 0.03, winSec, segNotes[i].midi, higher.midi)) {
        const gone = segNotes.splice(i, 1)[0];
        const nb = segNotes[i] ?? segNotes[i - 1];
        if (nb && nb.timestamp > gone.timestamp) { nb.duration = Number((nb.timestamp + nb.duration - gone.timestamp).toFixed(3)); nb.timestamp = gone.timestamp; }
      }
    }
    // vizinhas de 1 semitom dentro do mesmo ataque, uma delas curtíssima: é a leitura oscilando (outra corda soando,
    // início da nota), não um hammer-on — fica a mais longa
    for (let i = segNotes.length - 1; i > 0; i--) {
      const a = segNotes[i - 1]; const b = segNotes[i];
      if (Math.abs(a.midi - b.midi) <= 1 && Math.min(a.duration, b.duration) < 0.13) {
        const keep = a.duration >= b.duration ? a : b;
        segNotes.splice(i - 1, 2, { ...keep, timestamp: a.timestamp, duration: Number((b.timestamp + b.duration - a.timestamp).toFixed(3)) });
      }
    }
    // acorde batido gera vários ataques em poucos ms (uma corda depois da outra): o "antes" é o do primeiro ataque
    const clusterStart: number = pendingClusterStart !== null && segStart - pendingClusterStart < 0.15 ? pendingClusterStart : segStart;
    if (!segNotes.length) { pendingClusterStart = clusterStart; continue; }
    pendingClusterStart = null;

    if (opts.detectPolyphony) {
      const firstEnd = segNotes.length > 1 ? Math.min(segEnd, segNotes[1].timestamp) : segEnd;
      let poly = analysePolyphony(samples, sampleRate, segStart, firstEnd, segNotes[0].midi, opts, 0.03, clusterStart);
      // ruído do ataque (palhetada) some em poucos ms; um acorde continua soando: confirma mais adiante quando dá
      if (poly.polyphonic && firstEnd - segStart >= 0.2) {
        const later = analysePolyphony(samples, sampleRate, segStart, firstEnd, segNotes[0].midi, opts, 0.08, clusterStart);
        if (!later.polyphonic) poly = { ...later, newFundamental: poly.newFundamental ?? later.newFundamental };
        else if (!poly.chord && later.chord) poly = later;
      }
      if (poly.polyphonic) {
        polyphonicSegments++;
        // notas curtas lidas nos primeiros ataques do mesmo acorde batido (corda por corda) não são notas tocadas sozinhas
        for (let i = notes.length - 1; i >= 0 && notes[i].timestamp >= segStart - 0.15; i--) {
          if (notes[i].timestamp + notes[i].duration <= segStart + 0.02) notes.splice(i, 1);
        }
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

    // a primeira leitura do ataque ainda era a nota anterior soando, e logo depois aparece a nota nova: fica a nova,
    // começando no ataque (antes isso duplicava a nota anterior)
    {
      const before = notes[notes.length - 1];
      if (before && segNotes.length >= 2 && segNotes[0].midi === before.midi && segNotes[0].duration < 0.16) {
        const [, second, ...rest] = segNotes;
        segNotes.splice(0, segNotes.length, { ...second, duration: Number((second.timestamp + second.duration - segStart).toFixed(3)), timestamp: segStart }, ...rest);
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
