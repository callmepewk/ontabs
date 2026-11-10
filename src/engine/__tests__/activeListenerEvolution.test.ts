// src/engine/__tests__/activeListenerEvolution.test.ts
// Validação das Capacidades de Evolução do Active Listener (Stack F / Gate G08)
// Cents, Chroma Extraction, Reconhecimento Polifônico de Acordes e Exportação de Sessão Canônica.

import { describe, it, expect } from 'vitest';
import { calculateTunerPitch } from '../activeListener';
import { extractWindowChroma } from '../audioAnalysis';
import { identifyChordFromChroma } from '../chords';
import { CanonicalMusicalEvent, validateCanonicalEvent, canonicalEventsToTabNotes } from '../canonicalEvents';
import { exportToMidi, exportToAsciiTab } from '../tabExport';
import { Tab } from '@/types/domain';

describe('Active Listener Evolution & Musical Intelligence (Stack F / Gate G08)', () => {
  it('1. Medição F0 em Cents e Detecção de Precisão de Afinação', () => {
    // 440 Hz exato deve ter 0 cents de desvio
    const a4 = calculateTunerPitch(440.0, 440);
    expect(a4).not.toBeNull();
    expect(a4?.noteName).toBe('A');
    expect(a4?.octave).toBe(4);
    expect(a4?.centsDeviation).toBe(0);

    // 445 Hz está ligeiramente sharp (+20 cents aprox)
    const a4Sharp = calculateTunerPitch(445.0, 440);
    expect(a4Sharp).not.toBeNull();
    expect(a4Sharp?.noteName).toBe('A');
    expect(a4Sharp?.centsDeviation).toBeGreaterThan(15);
    expect(a4Sharp?.centsDeviation).toBeLessThan(25);

    // 435 Hz está ligeiramente flat (-20 cents aprox)
    const a4Flat = calculateTunerPitch(435.0, 440);
    expect(a4Flat).not.toBeNull();
    expect(a4Flat?.noteName).toBe('A');
    expect(a4Flat?.centsDeviation).toBeLessThan(-15);
    expect(a4Flat?.centsDeviation).toBeGreaterThan(-25);
  });

  it('2. Extração de Chroma Goertzel e Reconhecimento Polifônico de Acordes', () => {
    // Cria buffer sintetizado com tríade de C maior (C4=261.63Hz, E4=329.63Hz, G4=392.00Hz)
    const sampleRate = 44100;
    const length = 2048;
    const buffer = new Float32Array(length);

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      buffer[i] =
        0.33 * Math.sin(2 * Math.PI * 261.63 * t) +
        0.33 * Math.sin(2 * Math.PI * 329.63 * t) +
        0.33 * Math.sin(2 * Math.PI * 392.00 * t);
    }

    const chroma = extractWindowChroma(buffer, 0, length, sampleRate);
    expect(chroma.length).toBe(12);

    // Índices de C (0), E (4), G (7) devem ter energia substancial
    expect(chroma[0]).toBeGreaterThan(0.4); // C
    expect(chroma[4]).toBeGreaterThan(0.4); // E
    expect(chroma[7]).toBeGreaterThan(0.4); // G

    // Identificação de Acorde
    const candidates = identifyChordFromChroma(chroma, 3);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].root).toBe('C');
    expect(['maj', 'maj7']).toContain(candidates[0].quality);
    expect(candidates[0].score).toBeGreaterThan(0.65);
  });

  it('3. Sessão Gravada Canônica (v1) e Conversão para Tablatura e MIDI', () => {
    // Simula captura de notas em tempo real pelo Active Listener
    const recordedEvents: CanonicalMusicalEvent[] = [
      {
        version: 1,
        id: 'rec-1',
        timestamp: 0.5,
        duration: 0.5,
        instrument: 'guitar',
        pitch: 64, // E4
        stringNumber: 1,
        fret: 0,
        frequency: 329.6,
        velocity: 95,
        confidence: 0.92,
        provenance: 'OBSERVED',
      },
      {
        version: 1,
        id: 'rec-2',
        timestamp: 1.0,
        duration: 0.5,
        instrument: 'guitar',
        pitch: 67, // G4
        stringNumber: 1,
        fret: 3,
        frequency: 392.0,
        velocity: 90,
        confidence: 0.88,
        provenance: 'OBSERVED',
      },
      {
        version: 1,
        id: 'rec-3',
        timestamp: 1.5,
        duration: 0.5,
        instrument: 'guitar',
        pitch: 69, // A4
        stringNumber: 1,
        fret: 5,
        frequency: 440.0,
        velocity: 100,
        confidence: 0.95,
        provenance: 'OBSERVED',
      },
    ];

    // Validação formal de cada evento canônico
    for (const ev of recordedEvents) {
      const val = validateCanonicalEvent(ev);
      expect(val.valid).toBe(true);
      expect(val.errors).toHaveLength(0);
    }

    // Conversão para TabNoteEvents
    const tabNotes = canonicalEventsToTabNotes(recordedEvents);
    expect(tabNotes.length).toBe(3);

    const mockTab: Tab = {
      id: 'session-test-tab',
      songId: 'live-recording',
      instrument: 'guitar',
      title: 'Active Listener Session',
      artist: 'Live Musician',
      tuning: ['E', 'A', 'D', 'G', 'B', 'E'],
      bpm: 120,
      difficulty: 'medium',
      sections: [{ id: 'sec-1', name: 'Live Take', startTime: 0, endTime: 3 }],
      notes: tabNotes,
      durationSeconds: 3,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'manual',
    };

    // Exportação para MIDI
    const midiBytes = exportToMidi(mockTab);
    expect(midiBytes).toBeInstanceOf(Uint8Array);
    expect(midiBytes.length).toBeGreaterThan(30);
    // Header MIDI standard: 'MThd'
    const headerStr = String.fromCharCode(...midiBytes.slice(0, 4));
    expect(headerStr).toBe('MThd');

    // Exportação para ASCII Tab
    const ascii = exportToAsciiTab(mockTab);
    expect(typeof ascii).toBe('string');
    expect(ascii).toContain('Active Listener Session');
  });
});
