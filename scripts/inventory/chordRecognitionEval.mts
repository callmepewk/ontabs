// Diretiva 007 — avaliação do reconhecimento de acordes por áudio.
// Metodologia: dois geradores SINTÉTICOS independentes. O conjunto "AJUSTE" (Karplus-Strong) pode
// orientar decisões de projeto; o conjunto "VALIDAÇÃO" (síntese aditiva com inarmonicidade de corda,
// decaimento por parcial e ruído) NÃO é usado para ajustar nada e é o número reportado.
// Limite declarado: ainda é sintético — não substitui dataset licenciado com anotação humana.
import fs from 'node:fs';
import { extractWindowChroma } from '../../src/engine/audioAnalysis';
import { identifyChordFromChroma } from '../../src/engine/chords';

const SR = 44100;
const QUAL: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10] };
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Voicing de violão plausível: baixo na fundamental (oitava 2/3), demais notas empilhadas até ~E4/G4. */
function voicing(root: number, intervals: number[], variant: number): number[] {
  const bass = 40 + ((root - 4 + 12) % 12);           // fundamental entre E2 e D#3
  const out = [bass];
  const pcs = intervals.map((i) => (root + i) % 12);
  let cur = bass + 5;
  for (let k = 0; out.length < 4 + (variant % 2); k++) {
    const pc = pcs[(k + 1 + variant) % pcs.length];
    let m = cur; while (m % 12 !== pc) m++;
    out.push(m); cur = m + 1;
    if (k > 12) break;
  }
  return out;
}

let seed = 1;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;

function pluckKS(f: number, n: number): Float32Array {
  const P = SR / f - 0.5; const N = Math.floor(P); const fr = P - N; const C = (1 - fr) / (1 + fr);
  const buf = new Float32Array(N + 2).map(() => rnd() * 2); const o = new Float32Array(n);
  let idx = 0, pa = 0, pi = 0;
  for (let i = 0; i < n; i++) { const a = buf[idx % (N + 1)], b = buf[(idx + 1) % (N + 1)]; const avg = 0.996 * 0.5 * (a + b); const ap = C * avg + pi - C * pa; pi = avg; pa = ap; buf[idx % (N + 1)] = ap; o[i] = ap; idx++; }
  return o;
}
/** Síntese aditiva independente: 10 parciais, inarmonicidade B, decaimento por parcial, fase aleatória. */
function additiveString(f: number, n: number): Float32Array {
  const B = 0.00012; const o = new Float32Array(n);
  for (let h = 1; h <= 10; h++) {
    const fh = h * f * Math.sqrt(1 + B * h * h); if (fh > SR / 2.2) break;
    const amp = (1 / h) * (h % 2 === 0 ? 0.8 : 1.0); const decay = 1.2 + 0.6 * h; const ph = rnd() * 6.283;
    for (let i = 0; i < n; i++) o[i] += amp * Math.exp(-decay * i / SR) * Math.sin(2 * Math.PI * fh * i / SR + ph);
  }
  return o;
}
function chordSignal(notes: number[], gen: 'KS' | 'ADD', n: number, noise: number): Float32Array {
  const o = new Float32Array(n);
  for (const m of notes) { const s = gen === 'KS' ? pluckKS(hz(m), n) : additiveString(hz(m), n); for (let i = 0; i < n; i++) o[i] += s[i] / notes.length; }
  for (let i = 0; i < n; i++) o[i] += noise * rnd();
  return o;
}

export function evaluate(gen: 'KS' | 'ADD', windows: number[], noise = 0.002) {
  const res: Record<string, { correct: number; rootCorrect: number; total: number; confusions: Record<string, number> }> = {};
  for (const w of windows) res[w] = { correct: 0, rootCorrect: 0, total: 0, confusions: {} };
  for (let root = 0; root < 12; root++) for (const [suf, ints] of Object.entries(QUAL)) for (const variant of [0, 1]) {
    seed = 1000 + root * 31 + variant * 7 + suf.length;
    const sig = chordSignal(voicing(root, ints, variant), gen, Math.round(0.1 * SR) + 8192, noise);
    for (const w of windows) {
      const fr = sig.subarray(Math.round(0.1 * SR), Math.round(0.1 * SR) + w);
      const top = identifyChordFromChroma(extractWindowChroma(fr, 0, w, SR), 1)[0];
      const expect = NAMES[root] + suf;
      const r = res[w]; r.total++;
      if (top?.name === expect) r.correct++; else r.confusions[`${expect}→${top?.name}`] = 1;
      if (top?.root === NAMES[root]) r.rootCorrect++;
    }
  }
  return res;
}

if (process.argv[1]?.endsWith('chordRecognitionEval.mts')) {
  const out: Record<string, unknown> = { metodologia: 'AJUSTE=Karplus-Strong (pode orientar projeto); VALIDAÇÃO=aditivo inarmônico (não usado para ajuste). 12 fundamentais × 5 qualidades × 2 voicings = 120 acordes. Sintético.' };
  for (const gen of ['KS', 'ADD'] as const) {
    const r = evaluate(gen, [2048, 8192]);
    out[gen === 'KS' ? 'AJUSTE_karplus_strong' : 'VALIDACAO_aditivo'] = Object.fromEntries(Object.entries(r).map(([w, v]) => [`janela_${w}`, {
      acertoAcordeCompleto: `${v.correct}/${v.total} (${(100 * v.correct / v.total).toFixed(1)}%)`,
      acertoFundamental: `${v.rootCorrect}/${v.total} (${(100 * v.rootCorrect / v.total).toFixed(1)}%)`,
      exemplosDeConfusao: Object.keys(v.confusions).slice(0, 8),
    }]));
  }
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 1));
}
