// Diretiva 006 §6 — custo de execução MEDIDO dos motores locais (tempo, CPU, memória).
// NÃO mede acurácia musical (isso exige ground truth externo licenciado). Áudio: sinal sintético
// determinístico (soma de parciais + ruído com semente), apenas como carga de trabalho.
import os from 'node:os';
import fs from 'node:fs';
import { computeEnvelopeAndFlux, estimateBpmFromFlux, extractFrameNotes } from '../../src/engine/audioAnalysis';
import { optimizeFretSequence, optimizeFretSequenceGlobal } from '../../src/engine/fretOptimization';
import { exportTabToMusicXml, parseMusicXml } from '../../src/engine/musicXmlCodec';
import { exportToMidi } from '../../src/engine/tabExport';
import { parseMidi, midiToTab } from '../../src/engine/midiImport';

const SR = 44100;
function synth(seconds: number): Float32Array {
  const n = Math.round(seconds * SR); const out = new Float32Array(n);
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  const freqs = [82.41, 110, 146.83, 196, 246.94, 329.63];
  for (let i = 0; i < n; i++) {
    const t = i / SR; const f = freqs[Math.floor(t * 2) % 6]; const env = Math.exp(-((t * 2) % 1) * 3);
    out[i] = env * (0.5 * Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t) + 0.12 * Math.sin(6 * Math.PI * f * t)) + 0.01 * rnd();
  }
  return out;
}
function measure<T>(label: string, runs: number, fn: () => T) {
  fn(); // aquecimento (JIT)
  const times: number[] = []; const cpu: number[] = []; let heapPeak = 0;
  for (let r = 0; r < runs; r++) {
    global.gc?.();
    const h0 = process.memoryUsage().heapUsed; const c0 = process.cpuUsage(); const t0 = performance.now();
    fn();
    const dt = performance.now() - t0; const c = process.cpuUsage(c0);
    times.push(dt); cpu.push((c.user + c.system) / 1000);
    heapPeak = Math.max(heapPeak, process.memoryUsage().heapUsed - h0);
  }
  times.sort((a, b) => a - b); cpu.sort((a, b) => a - b);
  return { label, runs, medianMs: +times[Math.floor(runs / 2)].toFixed(2), p90Ms: +times[Math.floor(runs * 0.9)].toFixed(2), medianCpuMs: +cpu[Math.floor(runs / 2)].toFixed(2), heapDeltaMaxMB: +(heapPeak / 1048576).toFixed(2) };
}

const audio60 = synth(60);
const results: unknown[] = [];
const env = computeEnvelopeAndFlux(audio60, SR);
results.push(measure('envelope+flux, 60 s de áudio 44,1 kHz', 7, () => computeEnvelopeAndFlux(audio60, SR)));
results.push(measure('BPM a partir do fluxo (60 s)', 7, () => estimateBpmFromFlux(env.flux, env.fps)));
const hop = 2048; const frames = Math.floor((audio60.length - 4096) / hop);
results.push(measure(`detecção de altura quadro a quadro, 60 s (${frames} quadros de 4096, salto 2048)`, 3, () => {
  for (let i = 0; i < frames; i++) extractFrameNotes(audio60.subarray(i * hop, i * hop + 4096), SR);
}));
const melodic = Array.from({ length: 500 }, (_, i) => ({ midi: 40 + ((i * 7) % 36), timestamp: i * 0.25 }));
results.push(measure('otimização de digitação gulosa, 500 notas', 7, () => optimizeFretSequence(melodic as never, 'guitar')));
results.push(measure('otimização de digitação global (Viterbi), 500 notas', 5, () => optimizeFretSequenceGlobal(melodic as never, 'guitar')));
const bigTab: any = { id: 'b', title: 'bench', artist: 'x', instrument: 'guitar', tuning: ['E2','A2','D3','G3','B3','E4'], bpm: 120, durationSeconds: 500, difficulty: 'easy', sections: [], createdAt: '', updatedAt: '', source: 'manual',
  notes: Array.from({ length: 2000 }, (_, i) => ({ timestamp: i * 0.25, stringNumber: 1 + (i % 6), fret: i % 13, duration: 0.25 })) };
const xml = exportTabToMusicXml(bigTab);
results.push(measure('MusicXML exportar, 2000 notas', 7, () => exportTabToMusicXml(bigTab)));
results.push(measure(`MusicXML importar, 2000 notas (${(xml.length / 1024).toFixed(0)} KB)`, 7, () => parseMusicXml(xml, { id: 'x' })));
const mid = exportToMidi(bigTab);
results.push(measure('MIDI exportar + importar, 2000 notas', 7, () => midiToTab(parseMidi(exportToMidi(bigTab)), { id: 'm', instrument: 'guitar' } as never)));
void mid;

const report = {
  measuredAt: new Date().toISOString(),
  environment: { kind: 'CLOUD LINUX CONTAINER (não é o Windows do usuário)', node: process.version, cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model, totalMemGB: +(os.totalmem() / 1073741824).toFixed(1) },
  rssMBAtEnd: +(process.memoryUsage().rss / 1048576).toFixed(1),
  realtimeFactorPitchTracking: undefined as number | undefined,
  results,
  limits: 'Tempo de parede no container; varia com hardware. Nada aqui mede acerto musical.',
};
const pitch = (results[2] as { medianMs: number }).medianMs;
report.realtimeFactorPitchTracking = +(60000 / pitch).toFixed(1);
const out = process.argv[2];
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
