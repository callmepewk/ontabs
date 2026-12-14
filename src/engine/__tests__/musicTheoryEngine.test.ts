import { describe, it, expect } from 'vitest';
import {
  generateScaleNotes,
  buildHarmonicField,
  constructChordFromIntervals,
} from '../musicTheoryEngine';

describe('Music Theory & Frequency Engine (Phase 2)', () => {
  it('generates accurate major, minor, and modal scales', () => {
    expect(generateScaleNotes('C', 'major')).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
    expect(generateScaleNotes('A', 'natural_minor')).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(generateScaleNotes('D', 'dorian')).toEqual(['D', 'E', 'F', 'G', 'A', 'B', 'C']);
    expect(generateScaleNotes('A', 'blues')).toEqual(['A', 'C', 'D', 'D#', 'E', 'G']);
  });

  it('builds complete harmonic fields with functions, tensions, and cadences', () => {
    const field = buildHarmonicField('C', 'major');
    expect(field.degrees).toHaveLength(7);
    expect(field.degrees[0].triadSymbol).toBe('C');
    expect(field.degrees[0].seventhSymbol).toBe('Cmaj7');
    expect(field.degrees[0].harmonicFunction).toBe('Tonic');
    expect(field.degrees[1].seventhSymbol).toBe('Dm7');
    expect(field.degrees[4].seventhSymbol).toBe('G7');
    expect(field.degrees[4].harmonicFunction).toBe('Dominant');
    expect(field.degrees[6].seventhSymbol).toBe('Bm7b5');
    expect(field.commonCadences[1].chords).toEqual(['Dm7', 'G7', 'Cmaj7']);
  });

  it('constructs chords with inversions, harmonic series, and custom A4 reference', () => {
    const cMajRoot = constructChordFromIntervals('C', 'maj', undefined, 0, 4, 440);
    expect(cMajRoot.symbol).toBe('C');
    expect(cMajRoot.notes.map((n) => n.noteName)).toEqual(['C', 'E', 'G']);
    expect(cMajRoot.notes[0].harmonicsHz).toHaveLength(5);

    const cMajFirstInv = constructChordFromIntervals('C', 'maj', undefined, 1, 4, 440);
    expect(cMajFirstInv.symbol).toBe('C/E');
    expect(cMajFirstInv.notes[0].noteName).toBe('E');

    const a440 = constructChordFromIntervals('A', 'maj', undefined, 0, 4, 440);
    const a432 = constructChordFromIntervals('A', 'maj', undefined, 0, 4, 432);
    expect(a440.notes[0].fundamentalHz).toBeCloseTo(440, 2);
    expect(a432.notes[0].fundamentalHz).toBeCloseTo(432, 2);
  });
});
