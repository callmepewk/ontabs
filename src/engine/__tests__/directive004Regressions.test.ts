// Regressões da Diretiva 004 (auditoria adversarial sobre o estado local).
import { describe, it, expect } from 'vitest';
import { evaluateGuidedPitch, analyzeActiveListenerAudioFrame } from '../activeListener';
import { extractFrameNotes } from '../audioAnalysis';
import { optimizeFretSequence, optimizeFretSequenceGlobal } from '../fretOptimization';
import { LocalNeuralStemSeparationProvider } from '../stemSeparation';

/** Corda dedilhada simples (Karplus-Strong inteiro) com seed fixa, só para teste. */
function pluck(freq: number, sr = 44100, seconds = 0.6): Float32Array {
  const n = Math.floor(sr * seconds);
  const out = new Float32Array(n);
  const N = Math.round(sr / freq);
  const buf = new Float32Array(N);
  let seed = 12345;
  for (let i = 0; i < N; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; buf[i] = (seed / 0x7fffffff) * 2 - 1; }
  let idx = 0;
  for (let i = 0; i < n; i++) {
    const a = buf[idx];
    const b = buf[(idx + 1) % N];
    out[i] = a;
    buf[idx] = 0.996 * 0.5 * (a + b);
    idx = (idx + 1) % N;
  }
  return out;
}

describe('Prática guiada: altura com oitava (antes: oitava errada = "perfeita")', () => {
  it('mesma nota e oitava, dentro de ±12¢ → MATCH', () => {
    expect(evaluateGuidedPitch(45, 5, 45).status).toBe('MATCH');
  });
  it('mesma classe de altura uma oitava acima → WRONG_OCTAVE', () => {
    expect(evaluateGuidedPitch(57, 0, 45)).toEqual({ status: 'WRONG_OCTAVE', octaveOffset: 1 });
  });
  it('nota certa, desafinada → FLAT / SHARP', () => {
    expect(evaluateGuidedPitch(45, -20, 45).status).toBe('FLAT');
    expect(evaluateGuidedPitch(45, 20, 45).status).toBe('SHARP');
  });
  it('nota diferente → WRONG_NOTE', () => {
    expect(evaluateGuidedPitch(46, 0, 45).status).toBe('WRONG_NOTE');
  });
});

describe('Faixa de f0 configurável (baixo elétrico)', () => {
  const e1 = 41.2034;
  const frame = pluck(e1).subarray(4410, 4410 + 4096);
  it('GAP: com o padrão de 70 Hz, E1 (41,2 Hz) não é reconhecido como MIDI 28', () => {
    expect(extractFrameNotes(frame, 44100, { strategy: 'monophonic' }).notes[0]?.midi).not.toBe(28);
  });
  it('com minFrequency 38 Hz, E1 é reconhecido', () => {
    const r = analyzeActiveListenerAudioFrame(frame, 44100, { mode: 'tuner', minFrequency: 38, maxFrequency: 420 });
    expect(r.tuner?.midi).toBe(28);
  });
});

describe('Otimizador de digitação respeita a afinação', () => {
  const dropD = ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'];
  it('Drop D: D2 = 6ª corda solta (antes o parâmetro de afinação era ignorado)', () => {
    expect(optimizeFretSequence([{ timestamp: 0, midi: 38 }], 'guitar', dropD)[0]).toMatchObject({ stringNumber: 6, fret: 0 });
    expect(optimizeFretSequenceGlobal([{ timestamp: 0, midi: 38 }], 'guitar', dropD).path[0]).toMatchObject({ stringNumber: 6, fret: 0 });
  });
  it('afinação padrão: D2 está fora da extensão (nenhuma casa inventada)', () => {
    expect(optimizeFretSequence([{ timestamp: 0, midi: 38 }], 'guitar')).toHaveLength(0);
  });
});

describe('Segurança da separação de stems', () => {
  it('caminho inexistente/traversal é rejeitado com FAIL mesmo sem o runtime Python', async () => {
    const res = await new LocalNeuralStemSeparationProvider().separateStems('Z:/nonexistent/traversal/../../evil.wav');
    expect(res.status).toBe('FAIL');
  });
});
