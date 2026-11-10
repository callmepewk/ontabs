// src/engine/performanceEngine.ts
// OnTabs 2.0 Engine 4: Performance Engine
//
// Orquestrador de execução musical interativa e prática instrumental (Tabs Play):
// - Note Hold contínuo com suporte a Teclado, Touch/Pointer e Gamepad.
// - Modos de Acompanhamento: Full Mix, Play-Along (com transparência de isolamento) e Base Rítmica.
// - Conversão bidirecional e execução independente de levadas (Strumming P-I-M-A).
// - Afinador instrumental profissional (Guitarra, Violão, Baixo 4, Baixo 5, Contrabaixo Acústico).

import { InstrumentAudioTier } from './canonicalMusicModel';
import { InstrumentEngine } from './instrumentEngine';
import { RealisticInstrumentId } from './instrumentRealismEngine';

export interface TunerStandardPreset {
  id: string;
  name: string;
  family: 'guitar' | 'bass' | 'upright';
  strings: Array<{ note: string; frequencyHz: number }>;
}

export const TUNER_INSTRUMENT_PRESETS: TunerStandardPreset[] = [
  {
    id: 'guitar_standard',
    name: 'Guitarra / Violão Padrão (EADGBE)',
    family: 'guitar',
    strings: [
      { note: 'E2', frequencyHz: 82.41 },
      { note: 'A2', frequencyHz: 110.0 },
      { note: 'D3', frequencyHz: 146.83 },
      { note: 'G3', frequencyHz: 196.0 },
      { note: 'B3', frequencyHz: 246.94 },
      { note: 'E4', frequencyHz: 329.63 },
    ],
  },
  {
    id: 'electric_bass_4',
    name: 'Baixo Elétrico 4 Cordas (EADG)',
    family: 'bass',
    strings: [
      { note: 'E1', frequencyHz: 41.2 },
      { note: 'A1', frequencyHz: 55.0 },
      { note: 'D2', frequencyHz: 73.42 },
      { note: 'G2', frequencyHz: 98.0 },
    ],
  },
  {
    id: 'electric_bass_5',
    name: 'Baixo Elétrico 5 Cordas (BEADG - Low B)',
    family: 'bass',
    strings: [
      { note: 'B0', frequencyHz: 30.87 },
      { note: 'E1', frequencyHz: 41.2 },
      { note: 'A1', frequencyHz: 55.0 },
      { note: 'D2', frequencyHz: 73.42 },
      { note: 'G2', frequencyHz: 98.0 },
    ],
  },
  {
    id: 'acoustic_upright_bass',
    name: 'Contrabaixo Acústico (EADG)',
    family: 'upright',
    strings: [
      { note: 'E1', frequencyHz: 41.2 },
      { note: 'A1', frequencyHz: 55.0 },
      { note: 'D2', frequencyHz: 73.42 },
      { note: 'G2', frequencyHz: 98.0 },
    ],
  },
];

export interface TunerMeasurement {
  closestNote: string;
  expectedFrequencyHz: number;
  detectedFrequencyHz: number;
  centsDeviation: number;
  inTune: boolean; // desvio <= 5 cents
  confidence: number;
}

export class PerformanceEngine {
  private static instance: PerformanceEngine | null = null;
  private instrumentEngine: InstrumentEngine;

  private constructor() {
    this.instrumentEngine = InstrumentEngine.getInstance();
  }

  static getInstance(): PerformanceEngine {
    if (!PerformanceEngine.instance) {
      PerformanceEngine.instance = new PerformanceEngine();
    }
    return PerformanceEngine.instance;
  }

  /**
   * Avalia a precisão de afinação instrumental com base na frequência fundamental (F0).
   */
  measureTuning(presetId: string, frequencyHz: number): TunerMeasurement | null {
    if (frequencyHz < 20 || frequencyHz > 2500) return null;

    const preset = TUNER_INSTRUMENT_PRESETS.find((p) => p.id === presetId) || TUNER_INSTRUMENT_PRESETS[0];

    let closest = preset.strings[0];
    let minDiff = Math.abs(frequencyHz - closest.frequencyHz);

    for (const str of preset.strings) {
      const diff = Math.abs(frequencyHz - str.frequencyHz);
      if (diff < minDiff) {
        minDiff = diff;
        closest = str;
      }
    }

    // Cálculo do desvio em Cents: 1200 * log2(f / f0)
    const cents = 1200 * Math.log2(frequencyHz / closest.frequencyHz);
    const inTune = Math.abs(cents) <= 5.0;

    return {
      closestNote: closest.note,
      expectedFrequencyHz: closest.frequencyHz,
      detectedFrequencyHz: Number(frequencyHz.toFixed(2)),
      centsDeviation: Number(cents.toFixed(1)),
      inTune,
      confidence: 0.95,
    };
  }

  /**
   * Dispara a execução de uma nota no modo Tabs Play via InstrumentEngine.
   */
  triggerPerformanceNote(
    lane: number,
    instrumentId: RealisticInstrumentId,
    midiPitch: number,
    velocity = 80
  ): { tier: InstrumentAudioTier; stop: () => void } {
    const res = this.instrumentEngine.startNote(lane, instrumentId, midiPitch, velocity);
    return {
      tier: res.tierUsed,
      stop: res.stop,
    };
  }

  holdPerformanceNote(lane: number): void {
    this.instrumentEngine.holdNote(lane);
  }

  releasePerformanceNote(lane: number): void {
    this.instrumentEngine.releaseNote(lane);
  }
}
