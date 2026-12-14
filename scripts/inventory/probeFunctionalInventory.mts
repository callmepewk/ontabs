// Diretiva 007 P0 — sondas funcionais dos motores, com sinais SINTÉTICOS determinísticos.
// Servem para achar defeitos de lógica e limites de projeto (ex.: janela curta para graves).
// NÃO provam acurácia com instrumento real (isso é o R-005, com microfone e instrumento).
import fs from 'node:fs';
import { estimatePitchAutocorrelation, extractWindowChroma } from '../../src/engine/audioAnalysis';
import { ACTIVE_LISTENER_PITCH_RANGE, calculateTunerPitch, detectTunerPitchWithHarmonicDisambiguation, evaluateChordPerformance, evaluateGuidedPitch } from '../../src/engine/activeListener';
import { identifyChordFromChroma } from '../../src/engine/chords';
import { analyzePitchTrajectory } from '../../src/engine/techniques';
import { optimizeFretSequence } from '../../src/engine/fretOptimization';
import { resolveStrummingPattern, getSongFingerpickingPattern } from '../../src/engine/strummingPattern';

const SR = 44100;
// Piso de f0 do widget: lido do motor (antes 35 Hz fixo). Rode com WIDGET_MIN_HZ=35 para reproduzir o estado anterior.
const WIDGET_MIN_HZ = Number(process.env.WIDGET_MIN_HZ) || ACTIVE_LISTENER_PITCH_RANGE.instrument.minHz;
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;

/** Corda dedilhada por Karplus-Strong (rica em harmônicos, como corda real), com afinação fracionária. */
function pluck(freq: number, seconds: number, cents = 0, gain = 0.6): Float32Array {
  const f = freq * Math.pow(2, cents / 1200);
  const n = Math.round(seconds * SR);
  // O filtro de média do Karplus-Strong soma ½ amostra de atraso; compensado para a altura sair exata
  const period = SR / f - 0.5;
  const N = Math.floor(period);
  const frac = period - N; // atraso fracionário por interpolação all-pass simples
  const buf = new Float32Array(N + 2).map(() => rnd() * 2);
  const out = new Float32Array(n);
  let idx = 0; let prevAp = 0; let prevIn = 0;
  const C = (1 - frac) / (1 + frac);
  for (let i = 0; i < n; i++) {
    const a = buf[idx % (N + 1)]; const b = buf[(idx + 1) % (N + 1)];
    const avg = 0.996 * 0.5 * (a + b);
    const ap = C * avg + prevIn - C * prevAp; prevIn = avg; prevAp = ap;
    buf[idx % (N + 1)] = ap;
    out[i] = ap * gain; idx++;
  }
  return out;
}
const mix = (...xs: Float32Array[]) => { const n = Math.max(...xs.map((x) => x.length)); const o = new Float32Array(n); for (const x of xs) for (let i = 0; i < x.length; i++) o[i] += x[i] / xs.length; return o; };
const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const report: Record<string, unknown> = { kind: 'SYNTHETIC_PROBES (Karplus-Strong / ruído com semente) — não é validação física', generatedAt: new Date().toISOString() };

// ── 1. Afinador / detecção de altura: janela de 2048 amostras (igual ao AnalyserNode do widget) ──
const targets: { name: string; midi: number }[] = [
  { name: 'Baixo 5 cordas B0', midi: 23 }, { name: 'Baixo E1', midi: 28 }, { name: 'Baixo A1', midi: 33 },
  { name: 'Drop D D2', midi: 38 }, { name: 'Guitarra E2', midi: 40 }, { name: 'A2', midi: 45 }, { name: 'D3', midi: 50 },
  { name: 'G3', midi: 55 }, { name: 'B3', midi: 59 }, { name: 'E4', midi: 64 }, { name: 'Ukulele A4', midi: 69 }, { name: 'E5 (casa 12 da 1ª)', midi: 76 },
];
const tunerRows = [];
for (const t of targets) {
  for (const detune of [0, -20, 15]) {
    const sig = pluck(midiHz(t.midi), 1.0, detune);
    const frame = sig.subarray(4410, 4410 + 2048);   // 100 ms após o ataque
    const frame4k = sig.subarray(4410, 4410 + 4096);
    const p = estimatePitchAutocorrelation(frame, SR, 0, 2048, WIDGET_MIN_HZ, 1200, 0.35); // parâmetros do widget
    const tu = p ? calculateTunerPitch(p.frequency) : null;
    const d = detectTunerPitchWithHarmonicDisambiguation(frame4k, SR);
    tunerRows.push({
      alvo: t.name, desafinacaoCents: detune,
      widget2048: tu ? { nota: `${tu.noteName}${tu.octave}`, midiCorreto: tu.midi === t.midi, oitavaErrada: tu.midi !== t.midi && (tu.midi - t.midi) % 12 === 0, erroCents: +((1200 * Math.log2(p!.frequency / (midiHz(t.midi) * Math.pow(2, detune / 1200))))).toFixed(1) } : 'SEM DETECÇÃO',
      desambiguado4096: d ? { nota: `${d.noteName}${d.octave}`, midiCorreto: d.midi === t.midi, erroCents: +((1200 * Math.log2(d.frequency / (midiHz(t.midi) * Math.pow(2, detune / 1200))))).toFixed(1) } : 'SEM DETECÇÃO',
    });
  }
}
report.tuner = tunerRows;

// ── 2. Ruído × nota: ruído branco acima do portão de RMS do widget (0,008) ──
const noiseRows = [];
for (const level of [0.01, 0.03, 0.1]) {
  let falsePitch = 0;
  for (let k = 0; k < 50; k++) {
    const fr = new Float32Array(2048).map(() => rnd() * 2 * level * 1.73);
    const p = estimatePitchAutocorrelation(fr, SR, 0, 2048, WIDGET_MIN_HZ, 1200, 0.35);
    if (p) falsePitch++;
  }
  noiseRows.push({ rmsAprox: level, quadros: 50, quadrosComNotaFalsa: falsePitch });
}
// zumbido de rede elétrica 60 Hz + harmônicos (comum em captação)
const hum = new Float32Array(2048).map((_, i) => 0.02 * (Math.sin(2 * Math.PI * 60 * i / SR) + 0.5 * Math.sin(2 * Math.PI * 120 * i / SR) + 0.3 * Math.sin(2 * Math.PI * 180 * i / SR)));
const hp = estimatePitchAutocorrelation(hum, SR, 0, 2048, WIDGET_MIN_HZ, 1200, 0.35);
report.noise = { ruidoBranco: noiseRows, zumbido60Hz: hp ? `detectado como ${calculateTunerPitch(hp.frequency)?.noteName}${calculateTunerPitch(hp.frequency)?.octave} (nota falsa)` : 'rejeitado' };

// ── 3. Avaliação de acorde executado (lógica de evaluateChordPerformance) ──
const n = (s: string) => { const pc: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 }; const m = s.match(/^([A-G]#?)(\d)$/)!; return (Number(m[2]) + 1) * 12 + pc[m[1]]; };
const chordCases = [
  { esperado: 'C', tocado: ['C3', 'E3', 'G3'], correto: true },
  { esperado: 'C', tocado: ['C3', 'F#3'], correto: false, nota: 'C + F# não é dó maior' },
  { esperado: 'Cm', tocado: ['C3', 'E3', 'G3'], correto: false, nota: 'tocou maior, esperado menor' },
  { esperado: 'C#m', tocado: ['C#3', 'E3', 'G#3'], correto: true, nota: 'acidente na fundamental' },
  { esperado: 'C#m', tocado: ['C3', 'E3', 'G3'], correto: false, nota: 'tocou C maior, esperado C# menor' },
  { esperado: 'Bdim', tocado: ['B2', 'D3', 'F3'], correto: true },
  { esperado: 'Bdim', tocado: ['B2', 'D#3', 'F#3'], correto: false, nota: 'B maior ≠ B diminuto' },
  { esperado: 'G7', tocado: ['G2', 'B2', 'D3', 'F3'], correto: true },
];
report.chordEvaluation = chordCases.map((c) => { const r = evaluateChordPerformance(c.esperado, c.tocado.map(n)); return { ...c, status: r.status, compativel: r.isCompatible, veredito: r.isCompatible === c.correto ? 'OK' : 'ERRADO' }; });

// ── 4. Reconhecimento de acorde por croma (quadro de 2048, como no widget) ──
const voicings: Record<string, string[]> = {
  C: ['C3', 'E3', 'G3', 'C4', 'E4'], G: ['G2', 'B2', 'D3', 'G3', 'B3', 'G4'], Am: ['A2', 'E3', 'A3', 'C4', 'E4'], F: ['F2', 'C3', 'F3', 'A3', 'C4', 'F4'],
  D: ['D3', 'A3', 'D4', 'F#4'], Em: ['E2', 'B2', 'E3', 'G3', 'B3', 'E4'], E7: ['E2', 'B2', 'D3', 'G#3', 'B3', 'E4'], Bm: ['B2', 'F#3', 'B3', 'D4', 'F#4'],
  Cmaj7: ['C3', 'E3', 'G3', 'B3', 'E4'], Dm7: ['D3', 'A3', 'C4', 'F4'], A7: ['A2', 'E3', 'G3', 'C#4', 'E4'], Fsharp_m: ['F#2', 'C#3', 'F#3', 'A3', 'C#4', 'F#4'],
};
const chordRec = Object.entries(voicings).map(([name, notes]) => {
  const sig = mix(...notes.map((x) => pluck(midiHz(n(x)), 0.6)));
  const fr2k = sig.subarray(4410, 4410 + 2048);
  const fr8k = sig.subarray(4410, 4410 + 8192);
  const top2k = identifyChordFromChroma(extractWindowChroma(fr2k, 0, 2048, SR), 3)[0];
  const top8k = identifyChordFromChroma(extractWindowChroma(fr8k, 0, 8192, SR), 3)[0];
  const expect = name.replace('Fsharp_m', 'F#m');
  return { acorde: expect, janela2048: top2k ? `${top2k.name} (${top2k.score.toFixed(2)})` : '—', acerto2048: top2k?.name === expect, janela8192: top8k ? `${top8k.name} (${top8k.score.toFixed(2)})` : '—', acerto8192: top8k?.name === expect };
});
report.chordRecognition = { acertos2048: chordRec.filter((r) => r.acerto2048).length, acertos8192: chordRec.filter((r) => r.acerto8192).length, total: chordRec.length, linhas: chordRec };

// ── 5. Técnicas por trajetória de altura ──
const traj = (fn: (t: number) => number) => Array.from({ length: 60 }, (_, i) => ({ time: i * 0.01, midi: fn(i * 0.01), clarity: 0.9 }));
report.techniques = {
  bend_meio_tom: analyzePitchTrajectory(traj((t) => 64 + Math.min(1, t / 0.25))).detectedTechniques,
  slide_3_casas: analyzePitchTrajectory(traj((t) => 64 + Math.floor(Math.min(3, t / 0.06)))).detectedTechniques,
  vibrato_6Hz_30c: analyzePitchTrajectory(traj((t) => 64 + 0.3 * Math.sin(2 * Math.PI * 6 * t))).detectedTechniques,
  nota_estavel: analyzePitchTrajectory(traj(() => 64)).detectedTechniques,
};

// ── 6. Digitação: notas simultâneas (acorde) e alcance ──
const chordNotes = ['E2', 'B2', 'E3', 'G#3', 'B3', 'E4'].map((x) => ({ timestamp: 0, midi: n(x) })); // E maior aberto
const fr = optimizeFretSequence(chordNotes as never, 'guitar');
const sameString = fr.length !== new Set(fr.map((x) => x.stringNumber)).size;
const span = Math.max(...fr.filter((x) => x.fret > 0).map((x) => x.fret)) - Math.min(...fr.filter((x) => x.fret > 0).map((x) => x.fret));
report.fingering = { acordeEMaior: fr.map((x) => `${x.stringNumber}/${x.fret}`), duasNotasNaMesmaCorda: sameString, aberturaCasas: span };

// ── 7. Levada e dedilhado sem evidência ──
const noEvidence = resolveStrummingPattern('song_x', 'Garota de Ipanema', undefined, 120);
const anyTitle = resolveStrummingPattern('s', 'Música Nova', undefined, 100);
report.strumming = {
  semNotas_titulo_Ipanema: noEvidence ? { nome: noEvidence.name, proveniencia: noEvidence.provenance } : 'DESCONHECIDA (null)',
  semNotas_titulo_qualquer: anyTitle ? { nome: anyTitle.name, proveniencia: anyTitle.provenance } : 'DESCONHECIDA (null)',
  dedilhado_titulo_Angie: getSongFingerpickingPattern('s', 'Angie')?.name ?? null,
};

// ── 8. Prática guiada: avaliação de oitava ──
report.guidedPitch = { oitavaAcima: evaluateGuidedPitch(52, 0, 40).status, mesmaNota: evaluateGuidedPitch(40, 3, 40).status, semitom: evaluateGuidedPitch(41, 0, 40).status };

const out = process.argv[2];
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 1));
