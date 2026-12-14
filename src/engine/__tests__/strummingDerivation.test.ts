// Jornada B (Diretiva 004): a levada deve vir das notas, não do título.
import { describe, it, expect } from 'vitest';
import { deriveStrummingPatternFromNotes, resolveStrummingPattern, getSongStrummingPattern } from '../strummingPattern';

const BPM = 100;
const SIXTEENTH = 60 / BPM / 4;
/** Gera 4 compassos de um acorde de 6 cordas atacado nas posições de semicolcheia dadas. */
function strumTab(slots: number[], bars = 4) {
  const notes: { timestamp: number; stringNumber: number }[] = [];
  for (let b = 0; b < bars; b++) for (const s of slots) for (let str = 1; str <= 6; str++) notes.push({ timestamp: (b * 16 + s) * SIXTEENTH, stringNumber: str });
  return notes;
}

describe('Levada derivada das notas', () => {
  it('padrão em colcheias (1, 2, 2&, 3&, 4, 4&) é reconstruído posição a posição', () => {
    // posições de semicolcheia: 1=0, 2=4, 2&=6, 3&=10, 4=12, 4&=14
    const slots = [0, 4, 6, 10, 12, 14];
    const p = deriveStrummingPatternFromNotes(strumTab(slots), BPM)!;
    expect(p.provenance).toBe('DERIVED_FROM_NOTES');
    expect(p.strokes.filter((s) => s.direction !== 'rest').map((s) => s.subdivisionIndex)).toEqual(slots);
    expect(p.subdivisionType).toBe('8th');
    expect(p.confidence).toBe(1);
    // em colcheias, o & é golpe para CIMA (achado adversarial: antes saía D . D D . D D D)
    const dir = Object.fromEntries(p.strokes.filter((s) => s.direction !== 'rest').map((s) => [s.subdivisionIndex, s.direction]));
    expect(dir).toEqual({ 0: 'down', 4: 'down', 6: 'up', 10: 'up', 12: 'down', 14: 'up' });
  });

  it('semicolcheias fracas viram golpes para cima (movimento pendular)', () => {
    const p = deriveStrummingPatternFromNotes(strumTab([0, 3, 8, 11]), BPM)!;
    const dir = Object.fromEntries(p.strokes.filter((s) => s.direction !== 'rest').map((s) => [s.subdivisionIndex, s.direction]));
    expect(dir).toEqual({ 0: 'down', 3: 'up', 8: 'down', 11: 'up' });
    expect(p.subdivisionType).toBe('16th');
  });

  it('linha melódica (uma nota por vez) não tem levada: retorna null em vez de inventar', () => {
    const scale = Array.from({ length: 16 }, (_, i) => ({ timestamp: i * 0.3, stringNumber: 6 - (i % 4) }));
    expect(deriveStrummingPatternFromNotes(scale, BPM)).toBeNull();
  });

  // Diretiva 007 §5/§7: antes caía no preset de gênero escolhido pelo título; agora é desconhecida
  it('resolve: sem base nas notas, a levada é DESCONHECIDA (null), nunca um preset por título', () => {
    expect(resolveStrummingPattern('x', 'Garota de Ipanema', [], BPM)).toBeNull();
    expect(resolveStrummingPattern('x', 'qualquer', undefined, BPM)).toBeNull();
    // o catálogo de presets continua existindo só para o acompanhamento do Play, sempre rotulado
    expect(getSongStrummingPattern('x', 'qualquer').provenance).toBe('GENRE_PRESET');
  });

  it('padrão irregular: posições presentes em menos da metade dos compassos ficam de fora e a confiança cai', () => {
    const notes = [...strumTab([0, 8], 4), ...strumTab([6], 1)];
    const p = deriveStrummingPatternFromNotes(notes, BPM)!;
    expect(p.strokes.filter((s) => s.direction !== 'rest').map((s) => s.subdivisionIndex)).toEqual([0, 8]);
    expect(p.confidence!).toBeLessThan(1);
  });
});
