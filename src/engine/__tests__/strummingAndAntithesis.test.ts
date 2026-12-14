// src/engine/__tests__/strummingAndAntithesis.test.ts
// Testes unitários do motor de Strumming, Dedução Cognitiva de Tonalidade (Krumhansl),
// Exportação Dual-Tier (Completo vs Simplificado) e Formatação Impressa.

import { describe, it, expect } from 'vitest';
import { detectKeyFromNotes } from '../keyDetection';
import {
  formatStrummingAscii,
  CANONICAL_STRUMMING_PATTERNS,
  CANONICAL_FINGERPICKING_PATTERNS,
  getSongStrummingPattern,
  getSongFingerpickingPattern,
} from '../strummingPattern';
import { exportToAsciiTab, exportToPrintableHtml } from '../tabExport';
import { Tab } from '@/types/domain';

describe('Cognitive Key Detection (Krumhansl-Schmuckler)', () => {
  it('detecta C maior a partir de notas da escala diatônica de C', () => {
    // Notas de C maior: C (60), D (62), E (64), F (65), G (67), A (69), B (71)
    const notes = [
      { midi: 60 }, { midi: 64 }, { midi: 67 }, // Triade C (pesos tônicos)
      { midi: 60 }, { midi: 64 }, { midi: 67 },
      { midi: 62 }, { midi: 65 }, { midi: 69 }, { midi: 71 },
    ];
    const res = detectKeyFromNotes(notes);
    expect(res.key).toBe('C');
    expect(res.mode).toBe('major');
    expect(res.confidence).toBeGreaterThan(0.3);
  });

  it('detecta F# menor (Summer Sun Neo-Soul)', () => {
    // Notas de F#m: F# (66), A (69), C# (73), E (76), B (71)
    const notes = [
      { midi: 66 }, { midi: 69 }, { midi: 73 },
      { midi: 66 }, { midi: 69 }, { midi: 73 },
      { midi: 76 }, { midi: 71 }, { midi: 66 },
    ];
    const res = detectKeyFromNotes(notes);
    expect(res.key).toBe('F#m');
    expect(res.mode).toBe('minor');
  });

  it('detecta G maior (Pixinguinha Carinhoso / Folk)', () => {
    // G (67), B (71), D (74), F# (66), A (69), C (72), E (76)
    const notes = [
      { midi: 67 }, { midi: 71 }, { midi: 74 },
      { midi: 67 }, { midi: 71 }, { midi: 74 },
      { midi: 66 }, { midi: 69 }, { midi: 72 }, { midi: 76 },
    ];
    const res = detectKeyFromNotes(notes);
    expect(res.key).toBe('G');
    expect(res.mode).toBe('major');
  });
});

describe('Strumming Pattern & Fingerpicking Engine', () => {
  it('fornece padrões canônicos completos com levadas rítmicas autênticas', () => {
    expect(CANONICAL_STRUMMING_PATTERNS['bossa_nova_standard']).toBeDefined();
    expect(CANONICAL_STRUMMING_PATTERNS['rock_drive_8ths']).toBeDefined();
    expect(CANONICAL_STRUMMING_PATTERNS['folk_ballad_16ths']).toBeDefined();
    expect(CANONICAL_STRUMMING_PATTERNS['neo_soul_groove']).toBeDefined();
    expect(CANONICAL_STRUMMING_PATTERNS['samba_rock_groove']).toBeDefined();
  });

  it('fornece dedilhados canônicos P-I-M-A para violão clássico e choro', () => {
    const choro = CANONICAL_FINGERPICKING_PATTERNS['choro_arpeggio'];
    expect(choro).toBeDefined();
    expect(choro.attacks.length).toBeGreaterThanOrEqual(6);
    // Primeiro ataque é o polegar no bordão
    expect(choro?.attacks?.[0]?.finger?.toUpperCase()).toBe('P');
    expect(choro?.attacks?.[0]?.isThumbBass).toBe(true);
    expect(choro?.attacks?.[0]?.stringNumber).toBe(5);
  });

  it('formata o grid de Strumming no padrão ASCII do Ultimate Guitar com batidas e acentos', () => {
    const bossa = CANONICAL_STRUMMING_PATTERNS['bossa_nova_standard'];
    const ascii = formatStrummingAscii(bossa);

    expect(ascii).toContain('PADRÃO DE LEVADA / STRUMMING PATTERN');
    expect(ascii).toContain('Tempos:');
    expect(ascii).toContain('Palhetada:');
    expect(ascii).toContain('Acentuação:');
    expect(ascii).toContain('Legenda: ↓ = Batida para Baixo');
    expect(ascii).toContain('x = Nota Abafada (Mute)');
  });

  it('deduz corretamente o padrão rítmico a partir do estilo ou título da música', () => {
    const bossaDeduce = getSongStrummingPattern('song-1', 'Garota de Ipanema');
    expect(bossaDeduce.id).toBe('bossa_nova_standard');

    const rockDeduce = getSongStrummingPattern('song-2', 'Satisfaction (I Can\'t Get No)');
    expect(rockDeduce.id).toBe('rock_drive_8ths');

    const soulDeduce = getSongStrummingPattern('song-3', 'Summer Sun');
    expect(soulDeduce.id).toBe('neo_soul_groove');
  });

  // Diretiva 007 §5: dedilhado nunca é escolhido pelo título (antes: "Carinhoso" → choro_arpeggio)
  it('não atribui dedilhado pelo título da música', () => {
    expect(getSongFingerpickingPattern('song-4', 'Carinhoso')).toBeNull();
    expect(getSongFingerpickingPattern('s', 'Angie')).toBeNull();
  });
});

describe('Tab Export Two Tiers & HTML/PDF', () => {
  const sampleTab: Tab = {
    id: 'test-tab-1',
    songId: 'song-test',
    instrument: 'guitar',
    title: 'Garota de Ipanema',
    artist: 'Tom Jobim',
    tuning: ['E', 'A', 'D', 'G', 'B', 'E'],
    bpm: 126,
    durationSeconds: 16,
    difficulty: 'medium',
    sections: [],
    notes: [
      { timestamp: 0.0, stringNumber: 6, fret: 1, duration: 0.5 },
      { timestamp: 0.0, stringNumber: 4, fret: 2, duration: 0.5 },
      { timestamp: 0.0, stringNumber: 3, fret: 2, duration: 0.5 },
      { timestamp: 0.0, stringNumber: 2, fret: 1, duration: 0.5 },
      // Notas secundárias
      { timestamp: 0.5, stringNumber: 1, fret: 0, duration: 0.25 },
      { timestamp: 1.0, stringNumber: 2, fret: 3, duration: 0.25 },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    source: 'manual',
  };

  it('exporta versão completa; sem acordes suficientes NÃO grava levada inventada (Diretiva 007)', () => {
    const fullAscii = exportToAsciiTab(sampleTab, { includeStrumming: true, simplified: false });
    expect(fullAscii).toContain('ON TABS — TABLATURA MUSICAL PROFISSIONAL (VERSÃO COMPLETA)');
    expect(fullAscii).toContain('Garota de Ipanema');
    expect(fullAscii).toContain('Tom Jobim');
    // antes: o título "Ipanema" colocava a "Bossa Nova João Gilberto" no arquivo, sem base nas notas
    expect(fullAscii).not.toContain('PADRÃO DE LEVADA');
    expect(fullAscii).not.toContain('Bossa Nova');
    // com acordes repetidos em colcheias, a levada MEDIDA entra no arquivo
    const strummed = { ...sampleTab, notes: Array.from({ length: 4 * 8 }, (_, k) => k).flatMap((k) =>
      [6, 5, 4, 3, 2, 1].map((str) => ({ timestamp: k * (60 / 126) / 2, stringNumber: str, fret: 0 }))) };
    expect(exportToAsciiTab(strummed, { includeStrumming: true })).toContain('PADRÃO DE LEVADA / STRUMMING PATTERN');
    expect(fullAscii).toContain('E4 |');
    expect(fullAscii).toContain('E2 |');
  });

  it('exporta versão simplificada filtrando micro-subdivisões para iniciantes', () => {
    const simAscii = exportToAsciiTab(sampleTab, { includeStrumming: true, simplified: true });
    expect(simAscii).toContain('ON TABS — TABLATURA MUSICAL PROFISSIONAL (VERSÃO SIMPLIFICADA)');
    expect(simAscii).toContain('Nota: Versão simplificada para estudo e prática');
  });

  it('gera HTML otimizado para impressão e diálogo de PDF (@media print)', () => {
    const html = exportToPrintableHtml(sampleTab, { includeStrumming: true, simplified: false });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('@media print');
    expect(html).toContain('Garota de Ipanema');
    expect(html).toContain('Tom Jobim');
    expect(html).not.toContain('PADRÃO DE LEVADA'); // Diretiva 007: sem evidência, sem levada
    expect(html).toContain('window.print()');
  });
});
