// src/engine/chordsFromNotes.ts
// Diretiva 011 — acordes a partir das NOTAS da tablatura (simbólico, determinístico).
//
// Antes, uma tab convertida saía sem nenhum acorde (o conversor não identificava harmonia) e os acordes só
// existiam se viessem prontos. Aqui, cada compasso (ou meio compasso, se a harmonia muda no meio) é analisado:
//   • as notas soando na janela formam um conjunto de classes de altura, pesado pela duração; um dedilhado de formato
//     fixo (cada corda numa casa só) conta como notas soando juntas; uma linha melódica precisa de ≥ 3 classes;
//   • cada tônica × qualidade é pontuada: peso das notas que pertencem ao acorde − notas de fora − tons faltando;
//   • só vira acorde se os tons obrigatórios estiverem presentes (tônica + terça; nos maiores/menores a quinta pode
//     faltar — e então a tônica precisa estar no baixo); 2 classes em quinta justa → "5" (power chord);
//   • acordes iguais em janelas seguidas são unidos; as casas do diagrama vêm das notas reais da janela.
// O resultado é marcado `source: 'IDENTIFIED_FROM_NOTES'`: é uma leitura das notas, para o usuário revisar.

import { CHROMATIC_SHARPS } from './notes';

export interface ChordInputNote {
  timestamp: number;
  duration?: number;
  stringNumber?: number; // 1 = mais aguda
  fret?: number;
  midi?: number;
  isRest?: boolean;
}

export interface IdentifiedChord {
  name: string;
  timestamp: number;
  duration: number;
  /** casas da corda mais grave para a mais aguda ('x' = não tocada) */
  frets: (number | 'x')[];
  baseFret: number;
  source: 'IDENTIFIED_FROM_NOTES';
  /** 0..1: fração do peso das notas que pertence ao acorde */
  confidence: number;
}

interface Quality { suffix: string; intervals: number[]; required: number[]; priority: number }
// required: tons que precisam estar presentes (tônica sempre; terça/sus e quinta quando é tríade)
const QUALITIES: Quality[] = [
  // maior/menor: a quinta pode faltar (dedilhados e voicings de 3 cordas omitem a quinta com frequência)
  { suffix: '', intervals: [0, 4, 7], required: [0, 4], priority: 10 },
  { suffix: 'm', intervals: [0, 3, 7], required: [0, 3], priority: 10 },
  { suffix: '7', intervals: [0, 4, 7, 10], required: [0, 4, 10], priority: 6 },
  { suffix: 'maj7', intervals: [0, 4, 7, 11], required: [0, 4, 11], priority: 6 },
  { suffix: 'm7', intervals: [0, 3, 7, 10], required: [0, 3, 10], priority: 6 },
  { suffix: 'dim', intervals: [0, 3, 6], required: [0, 3, 6], priority: 5 },
  { suffix: 'aug', intervals: [0, 4, 8], required: [0, 4, 8], priority: 4 },
  { suffix: 'sus4', intervals: [0, 5, 7], required: [0, 5, 7], priority: 5 },
  { suffix: 'sus2', intervals: [0, 2, 7], required: [0, 2, 7], priority: 4 },
  { suffix: 'm7b5', intervals: [0, 3, 6, 10], required: [0, 3, 6, 10], priority: 4 },
  { suffix: '5', intervals: [0, 7], required: [0, 7], priority: 3 },
];

function noteMidi(n: ChordInputNote, tuningMidi: number[]): number | null {
  if (n.isRest) return null;
  if (typeof n.midi === 'number' && Number.isFinite(n.midi)) return n.midi;
  if (typeof n.stringNumber !== 'number' || typeof n.fret !== 'number') return null;
  const idx = tuningMidi.length - n.stringNumber; // tuningMidi: grave → aguda; corda 1 = mais aguda
  if (idx < 0 || idx >= tuningMidi.length) return null;
  return tuningMidi[idx] + n.fret;
}

/** Melhor acorde para um conjunto de classes de altura pesadas; null se não houver harmonia clara. */
export function bestChordForPitchClasses(
  weights: number[],
  bassPc: number | null,
  /** há notas soando juntas? Linha melódica (uma nota por vez) precisa de ≥ 3 classes e nunca vira power chord */
  simultaneous = true
): { name: string; confidence: number } | null {
  const present = weights.map((w, pc) => ({ w, pc })).filter((x) => x.w > 0);
  if (present.length < (simultaneous ? 2 : 3)) return null;
  const total = present.reduce((s, x) => s + x.w, 0);
  let best: { name: string; score: number; confidence: number; priority: number } | null = null;
  for (let root = 0; root < 12; root++) {
    for (const q of QUALITIES) {
      const tones = new Set(q.intervals.map((i) => (root + i) % 12));
      if (!q.required.every((i) => weights[(root + i) % 12] > 0)) continue;
      if (q.suffix === '5' && (present.length !== 2 || !simultaneous)) continue; // power chord só com exatamente 2 classes
      const fifthMissing = q.intervals.includes(7) && !(weights[(root + 7) % 12] > 0);
      if (fifthMissing && bassPc !== root) continue; // sem quinta, só com a tônica no baixo (ex.: G–B com G grave)
      const inside = present.filter((x) => tones.has(x.pc)).reduce((s, x) => s + x.w, 0);
      const confidence = inside / total;
      // linha melódica: quase todas as notas têm de ser do acorde (uma escala inteira não é um acorde)
      if (confidence < (simultaneous ? 0.75 : 0.9)) continue;
      // tônica no baixo é a leitura mais provável; extensões só vencem se explicarem mais notas
      const score = confidence + (bassPc === root ? 0.08 : 0) + q.priority * 0.002 - (tones.size - 3) * 0.01;
      if (!best || score > best.score + 1e-9) best = { name: `${CHROMATIC_SHARPS[root]}${q.suffix}`, score, confidence, priority: q.priority };
    }
  }
  return best ? { name: best.name, confidence: Math.round(best.confidence * 100) / 100 } : null;
}

export function identifyChordsFromNotes(
  notes: ChordInputNote[],
  tuningMidi: number[],
  opts: { bpm?: number; beatsPerBar?: number } = {}
): IdentifiedChord[] {
  const bpm = opts.bpm && opts.bpm > 0 ? opts.bpm : 120;
  const beatsPerBar = opts.beatsPerBar ?? 4;
  const half = (60 / bpm) * (beatsPerBar / 2); // meio compasso; janelas iguais seguidas são unidas depois
  const playable = notes
    .map((n) => ({ n, midi: noteMidi(n, tuningMidi) }))
    .filter((x): x is { n: ChordInputNote; midi: number } => x.midi !== null);
  if (!playable.length) return [];
  const end = playable.reduce((m, x) => Math.max(m, x.n.timestamp + (x.n.duration ?? 0.25)), 0);
  const windows: { start: number; name: string | null; confidence: number; frets: (number | 'x')[] }[] = [];
  const strings = tuningMidi.length;

  const analyze = (start: number, stop: number) => {
    const weights = new Array(12).fill(0);
    let bass: number | null = null;
    const frets: (number | 'x')[] = new Array(strings).fill('x');
    // notas que mal encostam na janela (< 40 ms, ex.: arredondamento de tempos) não contam
    const MIN_OVERLAP = 0.04;
    const inWindow: { s: number; e: number }[] = [];
    for (const { n, midi } of playable) {
      const s = n.timestamp;
      const e = s + Math.max(0.05, n.duration ?? 0.25);
      const overlap = Math.min(e, stop) - Math.max(s, start);
      if (overlap < MIN_OVERLAP) continue;
      weights[midi % 12] += overlap;
      if (bass === null || midi < bass) bass = midi;
      inWindow.push({ s, e });
    }
    inWindow.sort((a, b) => a.s - b.s);
    // "soando juntas": notas sobrepostas no tempo, OU dedilhado de um formato fixo (≥ 3 cordas, cada corda numa casa
    // só — as cordas ficam soando, como num arpejo). Uma escala/riff muda de casa na mesma corda e não conta.
    const fretByString = new Map<number, Set<number>>();
    for (const { n } of playable) {
      if (n.timestamp < start - 1e-6 || n.timestamp >= stop - 1e-6) continue;
      if (typeof n.stringNumber !== 'number' || typeof n.fret !== 'number') continue;
      if (!fretByString.has(n.stringNumber)) fretByString.set(n.stringNumber, new Set());
      fretByString.get(n.stringNumber)!.add(n.fret);
    }
    const heldShape = fretByString.size >= 3 && [...fretByString.values()].every((f) => f.size === 1);
    const simultaneous = heldShape || inWindow.some((x, i) => i > 0 && x.s < inWindow[i - 1].e - 0.03);
    const chord = bestChordForPitchClasses(weights, bass === null ? null : bass % 12, simultaneous);
    if (chord) {
      // casas reais: primeira nota de cada corda na janela que pertença ao acorde
      for (const { n, midi } of playable) {
        if (n.timestamp < start - 1e-6 || n.timestamp >= stop - 1e-6) continue;
        if (typeof n.stringNumber !== 'number' || typeof n.fret !== 'number') continue;
        const idx = strings - n.stringNumber;
        if (idx < 0 || idx >= strings || frets[idx] !== 'x') continue;
        if (weights[midi % 12] > 0) frets[idx] = n.fret;
      }
    }
    return chord ? { name: chord.name, confidence: chord.confidence, frets } : null;
  };

  // Por compasso: se as duas metades discordam, a harmonia muda no meio (uma por metade); senão vale a leitura do
  // compasso inteiro — um arpejo de uma nota por vez só mostra a tríade completa no compasso todo.
  const bar = half * 2;
  for (let bs = 0; bs < end - 1e-6; bs += bar) {
    const whole = analyze(bs, bs + bar);
    const h1 = analyze(bs, bs + half);
    const h2 = analyze(bs + half, bs + bar);
    const pair = h1 && h2 && h1.name !== h2.name
      ? [h1, h2]
      : whole
        ? [whole, bs + half < end - 1e-6 ? whole : null]
        : [h1, h2];
    windows.push({ start: bs, name: pair[0]?.name ?? null, confidence: pair[0]?.confidence ?? 0, frets: pair[0]?.frets ?? [] });
    windows.push({ start: bs + half, name: pair[1]?.name ?? null, confidence: pair[1]?.confidence ?? 0, frets: pair[1]?.frets ?? [] });
  }

  const out: IdentifiedChord[] = [];
  for (const w of windows) {
    const prev = out[out.length - 1];
    if (!w.name) continue;
    if (prev && prev.name === w.name && Math.abs(prev.timestamp + prev.duration - w.start) < 1e-3) {
      prev.duration = +(prev.duration + half).toFixed(3);
      prev.frets = prev.frets.map((f, i) => (f === 'x' ? w.frets[i] : f));
      prev.confidence = Math.min(prev.confidence, w.confidence);
      continue;
    }
    out.push({ name: w.name, timestamp: +w.start.toFixed(3), duration: +half.toFixed(3), frets: [...w.frets], baseFret: 1, source: 'IDENTIFIED_FROM_NOTES', confidence: w.confidence });
  }
  for (const c of out) {
    const fretted = c.frets.filter((f): f is number => typeof f === 'number' && f > 0);
    const min = fretted.length ? Math.min(...fretted) : 1;
    const max = fretted.length ? Math.max(...fretted) : 1;
    c.baseFret = max > 4 ? min : 1;
  }
  return out;
}
