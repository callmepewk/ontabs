// Diretiva 011 — conversão: uma nota por ataque (antes: uma nota por meio tempo da grade).
import { describe, it, expect } from 'vitest';
import { segmentNotes, detectOnsets } from '../noteSegmentation';

const SR = 22050;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** "corda dedilhada": ataque de 5 ms e decaimento exponencial, com 2º e 3º harmônicos */
function pluck(midi: number, seconds: number, decay = 3, amp = 0.5): Float32Array {
  const n = Math.round(seconds * SR);
  const out = new Float32Array(n);
  const f = hz(midi);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.min(1, i / (0.005 * SR)) * Math.exp(-t * decay);
    out[i] = amp * env * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t) + 0.2 * Math.sin(6 * Math.PI * f * t));
  }
  return out;
}
const concat = (...parts: Float32Array[]) => { const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const silence = (s: number) => new Float32Array(Math.round(s * SR));

describe('segmentação de notas por ataque', () => {
  it('arpejo C4–E4–G4–C5 (0,5 s cada): exatamente 4 notas, alturas e ataques certos (antes: 8 notas)', () => {
    const notes = segmentNotes(concat(pluck(60, 0.5), pluck(64, 0.5), pluck(67, 0.5), pluck(72, 0.5)), SR);
    expect(notes.map((n) => n.midi)).toEqual([60, 64, 67, 72]);
    notes.forEach((n, i) => {
      expect(Math.abs(n.timestamp - i * 0.5)).toBeLessThan(0.05);
      expect(n.duration).toBeGreaterThan(0.3);
    });
  });

  it('nota sustentada de 2 s vira UMA nota com ~2 s (antes: uma por meio tempo)', () => {
    const notes = segmentNotes(pluck(57, 2, 1), SR);
    expect(notes).toHaveLength(1);
    expect(notes[0].midi).toBe(57);
    expect(notes[0].duration).toBeGreaterThan(1.5);
  });

  it('a mesma nota atacada duas vezes são duas notas', () => {
    const notes = segmentNotes(concat(pluck(55, 0.4), pluck(55, 0.4)), SR);
    expect(notes.map((n) => n.midi)).toEqual([55, 55]);
  });

  it('pausas não viram notas; o ataque depois do silêncio fica no lugar certo', () => {
    const notes = segmentNotes(concat(silence(0.3), pluck(62, 0.5), silence(0.6), pluck(65, 0.5)), SR);
    expect(notes.map((n) => n.midi)).toEqual([62, 65]);
    expect(Math.abs(notes[0].timestamp - 0.3)).toBeLessThan(0.05);
    expect(Math.abs(notes[1].timestamp - 1.4)).toBeLessThan(0.05);
  });

  it('silêncio e ruído baixo: nenhuma nota', () => {
    expect(segmentNotes(silence(1), SR)).toEqual([]);
    const noise = new Float32Array(SR).map(() => (Math.random() - 0.5) * 0.002);
    expect(segmentNotes(noise, SR)).toEqual([]);
    expect(detectOnsets(silence(1), SR)).toEqual([]);
  });

  it('legato (muda a altura sem novo ataque, ex.: hammer-on/slide) abre nota nova', () => {
    const n = Math.round(1.2 * SR);
    const out = new Float32Array(n);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const f = i < n / 2 ? hz(64) : hz(66);
      phase += (2 * Math.PI * f) / SR;
      out[i] = 0.4 * Math.min(1, i / 100) * Math.sin(phase);
    }
    const notes = segmentNotes(out, SR);
    expect(notes.map((x) => x.midi)).toEqual([64, 66]);
    expect(Math.abs(notes[1].timestamp - 0.6)).toBeLessThan(0.2);
  });

  it('baixo: E1 e A1 graves são reconhecidos', () => {
    const notes = segmentNotes(concat(pluck(28, 0.6, 2), pluck(33, 0.6, 2)), SR, { minFrequency: 38 });
    expect(notes.map((n) => n.midi)).toEqual([28, 33]);
  });
});
