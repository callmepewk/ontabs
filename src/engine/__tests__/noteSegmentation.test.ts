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

// ── Red Team D011 (F-01/F-02): baixo a 44,1 kHz, acordes batidos e arpejo com cordas soando ──────────────
import { transcribe } from '../noteSegmentation';
const hzM = (m: number) => 440 * 2 ** ((m - 69) / 12);
function render(sr: number, seconds: number, events: { m: number; t: number; dur: number; decay: number; amp: number }[]): Float32Array {
  const x = new Float32Array(Math.round(seconds * sr));
  for (const e of events) {
    const s0 = Math.round(e.t * sr);
    for (let i = 0; i < e.dur * sr && s0 + i < x.length; i++) {
      const t = i / sr;
      const env = Math.min(1, i / 60) * Math.exp(-t * e.decay);
      let v = 0;
      [1, 0.5, 0.3, 0.2].forEach((a, k) => (v += a * Math.sin(2 * Math.PI * hzM(e.m) * (k + 1) * t)));
      x[s0 + i] += e.amp * env * v;
    }
  }
  return x;
}

describe('transcrição: casos do Red Team', () => {
  for (const sr of [22050, 44100, 48000]) {
    it(`baixo E1 e A1 sustentados com harmônicos a ${sr} Hz: exatamente 2 notas (antes: 15–26 cada)`, () => {
      const x = render(sr, 3.4, [{ m: 28, t: 0.1, dur: 1.5, decay: 1, amp: 0.3 }, { m: 33, t: 1.7, dur: 1.5, decay: 1, amp: 0.3 }]);
      const r = transcribe(x, sr, { minFrequency: 38, maxMidi: 67 });
      expect(r.notes.map((n) => n.midi)).toEqual([28, 33]);
    });
  }

  it('acordes batidos (C, Am, G): nenhuma nota inventada; vira cifra lida do áudio e o trecho é contado como polifônico', () => {
    const strum = (t0: number, ms: number[]) => ms.map((m, j) => ({ m, t: t0 + j * 0.015, dur: 1.9, decay: 1.5, amp: 0.12 }));
    const x = render(44100, 6.2, [...strum(0.1, [48, 52, 55, 60, 64]), ...strum(2.1, [45, 52, 57, 60, 64]), ...strum(4.1, [43, 47, 50, 55, 59, 67])]);
    const r = transcribe(x, 44100);
    expect(r.notes).toEqual([]);
    expect(r.chords.map((c) => c.name)).toEqual(['C', 'Am', 'G']);
    expect(r.polyphonicSegments).toBeGreaterThanOrEqual(3);
  });

  it('arpejo com as cordas soando por cima ("let ring"): as 7 notas tocadas, sem subharmônico inventado', () => {
    const x = render(44100, 3.6, [48, 52, 55, 60, 64, 55, 52].map((m, j) => ({ m, t: 0.1 + j * 0.35, dur: 2, decay: 2, amp: 0.2 })));
    expect(transcribe(x, 44100).notes.map((n) => n.midi)).toEqual([48, 52, 55, 60, 64, 55, 52]);
  });

  it('silêncio: nenhum ataque, nenhuma nota, nenhum acorde', () => {
    const r = transcribe(new Float32Array(44100 * 2), 44100);
    expect(r).toEqual({ notes: [], chords: [], polyphonicSegments: 0, onsets: 0 });
  });
});

// ── Red Team D011 rodada 2 (N-01/N-02/N-03): timbre Karplus-Strong, notas repetidas, linhas de baixo, acordes abertos ──
function ks(sr: number, seconds: number, events: { m: number; t: number; d: number }[], seed = 1): Float32Array {
  const x = new Float32Array(Math.round(seconds * sr));
  let s0 = seed;
  const rnd = () => { s0 = (s0 * 1103515245 + 12345) & 0x7fffffff; return s0 / 0x7fffffff; };
  for (const e of events) {
    const n = Math.round(e.d * sr); const start = Math.round(e.t * sr);
    const N = Math.max(2, Math.round(sr / hzM(e.m))); const buf = new Float32Array(N);
    for (let i = 0; i < N; i++) buf[i] = rnd() * 2 - 1;
    let idx = 0;
    for (let i = 0; i < n && start + i < x.length; i++) {
      const a = buf[idx]; const b = buf[(idx + 1) % N];
      buf[idx] = 0.996 * 0.5 * (a + b); idx = (idx + 1) % N;
      x[start + i] += 0.3 * a * (i > n - 300 ? (n - i) / 300 : 1);
    }
  }
  return x;
}
const BASS = { minFrequency: 38, maxMidi: 67 };
describe('transcrição: casos do Red Team, rodada 2', () => {
  for (const sr of [22050, 44100, 48000]) {
    it(`mesma nota re-palhetada 8× (baixo E1 e guitarra E2) a ${sr} Hz: 8 notas, nenhuma inventada`, () => {
      const e1 = transcribe(ks(sr, 2.3, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ m: 28, t: 0.1 + i * 0.25, d: 0.25 }))), sr, BASS).notes.map((n) => n.midi);
      const e2 = transcribe(ks(sr, 2.3, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ m: 40, t: 0.1 + i * 0.25, d: 0.25 }))), sr).notes.map((n) => n.midi);
      expect(e1).toEqual(new Array(8).fill(28));
      expect(e2).toEqual(new Array(8).fill(40));
    });
    it(`linha de baixo e riff com timbre de corda a ${sr} Hz: notas certas, sem harmônico no lugar da nota`, () => {
      const line = [28, 28, 31, 33, 35, 33, 31, 28];
      expect(transcribe(ks(sr, 2.7, line.map((m, i) => ({ m, t: 0.1 + i * 0.3, d: 0.3 }))), sr, BASS).notes.map((n) => n.midi)).toEqual(line);
      const riff = [40, 40, 43, 45, 40, 40, 50, 49];
      expect(transcribe(ks(sr, 2.3, riff.map((m, i) => ({ m, t: 0.1 + i * 0.25, d: 0.25 }))), sr).notes.map((n) => n.midi)).toEqual(riff);
    });
    it(`acordes abertos e tríades a ${sr} Hz: nenhuma nota grave inexistente; vira cifra`, () => {
      const strumKs = (ms: number[]) => ks(sr, 2.1, ms.map((m, j) => ({ m, t: 0.1 + j * 0.012, d: 1.8 })));
      const d = transcribe(strumKs([50, 57, 62, 66]), sr);
      expect(d.notes).toEqual([]);
      expect(d.chords.map((c) => c.name)).toEqual(['D']);
      const block = (ms: number[]) => render(sr, 2.1, ms.map((m) => ({ m, t: 0.1, dur: 1.8, decay: 1.5, amp: 0.12 })));
      for (const [ms, name] of [[[60, 64, 67], 'C'], [[62, 66, 69], 'D'], [[60, 64], 'C']] as [number[], string][]) {
        const r = transcribe(block(ms), sr);
        expect(r.notes, ms.join(',')).toEqual([]);
        expect(r.chords.map((c) => c.name), ms.join(',')).toEqual([name]);
      }
    });
  }
  it('power chord A2+E3: cifra A5 (antes: Asus2 por causa do harmônico do E3)', () => {
    const r = transcribe(render(44100, 2.3, [{ m: 45, t: 0.1, dur: 2, decay: 1.5, amp: 0.3 }, { m: 52, t: 0.1, dur: 2, decay: 1.5, amp: 0.3 }]), 44100);
    expect(r.chords.map((c) => c.name)).toEqual(['A5']);
  });
  it('legato (hammer-on, 150 ms/nota, sem ataque): as notas aparecem em ordem e nada é inventado', () => {
    const sr = 22050; const ms = [60, 62, 64, 65, 67, 69, 71, 72];
    const x = new Float32Array(Math.round(1.5 * sr)); let ph = 0;
    for (let i = Math.round(0.1 * sr); i < x.length; i++) {
      const t = i / sr; const k = Math.min(7, Math.floor((t - 0.1) / 0.15));
      ph += (2 * Math.PI * hzM(ms[k])) / sr;
      x[i] = 0.3 * Math.min(1, (i - 0.1 * sr) / 60) * Math.exp(-(t - 0.1) * 0.8) * (Math.sin(ph) + 0.4 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph));
    }
    const got = transcribe(x, sr).notes.map((n) => n.midi);
    expect(got.length).toBeGreaterThanOrEqual(6);
    got.forEach((m) => expect(ms).toContain(m));
    expect([...got].sort((a, b) => a - b)).toEqual(got);
  });
});
