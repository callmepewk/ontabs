// src/engine/__tests__/instrumentArrangementAndCompliance.test.ts
// OnTabs 2.1 — Testes Adversariais de Reengenharia Musical e Conformidade Regulatória
// Mandato CTO: Acompanhamento sem voz, fidelidade instrumental, camadas independentes e EQ master

import { describe, it, expect, beforeEach } from 'vitest';
import { InstrumentArrangementEngine, CHORD_FREQUENCY_MAP } from '../instrumentArrangementEngine';
import { AudioEngine } from '@/features/play/audioEngine';

describe('1. Camada B — Motor de Arranjo Instrumental Sem Voz (Multi-Track Buffers)', () => {
  let engine: InstrumentArrangementEngine;

  beforeEach(() => {
    engine = InstrumentArrangementEngine.getInstance();
  });

  it('resolve progressões harmônicas canônicas para MPB, Rock e Neo-Soul', () => {
    const bossa = engine.resolveHarmonicProgression('Garota de Ipanema', 'Tom Jobim');
    expect(bossa.length).toBe(4);
    expect(bossa[0].chord).toBe('Fmaj7');
    expect(bossa[0].frequencies).toEqual(CHORD_FREQUENCY_MAP['Fmaj7']);

    const rock = engine.resolveHarmonicProgression('(I Can\'t Get No) Satisfaction', 'The Rolling Stones');
    expect(rock.length).toBe(4);
    expect(rock[0].chord).toBe('E5');

    const neoSoul = engine.resolveHarmonicProgression('Summer Sun', 'Common Saints');
    expect(neoSoul.length).toBe(4);
    expect(neoSoul[0].chord).toBe('F#m7');
  });

  it('converte frequências Hz em notas MIDI com precisão matemática', () => {
    expect(engine.hzToMidi(440.0)).toBe(69); // A4
    expect(engine.hzToMidi(261.63)).toBe(60); // C4
    expect(engine.hzToMidi(82.41)).toBe(40);  // E2
  });

  it('renderiza os 4 buffers de prática com isolamento autêntico de faixas (Zero-Mock)', async () => {
    // Mock de AudioContext para ambiente Node/Vitest
    const sampleRate = 44100;
    const duration = 2; // 2 segundos
    const mockCtx = {
      sampleRate,
      createBuffer: (channels: number, length: number, sRate: number) => {
        const channelData = Array.from({ length: channels }, () => new Float32Array(length));
        return {
          numberOfChannels: channels,
          length,
          sampleRate: sRate,
          duration: length / sRate,
          getChannelData: (c: number) => channelData[c],
        };
      },
    } as unknown as AudioContext;

    const buffers = await engine.renderArrangement(mockCtx, {
      leadInstrument: 'electric_guitar_clean',
      rhythmInstrument: 'acoustic_guitar_nylon',
      bassInstrument: 'electric_bass_finger',
      bpm: 120,
      durationSeconds: duration,
      strummingPatternId: 'garota de ipanema',
      // Diretiva 007: a harmonia vem dos acordes da tab (antes vinha de uma progressão escolhida pelo título)
      chords: [
        { time: 0, chord: 'Fmaj7', frequencies: CHORD_FREQUENCY_MAP['Fmaj7'] },
        { time: 1, chord: 'G7', frequencies: CHORD_FREQUENCY_MAP['G7'] },
      ],
      leadNotes: [
        { timestamp: 0.5, midiPitch: 65, durationSeconds: 0.4 },
        { timestamp: 1.0, midiPitch: 67, durationSeconds: 0.4 },
      ],
    });

    expect(buffers.full).toBeDefined();
    expect(buffers.minusGuitar).toBeDefined();
    expect(buffers.minusBass).toBeDefined();
    expect(buffers.backingOnly).toBeDefined();

    const fullL = buffers.full.getChannelData(0);
    const minusGuitarL = buffers.minusGuitar.getChannelData(0);
    const minusBassL = buffers.minusBass.getChannelData(0);
    const backingOnlyL = buffers.backingOnly.getChannelData(0);

    // O arranjo Full deve conter energia sonora acumulada
    let fullEnergy = 0;
    for (let i = 0; i < fullL.length; i++) {
      fullEnergy += Math.abs(fullL[i]);
    }
    expect(fullEnergy).toBeGreaterThan(0);

    // No modo Minus Guitar, a guitarra é silenciada (baixo e percussão continuam)
    let mgEnergy = 0;
    for (let i = 0; i < minusGuitarL.length; i++) {
      mgEnergy += Math.abs(minusGuitarL[i]);
    }
    expect(mgEnergy).toBeGreaterThan(0);
    // Deve haver diferença entre Full e Minus Guitar (a parte da guitarra foi removida)
    expect(mgEnergy).toBeLessThan(fullEnergy);

    // No modo Minus Bass, o baixo é removido
    let mbEnergy = 0;
    for (let i = 0; i < minusBassL.length; i++) {
      mbEnergy += Math.abs(minusBassL[i]);
    }
    expect(mbEnergy).toBeGreaterThan(0);
    expect(mbEnergy).toBeLessThan(fullEnergy);

    // No modo Backing Only, a melodia lead é removida
    let boEnergy = 0;
    for (let i = 0; i < backingOnlyL.length; i++) {
      boEnergy += Math.abs(backingOnlyL[i]);
    }
    expect(boEnergy).toBeGreaterThan(0);
    expect(boEnergy).toBeLessThan(fullEnergy);
    expect(buffers.provenance?.harmony).toBe('TAB_CHORDS');

    // Sem acordes na tab: nenhuma harmonia nem baixo inventados (antes: progressão "Ipanema" pelo título)
    const bare = await engine.renderArrangement(mockCtx, {
      leadInstrument: 'electric_guitar_clean', rhythmInstrument: 'acoustic_guitar_nylon', bassInstrument: 'electric_bass_finger',
      bpm: 120, durationSeconds: duration, strummingPatternId: 'garota de ipanema',
      leadNotes: [{ timestamp: 0.5, midiPitch: 65, durationSeconds: 0.4 }],
    });
    expect(bare.provenance).toMatchObject({ harmony: 'NONE', rhythmPattern: 'NONE', drums: 'GENERIC_PATTERN', lead: 'TAB_NOTES' });
    const silent = (b: AudioBuffer) => b.getChannelData(0).every((v) => v === 0);
    expect(silent(bare.stems!.bass)).toBe(true);
    expect(silent(bare.stems!.rhythm)).toBe(true);
  });
});

describe('2. Camada B & Seção 8 — Equalizador Master & Limiter de Proteção (AudioEngine)', () => {
  it('aplica perfis de equalização específicos por instrumento preservando identidade', () => {
    const audio = new AudioEngine();

    // 1. Violão de Nylon: corte de subgraves retumbantes e presença no ar
    audio.applyInstrumentEqProfile('acoustic_guitar_nylon');
    let eq = audio.getEqualizerSettings();
    expect(eq.lowGain).toBeLessThan(0);
    expect(eq.midGain).toBeGreaterThan(0);
    expect(eq.highGain).toBeGreaterThan(0);

    // 2. Baixo Elétrico: reforço nos graves fundamentais (80-150 Hz) e atenuação de agudos
    audio.applyInstrumentEqProfile('electric_bass_4');
    eq = audio.getEqualizerSettings();
    expect(eq.lowGain).toBeGreaterThan(0);
    expect(eq.highGain).toBeLessThan(0);

    // 3. Baixo 5 Cordas: maior ganho nas fundamentais do Low B
    audio.applyInstrumentEqProfile('electric_bass_5');
    const eq5 = audio.getEqualizerSettings();
    expect(eq5.lowGain).toBeGreaterThan(eq.lowGain);

    // 4. Guitarra Crunch: ganho na faixa de médios (corte na mix)
    audio.applyInstrumentEqProfile('electric_guitar_crunch');
    eq = audio.getEqualizerSettings();
    expect(eq.midGain).toBeGreaterThan(2.0);

    audio.destroy();
  });

  it('permite controle paramétrico manual do equalizador de 3 bandas', () => {
    const audio = new AudioEngine();

    audio.setEqualizer({
      lowGain: 4.5,
      midGain: -2.0,
      highGain: 3.0,
      masterGain: 0.9,
    });

    const eq = audio.getEqualizerSettings();
    expect(eq.lowGain).toBeCloseTo(4.5, 1);
    expect(eq.midGain).toBeCloseTo(-2.0, 1);
    expect(eq.highGain).toBeCloseTo(3.0, 1);
    expect(eq.masterGain).toBeCloseTo(0.9, 2);

    audio.destroy();
  });
});
