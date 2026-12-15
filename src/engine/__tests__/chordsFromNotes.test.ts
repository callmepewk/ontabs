// Diretiva 011 — acordes identificados a partir das notas da tablatura.
import { describe, it, expect } from 'vitest';
import { identifyChordsFromNotes, bestChordForPitchClasses } from '../chordsFromNotes';
import { DEMO_SAMPLES } from '../../server/demoAccount';

const GUITAR = [40, 45, 50, 55, 59, 64];
const pcs = (...names: number[]) => { const w = new Array(12).fill(0); names.forEach((p) => (w[p] += 1)); return w; };

describe('acordes a partir das notas', () => {
  it('dedilhado C–G–Am–F da conta demo: identifica os 4 acordes, nos tempos certos, com as casas tocadas', () => {
    const built = DEMO_SAMPLES[0].build();
    const chords = identifyChordsFromNotes(built.notes, GUITAR, { bpm: DEMO_SAMPLES[0].bpm });
    expect(chords.map((c) => c.name)).toEqual(built.chords!.map((c) => c.name)); // C G Am F C G Am F
    chords.forEach((c, i) => expect(c.timestamp).toBeCloseTo(built.chords![i].timestamp, 2));
    expect(chords[0].frets).toEqual(['x', 3, 'x', 0, 1, 0]); // C: baixo na 5ª corda casa 3, cordas 3-2-1
    expect(chords[3].frets).toEqual([1, 'x', 'x', 2, 1, 1]); // F: baixo na 6ª corda casa 1
    chords.forEach((c) => expect(c.source).toBe('IDENTIFIED_FROM_NOTES'));
  });

  it('acorde em bloco (notas simultâneas) e power chord', () => {
    const block = [{ stringNumber: 6, fret: 0 }, { stringNumber: 5, fret: 2 }, { stringNumber: 4, fret: 2 }, { stringNumber: 3, fret: 0 }, { stringNumber: 2, fret: 0 }, { stringNumber: 1, fret: 0 }]
      .map((n) => ({ ...n, timestamp: 0, duration: 1.5 }));
    expect(identifyChordsFromNotes(block, GUITAR, { bpm: 80 }).map((c) => c.name)).toEqual(['Em']);
    const power = [{ stringNumber: 6, fret: 5, timestamp: 0, duration: 1 }, { stringNumber: 5, fret: 7, timestamp: 0, duration: 1 }];
    expect(identifyChordsFromNotes(power, GUITAR, { bpm: 120 }).map((c) => c.name)).toEqual(['A5']);
  });

  it('melodia de uma nota só ou notas soltas sem tríade: nenhum acorde inventado', () => {
    const melody = [0, 2, 4, 5].map((f, i) => ({ stringNumber: 3, fret: f, timestamp: i * 0.5, duration: 0.5 }));
    // G A B C: sem terça+tônica no baixo coerente → nada; uma nota só → nada
    expect(identifyChordsFromNotes([{ stringNumber: 1, fret: 0, timestamp: 0, duration: 2 }], GUITAR)).toEqual([]);
    expect(identifyChordsFromNotes(melody, GUITAR, { bpm: 60 }).length).toBeLessThanOrEqual(1);
    expect(bestChordForPitchClasses(pcs(0, 1, 2, 3, 4, 5), 0)).toBeNull(); // cluster cromático
  });

  it('baixo (4 cordas) só com tônicas: uma classe por compasso não vira acorde (nada é inventado)', () => {
    const bass = DEMO_SAMPLES[2].build();
    expect(identifyChordsFromNotes(bass.notes, [28, 33, 38, 43], { bpm: DEMO_SAMPLES[2].bpm })).toEqual([]);
  });

  it('linha de baixo da demo toca as tônicas certas de C–G–Am–F (corrige o Lá que estava em Mi)', () => {
    const tuning = [28, 33, 38, 43];
    const bass = DEMO_SAMPLES[2].build();
    const firstOfBar = bass.chords!.slice(0, 4).map((c) => bass.notes.find((n) => Math.abs(n.timestamp - c.timestamp) < 1e-3)!);
    expect(firstOfBar.map((n) => (tuning[4 - n.stringNumber!] + n.fret!) % 12)).toEqual([0, 7, 9, 5]);
  });

  it('riff melódico na pentatônica de Mi menor: qualquer leitura de harmonia fica em Mi', () => {
    const riff = DEMO_SAMPLES[1].build();
    const chords = identifyChordsFromNotes(riff.notes, GUITAR, { bpm: DEMO_SAMPLES[1].bpm });
    chords.forEach((c) => expect(c.name.startsWith('E')).toBe(true));
  });

  it('pausas e notas sem corda/casa são ignoradas', () => {
    expect(identifyChordsFromNotes([{ timestamp: 0, isRest: true }], GUITAR)).toEqual([]);
  });
});

describe('arpejo de uma nota por vez (como sai do conversor)', () => {
  it('C4–E4–G4–C5 em semínimas a 120 BPM, com C5 na mesma corda que G4: lê C no compasso inteiro', () => {
    const notes = [
      { stringNumber: 3, fret: 5, timestamp: 0, duration: 0.49 },
      { stringNumber: 2, fret: 5, timestamp: 0.5, duration: 0.49 },
      { stringNumber: 1, fret: 3, timestamp: 1.0, duration: 0.49 },
      { stringNumber: 1, fret: 8, timestamp: 1.5, duration: 0.49 },
    ];
    const chords = identifyChordsFromNotes(notes, GUITAR, { bpm: 120 });
    expect(chords.map((c) => c.name)).toEqual(['C']);
    expect(chords[0].timestamp).toBe(0);
  });
});
