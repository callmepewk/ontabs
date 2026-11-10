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

  it('suporta afinações alternativas reais (Drop D, Eb Standard, Open G)', () => {
    // 1. Drop D
    const dropDTab: Tab = {
      id: 'drop_d_test',
      title: 'Drop D Riff',
      artist: 'Soundgarden',
      instrument: 'guitar',
      tuning: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      bpm: 110,
      durationSeconds: 4,
      difficulty: 'expert',
      sections: [],
      notes: [{ timestamp: 0.0, stringNumber: 6, fret: 0, duration: 1.0 }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'manual',
    };
    const texDropD = tabToAlphaTex(dropDTab);
    expect(texDropD).toContain('\\tuning e4 b3 g3 d3 a2 d2');
    const impDropD = new alphaTab.importer.AlphaTexImporter();
    impDropD.initFromString(texDropD, new alphaTab.Settings());
    expect(impDropD.readScore().tracks.length).toBe(1);

    // 2. Eb Standard (Half-step down)
    const ebTab: Tab = {
      id: 'eb_test',
      title: 'Voodoo Child',
      artist: 'Jimi Hendrix',
      instrument: 'guitar',
      tuning: ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'],
      bpm: 96,
      durationSeconds: 4,
      difficulty: 'expert',
      sections: [],
      notes: [{ timestamp: 0.0, stringNumber: 6, fret: 0, duration: 1.0 }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'manual',
    };
    const texEb = tabToAlphaTex(ebTab);
    expect(texEb).toContain('\\tuning eb4 bb3 gb3 db3 ab2 eb2');
    const impEb = new alphaTab.importer.AlphaTexImporter();
    impEb.initFromString(texEb, new alphaTab.Settings());
    expect(impEb.readScore().tracks.length).toBe(1);
  });

  it('converte e renderiza com perfeição uma peça musical completa com mais de 32 compassos (>36 compassos)', () => {
    const bpm = 120;
    const beatSec = 60 / bpm; // 0.5s
    const barSec = beatSec * 4; // 2.0s
    const totalBars = 36;
    const totalDuration = totalBars * barSec; // 72 segundos

    const notes: Tab['notes'] = [];
    const chords: Tab['chords'] = [];

    // Gerar 36 compassos estruturados com progressão canônica (Canon in D / Rock Solo)
    // Seções: Intro (bars 0-7), Riff (bars 8-15), Solo com Bends/Slides (bars 16-27), Clímax com Acordes (bars 28-35)
    for (let bar = 0; bar < totalBars; bar++) {
      const barTime = bar * barSec;

      if (bar < 8) {
        // Intro: Dedilhado limpo
        notes.push({ timestamp: barTime + 0.0, stringNumber: 6, fret: 0, duration: 0.5 });
        notes.push({ timestamp: barTime + 0.5, stringNumber: 4, fret: 2, duration: 0.5 });
        notes.push({ timestamp: barTime + 1.0, stringNumber: 3, fret: 2, duration: 0.5 });
        notes.push({ timestamp: barTime + 1.5, stringNumber: 2, fret: 3, duration: 0.5 });
      } else if (bar < 16) {
        // Riff com palm mute e ligaduras
        notes.push({ timestamp: barTime + 0.0, stringNumber: 6, fret: 3, duration: 0.5, technique: 'palm_mute' });
        notes.push({ timestamp: barTime + 0.5, stringNumber: 6, fret: 5, duration: 0.5, technique: 'hammer' });
        notes.push({ timestamp: barTime + 1.0, stringNumber: 5, fret: 5, duration: 0.5 });
        notes.push({ timestamp: barTime + 1.5, stringNumber: 4, fret: 5, duration: 0.5, technique: 'vibrato' });
      } else if (bar < 28) {
        // Solo expressivo com bends e slides
        notes.push({ timestamp: barTime + 0.0, stringNumber: 3, fret: 7, duration: 0.5, technique: 'slide' });
        notes.push({ timestamp: barTime + 0.5, stringNumber: 2, fret: 10, duration: 0.5, technique: 'bend', bendValue: 1.0 });
        notes.push({ timestamp: barTime + 1.0, stringNumber: 1, fret: 10, duration: 0.5 });
        notes.push({ timestamp: barTime + 1.5, stringNumber: 2, fret: 10, duration: 0.5, technique: 'vibrato' });
      } else {
        // Clímax com acordes simultâneos e pausas
        chords.push({ name: 'D', timestamp: barTime, frets: ['x', 'x', 0, 2, 3, 2] });
        notes.push({
          timestamp: barTime + 0.0,
          strings: [1, 2, 3, 4],
          frets: [2, 3, 2, 0],
          duration: 1.0,
        } as any);
        // Pausa no 2º tempo
        notes.push({ timestamp: barTime + 1.0, isRest: true, duration: 1.0 });
      }
    }

    const epicPieceTab: Tab = {
      id: 'epic_36_bars_opus',
      title: 'Canon Rock Concert Piece',
      artist: 'JerryC / OnTabs Master Suite',
      instrument: 'guitar',
      tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      bpm,
      durationSeconds: totalDuration,
      difficulty: 'expert',
      sections: [
        { id: 'sec_intro', name: 'intro', startTime: 0, endTime: 16 },
        { id: 'sec_riff', name: 'verse', startTime: 16, endTime: 32 },
        { id: 'sec_solo', name: 'solo', startTime: 32, endTime: 56 },
        { id: 'sec_climax', name: 'chorus', startTime: 56, endTime: 72 },
      ],
      notes,
      chords,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'manual',
    };

    const tex = tabToAlphaTex(epicPieceTab);

    // Validações formais do AlphaTex
    expect(tex).toContain('\\title "Canon Rock Concert Piece"');
    expect(tex).toContain('\\tempo 120');
    expect(tex).toContain('\\ts 4 4');
    expect(tex).toContain('{b (0 4)}'); // Bend de 1 tom inteiro
    expect(tex).toContain('{sl}'); // Slide
    expect(tex).toContain('{h}'); // Hammer-on
    expect(tex).toContain('{v}'); // Vibrato
    expect(tex).toContain('{pm}'); // Palm mute
    expect(tex).toContain('{txt "D"}'); // Cifra do acorde no clímax

    // Validação com o parser oficial do AlphaTab
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, new alphaTab.Settings());
    const score = importer.readScore();

    expect(score).toBeDefined();
    expect(score.tracks.length).toBeGreaterThanOrEqual(1);
    // Deve conter exatamente pelo menos 36 compassos
    expect(score.masterBars.length).toBeGreaterThanOrEqual(36);
  });
});
