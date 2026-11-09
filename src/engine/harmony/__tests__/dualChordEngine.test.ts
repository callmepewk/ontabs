// src/engine/harmony/__tests__/dualChordEngine.test.ts
import { describe, it, expect } from 'vitest';
import { resolveDualChord, simplifyChordSymbol, detectChordFromNotes } from '../dualChordEngine';

describe('ONTABS DUAL CHORD ENGINE (Tonal.js Integration)', () => {
  it('simplifica tétrades e acordes complexos para tríades fundamentais', () => {
    expect(simplifyChordSymbol('C#m7b5').symbol).toBe('C#dim');
    expect(simplifyChordSymbol('Dmaj7').symbol).toBe('D');
    expect(simplifyChordSymbol('F#m9').symbol).toBe('F#m');
    expect(simplifyChordSymbol('Bdim7').symbol).toBe('Bdim');
    expect(simplifyChordSymbol('G7#9').symbol).toBe('G7');
  });

  it('lida com slash chords preservando a harmonia base no modo simplificado', () => {
    const res = resolveDualChord('D/F#');
    expect(res.advanced.symbol).toBe('D/F#');
    expect(res.advanced.bassNote).toBe('F#');
    expect(res.simplified.symbol).toBe('D');
  });

  it('entrega visão dual completa para jazz e bossa nova (Cmaj9, Am11)', () => {
    const res = resolveDualChord('Cmaj9');
    expect(res.advanced.notes).toContain('B');
    expect(res.advanced.notes).toContain('D');
    expect(res.simplified.symbol).toBe('C');
    expect(res.simplified.triadNotes).toEqual(['C', 'E', 'G']);
  });

  it('detecta acorde polifônico a partir de notas MIDI', () => {
    // C4 (60), E4 (64), G4 (67) -> C maior
    const res = detectChordFromNotes([60, 64, 67]);
    expect(res.simplified.symbol).toBe('C');
    expect(res.advanced.root).toBe('C');
  });

  it('detecta acorde com 7ª a partir de alturas MIDI (A3, C4, E4, G4 -> Am7)', () => {
    const res = detectChordFromNotes([57, 60, 64, 67]);
    expect(res.simplified.symbol).toBe('Am');
    expect(res.advanced.symbol).toContain('Am');
  });
});
