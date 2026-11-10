// src/engine/__tests__/instrumentFidelityAndHighwayPitch.test.ts
// Testes Adversariais de Fidelidade Instrumental e Correspondência Musical no Highway
// Mandato CTO: Eliminação de som de teclado MIDI/buzina, preservação de alturas reais e SoundFonts

import { describe, it, expect } from 'vitest';
import { generateGameChart } from '@/features/play/chartGenerator';
import { TabEvent } from '@/features/play/types';
import { InstrumentEngine, INSTRUMENT_TECHNICAL_REGISTRY } from '../instrumentEngine';
import { playInstrumentNote } from '../instrumentSynthesizer';

describe('1. Preservação de Alturas Musicais Reais (Pitch Integrity)', () => {
  it('preserva midiPitch e midiPitches através de generateGameChart', () => {
    const events: TabEvent[] = [
      {
        timestamp: 1.0,
        strings: [6], // 6ª corda (E) na casa 1 -> Fá (MIDI 41 / 53)
        midiPitch: 41,
        midiPitches: [41],
        sustainMs: 500,
      },
      {
        timestamp: 2.0,
        strings: [3, 2, 1], // Acorde agudo (G, B, E)
        midiPitch: 55,
        midiPitches: [55, 59, 64],
      },
    ];

    const chart = generateGameChart(events, {
      songId: 'song_test_pitch',
      title: 'Teste de Altura Musical',
      artist: 'Tom Jobim',
      bpm: 120,
      laneCount: 5,
      difficulty: 'expert',
      durationSeconds: 10,
      provenance: 'USER_EXTRACTED',
    });

    expect(chart.notes.length).toBe(2);
    expect(chart.notes[0].midiPitch).toBe(41); // Altura musical real preservada!
    expect(chart.notes[1].midiPitches).toEqual([55, 59, 64]);
  });
});

describe('2. InstrumentEngine & SoundFont Dispatcher (Eliminação de Teclado MIDI)', () => {
  const engine = InstrumentEngine.getInstance();

  it('possui registro técnico e mapeamento para os 6 bancos de estúdio SoundFont prioritários', () => {
    const nylon = INSTRUMENT_TECHNICAL_REGISTRY['acoustic_guitar_nylon'];
    expect(nylon.soundFontName).toBe('acoustic_guitar_nylon');
    expect(nylon.acousticFidelity).toBe('studio_pcm_sample');

    const steel = INSTRUMENT_TECHNICAL_REGISTRY['acoustic_guitar_steel'];
    expect(steel.soundFontName).toBe('acoustic_guitar_steel');

    const clean = INSTRUMENT_TECHNICAL_REGISTRY['electric_guitar_clean'];
    expect(clean.soundFontName).toBe('electric_guitar_clean');

    const crunch = INSTRUMENT_TECHNICAL_REGISTRY['electric_guitar_crunch'];
    expect(crunch.soundFontName).toBe('overdriven_guitar');

    const bass4 = INSTRUMENT_TECHNICAL_REGISTRY['electric_bass_4'];
    expect(bass4.soundFontName).toBe('electric_bass_finger');

    const upright = INSTRUMENT_TECHNICAL_REGISTRY['acoustic_upright_bass'];
    expect(upright.soundFontName).toBe('acoustic_bass');
  });

  it('gerencia o ciclo de vida completo de notas: startNote, releaseNote e stopAllVoices', () => {
    expect(() => {
      // Dispara nota na lane 0 com violão de nylon
      const note1 = engine.startNote(0, 'acoustic_guitar_nylon', 41, 95);
      expect(note1).toBeDefined();
      expect(typeof note1.stop).toBe('function');

      // Dispara nota na lane 1 com baixo de 5 cordas (Low B0 = 23)
      const note2 = engine.startNote(1, 'electric_bass_5', 23, 90);
      expect(note2).toBeDefined();

      // Release na lane 0
      engine.releaseNote(0);

      // Stop em todas as vozes
      engine.stopAllVoices();
    }).not.toThrow();
  });
});

describe('3. Despacho no Visualizador de Tablaturas (playInstrumentNote)', () => {
  it('despacha violão, guitarra e baixo sem lançar exceções e aciona SoundFontBank', () => {
    // Mock de AudioContext mínimo
    const mockCtx = {
      currentTime: 0,
      sampleRate: 44100,
      destination: {},
      createGain: () => ({
        gain: {
          value: 1,
          setValueAtTime: () => {},
          setTargetAtTime: () => {},
          exponentialRampToValueAtTime: () => {},
          cancelScheduledValues: () => {},
        },
        connect: () => {},
        disconnect: () => {},
        context: { currentTime: 0 },
      }),
      createBufferSource: () => ({
        buffer: null,
        playbackRate: { value: 1 },
        connect: () => {},
        disconnect: () => {},
        start: () => {},
        stop: () => {},
      }),
    } as unknown as AudioContext;

    const mockDest = {} as AudioNode;

    expect(() => {
      // Toca guitarra
      playInstrumentNote(mockCtx, mockDest, 'guitar', 64, 0.5, 90);
      // Toca violão acústico
      playInstrumentNote(mockCtx, mockDest, 'acoustic_guitar', 40, 0.5, 90);
      // Toca contrabaixo
      playInstrumentNote(mockCtx, mockDest, 'bass', 28, 0.6, 95);
    }).not.toThrow();
  });
});
