// src/engine/fretOptimization.ts
// Otimizador de digitação (Fret Assignment Optimizer)
// Mapeia notas musicais em posições de braço minimizando custos ergonômicos e mecânicos.

import { FretboardPosition, findPositionsForMidi, INSTRUMENT_CONFIGS, FrettedInstrument, parseTuningToMidi } from './tunings';
import { Instrument } from '@/types/domain';

export interface NoteEventToMap {
  id?: string;
  timestamp: number; // segundos
  midi: number;
  duration?: number;
}

export interface OptimizedFretNote {
  timestamp: number;
  midi: number;
  stringNumber: number; // 1 = mais aguda, 6 = mais grave
  fret: number;
  finger: number; // 0 = corda solta, 1..4 = indicador a mindinho
  duration?: number;
}

export interface FretOptimizationWeights {
  fretRangePenalty: number;   // penaliza casas muito agudas (>12, >15, >20)
  openStringBonus: number;    // encoraja cordas soltas para iniciantes / facilidade
  displacementCost: number;   // penaliza saltos laterais de mão
  stringCrossingCost: number; // penaliza trocas desnecessárias de corda
  handSpanLimit: number;      // penaliza aberturas excessivas de mão (> 4 casas)
}

export const DEFAULT_OPTIMIZATION_WEIGHTS: FretOptimizationWeights = {
  fretRangePenalty: 1.5,
  openStringBonus: 0.3,
  displacementCost: 2.0,
  stringCrossingCost: 0.8,
  handSpanLimit: 4,
};

/**
 * Calcula o custo de escolher uma determinada posição candidata, dado o contexto da nota anterior.
 */
/**
 * Afinação efetiva. Antes o parâmetro de afinação era ignorado (`_tuningNotes`), então
 * Drop D / Eb / afinações abertas geravam casas erradas.
 */
function resolveTuningMidi(defaultMidi: number[], tuningNotes?: string[]): number[] {
  if (!tuningNotes || tuningNotes.length === 0) return defaultMidi;
  return parseTuningToMidi(tuningNotes);
}


// ── Diretiva 007: notas simultâneas (acordes) ─────────────────────────────────────────────
// Antes, um acorde era tratado como sequência de notas: o Mi maior aberto virava 6/0, 6/7, 5/7…
// (duas notas na mesma corda ao mesmo tempo — impossível). Agora notas com ataque a até 20 ms umas
// das outras formam um EVENTO, e cada evento recebe um "shape": uma corda distinta por nota, com
// abertura de mão limitada. Para frases de uma nota por vez o custo é idêntico ao anterior.

export const SIMULTANEITY_TOLERANCE_SEC = 0.02;

interface ShapeCandidate {
  positions: FretboardPosition[]; // alinhado às notas do evento (mesma ordem)
  rep: FretboardPosition;         // posição da nota mais aguda (linha melódica) — usada na transição
  intrinsic: number;              // custo interno do shape (abertura, casas altas das outras notas)
}

function groupSimultaneous(notes: NoteEventToMap[]): NoteEventToMap[][] {
  const groups: NoteEventToMap[][] = [];
  for (const n of notes) {
    const g = groups[groups.length - 1];
    if (g && Math.abs(n.timestamp - g[0].timestamp) <= SIMULTANEITY_TOLERANCE_SEC) g.push(n);
    else groups.push([n]);
  }
  return groups;
}

/** Abertura (em casas) entre a menor e a maior casa pressionada; cordas soltas não contam. */
export function shapeSpan(positions: { fret: number }[]): number {
  const fretted = positions.map((p) => p.fret).filter((f) => f > 0);
  return fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
}

function shapeCandidatesFor(
  group: NoteEventToMap[],
  tuningMidi: number[],
  maxFret: number,
  weights: FretOptimizationWeights,
  limit = 32,
): { shapes: ShapeCandidate[]; kept: NoteEventToMap[] } {
  // Notas fora do alcance são descartadas (como antes); duplicatas de altura idêntica também
  let kept = group.filter((n, i) => findPositionsForMidi(n.midi, tuningMidi, maxFret).length > 0
    && group.findIndex((m) => m.midi === n.midi) === i);
  const stringCount = tuningMidi.length;
  // Mais notas do que cordas: mantém as mais graves e a mais aguda (baixo + melodia)
  if (kept.length > stringCount) {
    const sorted = [...kept].sort((a, b) => a.midi - b.midi);
    const top = sorted[sorted.length - 1];
    kept = [...sorted.slice(0, stringCount - 1), top];
  }
  for (;;) {
    if (kept.length === 0) return { shapes: [], kept };
    const cands = kept.map((n) => findPositionsForMidi(n.midi, tuningMidi, maxFret));
    const shapes: ShapeCandidate[] = [];
    const used = new Set<number>();
    const cur: FretboardPosition[] = [];
    const topIdx = kept.reduce((best, n, i) => (n.midi > kept[best].midi ? i : best), 0);
    const dfs = (i: number) => {
      if (shapes.length > 4000) return;
      if (i === kept.length) {
        const span = shapeSpan(cur);
        if (kept.length > 1 && span > weights.handSpanLimit + 1) return; // inalcançável sem pestana extrema
        let intrinsic = 0;
        cur.forEach((p, k) => {
          if (k === topIdx) return; // a nota representativa já é custeada na transição
          if (p.fret > 15) intrinsic += weights.fretRangePenalty * 1.5; else if (p.fret > 12) intrinsic += weights.fretRangePenalty * 0.8;
          if (p.fret === 0) intrinsic -= weights.openStringBonus;
        });
        if (span > weights.handSpanLimit) intrinsic += (span - weights.handSpanLimit) * 3;
        shapes.push({ positions: [...cur], rep: cur[topIdx], intrinsic });
        return;
      }
      for (const c of cands[i]) {
        if (used.has(c.stringNumber)) continue;
        used.add(c.stringNumber); cur.push(c);
        dfs(i + 1);
        cur.pop(); used.delete(c.stringNumber);
      }
    };
    dfs(0);
    if (shapes.length > 0 || kept.length <= 1) {
      shapes.sort((a, b) => a.intrinsic - b.intrinsic);
      return { shapes: shapes.slice(0, kept.length > 1 ? limit : shapes.length), kept };
    }
    // Nenhum shape tocável com todas as notas: remove a nota interna mais aguda abaixo da melodia e tenta de novo
    const sorted = [...kept].sort((a, b) => a.midi - b.midi);
    const drop = sorted.length >= 3 ? sorted[sorted.length - 2] : sorted[0];
    kept = kept.filter((n) => n !== drop);
  }
}

function fingerFor(fret: number): number {
  return fret > 0 ? Math.min(4, Math.max(1, fret % 4 + 1)) : 0;
}

export function evaluatePositionCost(
  cand: FretboardPosition,
  previous: OptimizedFretNote | null,
  targetPositionAnchor: number, // posição base (ex: 5ª casa)
  weights: FretOptimizationWeights
): number {
  let cost = 0;

  // 1. Penalidade por casas muito altas
  if (cand.fret > 20) {
    cost += weights.fretRangePenalty * 3.0;
  } else if (cand.fret > 15) {
    cost += weights.fretRangePenalty * 1.5;
  } else if (cand.fret > 12) {
    cost += weights.fretRangePenalty * 0.8;
  }

  // 2. Bônus para cordas soltas
  if (cand.fret === 0) {
    cost -= weights.openStringBonus;
  } else {
    // 3. Deslocamento em relação à posição âncora
    cost += (Math.abs(cand.fret - targetPositionAnchor) / 12) * 0.5;
  }

  // 4. Se houver nota anterior, calcula transição física
  if (previous) {
    if (cand.fret > 0 && previous.fret > 0) {
      const fretDistance = Math.abs(cand.fret - previous.fret);
      cost += (fretDistance / 12) * weights.displacementCost;

      if (fretDistance > weights.handSpanLimit) {
        cost += (fretDistance - weights.handSpanLimit) * 2.0;
      }
    }

    if (cand.stringNumber !== previous.stringNumber) {
      cost += weights.stringCrossingCost;
    }
  }

  return cost;
}

/**
 * Otimiza o posicionamento de uma sequência de notas melódicas no braço do instrumento.
 */
export function optimizeFretSequence(
  notes: NoteEventToMap[],
  instrument: Instrument = 'guitar',
  tuningNotes?: string[],
  weights: FretOptimizationWeights = DEFAULT_OPTIMIZATION_WEIGHTS
): OptimizedFretNote[] {
  const config = INSTRUMENT_CONFIGS[instrument as FrettedInstrument] ?? INSTRUMENT_CONFIGS.guitar;
  const tuningMidi = resolveTuningMidi(config.defaultTuningMidi, tuningNotes);
  const maxFret = config.maxFret;

  const result: OptimizedFretNote[] = [];
  let prevNote: OptimizedFretNote | null = null;
  let runningAnchorFret = 5; // Posição neutra padrão no braço

  for (const group of groupSimultaneous(notes)) {
    const { shapes, kept } = shapeCandidatesFor(group, tuningMidi, maxFret, weights);
    if (shapes.length === 0) continue; // fora do alcance do instrumento

    let best = shapes[0];
    let bestCost = Infinity;
    for (const sh of shapes) {
      const cost = evaluatePositionCost(sh.rep, prevNote, runningAnchorFret, weights) + sh.intrinsic;
      if (cost < bestCost) { bestCost = cost; best = sh; }
    }

    kept.forEach((n, k) => {
      const pos = best.positions[k];
      let finger = 0;
      if (pos.fret > 0) {
        const relativeOffset = pos.fret - Math.max(1, pos.fret - 3);
        finger = Math.min(4, Math.max(1, relativeOffset));
      }
      result.push({ timestamp: n.timestamp, midi: n.midi, stringNumber: pos.stringNumber, fret: pos.fret, finger, duration: n.duration });
    });
    if (best.rep.fret > 0) runningAnchorFret = Math.round(runningAnchorFret * 0.8 + best.rep.fret * 0.2);
    prevNote = { timestamp: group[0].timestamp, midi: 0, stringNumber: best.rep.stringNumber, fret: best.rep.fret, finger: 0 };
  }

  return result;
}

/**
 * Otimizador Global (Dijkstra / Trellis Viterbi) que garante custo matematicamente mínimo
 * em toda a frase musical, ponderando transições de mão e posições no braço.
 */
export function optimizeFretSequenceGlobal(
  notes: NoteEventToMap[],
  instrument: Instrument = 'guitar',
  tuningNotes?: string[],
  weights: FretOptimizationWeights = DEFAULT_OPTIMIZATION_WEIGHTS
): { path: OptimizedFretNote[]; totalCost: number } {
  if (notes.length === 0) return { path: [], totalCost: 0 };

  const config = INSTRUMENT_CONFIGS[instrument as FrettedInstrument] ?? INSTRUMENT_CONFIGS.guitar;
  const tuningMidi = resolveTuningMidi(config.defaultTuningMidi, tuningNotes);
  const maxFret = config.maxFret;

  // 1. Estágios = eventos (nota única ou acorde); candidatos = shapes tocáveis
  const stages: { kept: NoteEventToMap[]; shapes: ShapeCandidate[] }[] = [];
  for (const group of groupSimultaneous(notes)) {
    const r = shapeCandidatesFor(group, tuningMidi, maxFret, weights);
    if (r.shapes.length > 0) stages.push({ kept: r.kept, shapes: r.shapes });
  }
  if (stages.length === 0) return { path: [], totalCost: 0 };

  // 2. Programação dinâmica (Viterbi) sobre a treliça de shapes
  type DPNode = { cost: number; prevIdx: number };
  const dp: DPNode[][] = [];
  dp[0] = stages[0].shapes.map((sh) => ({ cost: evaluatePositionCost(sh.rep, null, 5, weights) + sh.intrinsic, prevIdx: -1 }));

  for (let s = 1; s < stages.length; s++) {
    const prevShapes = stages[s - 1].shapes;
    dp[s] = stages[s].shapes.map((sh) => {
      let min = Infinity;
      let bestPrev = -1;
      for (let p = 0; p < prevShapes.length; p++) {
        const prevRep: OptimizedFretNote = { timestamp: 0, midi: 0, stringNumber: prevShapes[p].rep.stringNumber, fret: prevShapes[p].rep.fret, finger: 1 };
        const total = dp[s - 1][p].cost + evaluatePositionCost(sh.rep, prevRep, 5, weights) + sh.intrinsic;
        if (total < min) { min = total; bestPrev = p; }
      }
      return { cost: min, prevIdx: bestPrev };
    });
  }

  // 3. Nó terminal de menor custo e reconstrução
  const last = dp[stages.length - 1];
  let bestIdx = 0;
  for (let c = 1; c < last.length; c++) if (last[c].cost < last[bestIdx].cost) bestIdx = c;
  const minFinalCost = last[bestIdx].cost;

  const chosen: number[] = new Array(stages.length);
  let cur = bestIdx;
  for (let s = stages.length - 1; s >= 0; s--) { chosen[s] = cur; cur = dp[s][cur].prevIdx; }

  const path: OptimizedFretNote[] = [];
  stages.forEach((st, s) => {
    const sh = st.shapes[chosen[s]];
    st.kept.forEach((n, k) => {
      const pos = sh.positions[k];
      path.push({ timestamp: n.timestamp, midi: n.midi, stringNumber: pos.stringNumber, fret: pos.fret, finger: fingerFor(pos.fret), duration: n.duration });
    });
  });

  return { path, totalCost: Number(minFinalCost.toFixed(4)) };
}

/**
 * Busca Exaustiva para pequenos grafos (oráculo independente para validar Dijkstra).
 */
export function exhaustiveSearchFretSequence(
  notes: NoteEventToMap[],
  instrument: Instrument = 'guitar',
  weights: FretOptimizationWeights = DEFAULT_OPTIMIZATION_WEIGHTS
): { path: OptimizedFretNote[]; totalCost: number } {
  const config = INSTRUMENT_CONFIGS[instrument as FrettedInstrument] ?? INSTRUMENT_CONFIGS.guitar;
  const tuningMidi = config.defaultTuningMidi;
  const maxFret = config.maxFret;

  const candidateLists = notes.map((n) => ({
    note: n,
    cands: findPositionsForMidi(n.midi, tuningMidi, maxFret),
  }));

  let bestCombination: FretboardPosition[] = [];
  let minCost = Infinity;

  function recurse(index: number, currentCombo: FretboardPosition[], currentCost: number) {
    if (index === candidateLists.length) {
      if (currentCost < minCost) {
        minCost = currentCost;
        bestCombination = [...currentCombo];
      }
      return;
    }

    const { cands } = candidateLists[index];
    for (const cand of cands) {
      const prevCand = index > 0 ? currentCombo[index - 1] : null;
      const prevNote: OptimizedFretNote | null = prevCand
        ? {
            timestamp: candidateLists[index - 1].note.timestamp,
            midi: candidateLists[index - 1].note.midi,
            stringNumber: prevCand.stringNumber,
            fret: prevCand.fret,
            finger: 1,
          }
        : null;

      const stepCost = evaluatePositionCost(cand, prevNote, 5, weights);
      recurse(index + 1, [...currentCombo, cand], currentCost + stepCost);
    }
  }

  recurse(0, [], 0);

  const path = bestCombination.map((cand, idx) => ({
    timestamp: candidateLists[idx].note.timestamp,
    midi: candidateLists[idx].note.midi,
    stringNumber: cand.stringNumber,
    fret: cand.fret,
    finger: cand.fret > 0 ? 1 : 0,
    duration: candidateLists[idx].note.duration,
  }));

  return { path, totalCost: Number(minCost.toFixed(4)) };
}
