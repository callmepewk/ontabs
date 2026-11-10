// src/engine/__tests__/instrumentRealismAndHighway.test.ts
// Testes unitários do InstrumentRealismEngine, Gestão de Sustentação (Note Hold/Release),
// Modos de Prática de Áudio (Full / Minus) e Registro Canônico de Instrumentos.

import { describe, it, expect, vi } from 'vitest';
import {
  REALISTIC_INSTRUMENT_REGISTRY,
  RealisticInstrumentId,
} from '../instrumentRealismEngine';
import { InputManager } from '@/features/play/inputManager';
import { GamepadManager } from '@/features/play/gamepadManager';
import { GameEngine } from '@/features/play/gameEngine';
import { GameChart } from '@/features/play/types';
import { mapInstrumentToRealisticId } from '@/features/play/hooks/useGameEngine';

describe('Instrument Realism Registry (Sonic Realism)', () => {
  it('registra os 10 instrumentos obrigatórios com propriedades acústicas específicas', () => {
    const required: RealisticInstrumentId[] = [
      'acoustic_guitar_steel',
      'acoustic_guitar_nylon',
      'electric_guitar_clean',
      'electric_guitar_crunch',
      'electric_guitar_lead',
      'electric_bass_4',
      'electric_bass_5',
      'acoustic_upright_bass',
      'acoustic_drums',
      'acoustic_piano',
    ];

    for (const instId of required) {
      const meta = REALISTIC_INSTRUMENT_REGISTRY[instId];
      expect(meta).toBeDefined();
      expect(meta.name).toBeTruthy();
      expect(meta.description).toBeTruthy();
      expect(meta.sonicCharacteristics).toBeTruthy();
    }
  });

  it('diferencia claramente baixo elétrico 4 cordas, 5 cordas e contrabaixo acústico', () => {
    const bass4 = REALISTIC_INSTRUMENT_REGISTRY['electric_bass_4'];
    const bass5 = REALISTIC_INSTRUMENT_REGISTRY['electric_bass_5'];
    const upright = REALISTIC_INSTRUMENT_REGISTRY['acoustic_upright_bass'];

    expect(bass4.name).toContain('4 Cordas');
    expect(bass4.lowestMidi).toBe(28); // E1 (41.2 Hz)

    expect(bass5.name).toContain('5 Cordas');
    expect(bass5.lowestMidi).toBe(23); // B0 (30.87 Hz)

    expect(upright.name).toContain('Contrabaixo Acústico');
    expect(upright.sonicCharacteristics).toContain('madeira');
  });

  it('mapeia termos comuns para os instrumentos realistas correspondentes', () => {
    expect(mapInstrumentToRealisticId('nylon')).toBe('acoustic_guitar_nylon');
    expect(mapInstrumentToRealisticId('violão')).toBe('acoustic_guitar_steel');
    expect(mapInstrumentToRealisticId('crunch')).toBe('electric_guitar_crunch');
    expect(mapInstrumentToRealisticId('lead')).toBe('electric_guitar_lead');
    expect(mapInstrumentToRealisticId('contrabaixo')).toBe('acoustic_upright_bass');
    expect(mapInstrumentToRealisticId('baixo 5')).toBe('electric_bass_5');
    expect(mapInstrumentToRealisticId('baixo')).toBe('electric_bass_4');
    expect(mapInstrumentToRealisticId('bateria')).toBe('acoustic_drums');
    expect(mapInstrumentToRealisticId('piano')).toBe('acoustic_piano');
  });
});

describe('InputManager & Note Hold Engine', () => {
  it('rastreia o estado de hold/sustentação ao pressionar e soltar pistas', () => {
    const gamepad = new GamepadManager();
    const input = new InputManager({ keyboard: ['a', 's', 'd', 'f', 'g'], gamepadButtons: [0, 1, 2, 3, 4] }, gamepad);

    expect(input.isLaneHeld(0)).toBe(false);

    input.touchDown(0);
    expect(input.isLaneHeld(0)).toBe(true);
    expect(input.getHeldLanes()).toContain(0);

    input.touchUp(0);
    expect(input.isLaneHeld(0)).toBe(false);
    expect(input.getHeldLanes()).not.toContain(0);
  });
});

describe('GameEngine Sustain & Continuous Score Accumulation', () => {
  const sampleChart: GameChart = {
    songId: 'test-sustain-song',
    title: 'Sustain Test',
    artist: 'Tester',
    bpm: 120,
    laneCount: 5,
    difficulty: 'medium',
    durationSeconds: 10,
    notes: [
      {
        id: 'n1',
        timestamp: 1.0,
        lane: 0,
        type: 'sustain',
        duration: 1000, // 1 segundo de sustentação
      },
    ],
  };

  const mockAudio = {
    getCurrentTime: vi.fn(() => 1.0),
    isPlaying: vi.fn(() => true),
  };

  it('ativa activeSustain ao acertar a cabeça de uma nota longa', () => {
    const engine = new GameEngine(sampleChart, mockAudio);
    const hit = engine.hitLane(0, 1.0);

    expect(hit).not.toBeNull();
    expect(hit?.judgement).toBe('perfect');

    const note = engine.getNotes()[0];
    expect(note.hit).toBe(true);
    expect(note.activeSustain).toBe(true);
  });

  it('acumula pontuação contínua de hold enquanto o botão estiver pressionado', () => {
    const engine = new GameEngine(sampleChart, mockAudio);
    engine.setIsLaneHeldCallback((lane) => lane === 0);

    engine.hitLane(0, 1.0);
    const initialScore = engine.getStats().score;

    // Avança no tempo enquanto o botão continua pressionado
    engine.tick(1.2);
    expect(engine.getStats().score).toBeGreaterThan(initialScore);

    // Avança até o fim da sustentação (1.0 + 1.0s = 2.0s)
    engine.tick(2.05);
    const note = engine.getNotes()[0];
    expect(note.activeSustain).toBe(false);
    expect(note.sustainComplete).toBe(true);
  });

  it('interrompe a sustentação se a pista for liberada prematuramente', () => {
    const engine = new GameEngine(sampleChart, mockAudio);
    engine.hitLane(0, 1.0);

    const note = engine.getNotes()[0];
    expect(note.activeSustain).toBe(true);

    // Jogador solta o botão antes do tempo
    engine.releaseLane(0);
    expect(note.activeSustain).toBe(false);
  });
});
