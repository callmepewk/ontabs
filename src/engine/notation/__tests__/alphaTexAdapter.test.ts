// src/engine/notation/__tests__/alphaTexAdapter.test.ts
import { describe, it, expect } from 'vitest';
import { tabToAlphaTex } from '../alphaTexAdapter';
import { Tab } from '@/types/domain';
import * as alphaTab from '@coderline/alphatab';

describe('AlphaTexAdapter - AlphaTab Notation Exporter', () => {
  it('gera AlphaTex válido para uma tablatura básica e o AlphaTexImporter compila sem erro', () => {
    const mockTab: Tab = {
      id: 'canon_test',
      title: 'Canon Rock',
      artist: 'JerryC',
      instrument: 'guitar',
      tuning: ['E', 'B', 'G', 'D', 'A', 'E'],
      bpm: 120,
      durationSeconds: 8,
      difficulty: 'expert',
      sections: [],
      notes: [
        { timestamp: 0.0, stringNumber: 6, fret: 0, duration: 0.5 },
        { timestamp: 0.5, stringNumber: 5, fret: 2, duration: 0.5 },
        { timestamp: 1.0, stringNumber: 4, fret: 2, duration: 0.5 },
        { timestamp: 1.5, stringNumber: 3, fret: 1, duration: 0.5 },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'manual',
    };

    const tex = tabToAlphaTex(mockTab);

    expect(tex).toContain('\\title "Canon Rock"');
    expect(tex).toContain('\\tempo 120');
    expect(tex).toContain('\\ts 4 4');
    expect(tex).toContain('0.6');
    expect(tex).toContain('2.5');

    // Validação formal com o parser oficial do AlphaTab
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, new alphaTab.Settings());
    const score = importer.readScore();

    expect(score).toBeDefined();
    expect(score.tracks.length).toBeGreaterThanOrEqual(1);
    expect(score.masterBars.length).toBeGreaterThanOrEqual(1);
  });

  it('suporta técnicas de guitarra (hammer-on, slide, bend, vibrato)', () => {
    const mockTab: Tab = {
      id: 'techniques_test',
      title: 'Solo Techniques',
      artist: 'OnTabs Master',
      instrument: 'guitar',
      tuning: ['E', 'B', 'G', 'D', 'A', 'E'],
      bpm: 120,
      durationSeconds: 4,
      difficulty: 'expert',
      sections: [],
      notes: [
        { timestamp: 0.0, stringNumber: 3, fret: 7, duration: 0.5, technique: 'hammer' },
        { timestamp: 0.5, stringNumber: 3, fret: 9, duration: 0.5, technique: 'slide' },
        { timestamp: 1.0, stringNumber: 2, fret: 10, duration: 0.5, technique: 'bend' },
        { timestamp: 1.5, stringNumber: 2, fret: 10, duration: 0.5, technique: 'vibrato' },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'manual',
    };

    const tex = tabToAlphaTex(mockTab);

    expect(tex).toContain('7.3{h}');
    expect(tex).toContain('9.3{sl}');
    expect(tex).toContain('10.2{b (0 4)}');
    expect(tex).toContain('10.2{v}');

    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, new alphaTab.Settings());
    const score = importer.readScore();
    expect(score.masterBars.length).toBeGreaterThanOrEqual(1);
  });

  it('gera afinação específica de 4 cordas para contrabaixo', () => {
    const bassTab: Tab = {
      id: 'bass_test',
      title: 'Bass Groove',
      artist: 'Flea',
      instrument: 'bass',
      tuning: ['E', 'A', 'D', 'G'],
      bpm: 100,
      durationSeconds: 4,
      difficulty: 'medium',
      sections: [],
      notes: [
        { timestamp: 0.0, stringNumber: 4, fret: 3, duration: 1.0 },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'manual',
    };

    const tex = tabToAlphaTex(bassTab);
    expect(tex).toContain('\\tuning g2 d2 a1 e1');

    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, new alphaTab.Settings());
    const score = importer.readScore();
    expect(score).toBeDefined();
  });
});
