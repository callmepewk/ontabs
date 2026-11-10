// src/features/play/__tests__/highwayInteractiveFidelity.test.ts
// Teste de Homologação de Fidelidade Interativa, Colisão Visual e Renderização em Canvas da Highway
// Comprova ausência de notas invisíveis, integridade de comandos e precisão de timing na esteira rítmica.

import { describe, it, expect, vi } from 'vitest';
import { GameEngine, IPlayAudioEngine } from '../gameEngine';
import { GameChart, ChartNote } from '../types';

class MockAudioService implements IPlayAudioEngine {
  currentTime = 0;
  private _isPlaying = false;
  async init() {}
  async loadTrack() {}
  play() { this._isPlaying = true; }
  pause() { this._isPlaying = false; }
  seek(t: number) { this.currentTime = t; }
  getCurrentTime() { return this.currentTime; }
  isPlaying() { return this._isPlaying; }
  setBpm() {}
  setChannelGain() {}
  setMasterGain() {}
  cleanup() {}
}

function createMockCanvasContext() {
  const drawnArcs: { x: number; y: number; radius: number; color: string }[] = [];
  const drawnRects: { x: number; y: number; w: number; h: number; fill: string }[] = [];

  let currentFillStyle = '#ffffff';

  const mockCtx = {
    get fillStyle() {
      return currentFillStyle;
    },
    set fillStyle(val: any) {
      currentFillStyle = val;
    },
    shadowColor: '',
    shadowBlur: 0,
    beginPath: vi.fn(),
    arc: vi.fn((x: number, y: number, radius: number) => {
      drawnArcs.push({ x, y, radius, color: currentFillStyle });
    }),
    fill: vi.fn(),
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      drawnRects.push({ x, y, w, h, fill: currentFillStyle });
    }),
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    fillText: vi.fn(),
    stroke: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    drawnArcs,
    drawnRects,
  } as unknown as CanvasRenderingContext2D & {
    drawnArcs: typeof drawnArcs;
    drawnRects: typeof drawnRects;
  };

  return mockCtx;
}

describe('ONTABS — Highway Interactive & Visual Fidelity Homologation', () => {
  it('1. Renderização de Acordes Multi-Lane em Canvas: todas as pistas recebem círculos visíveis sem sobreposição invisível', () => {
    const audio = new MockAudioService();
    audio.currentTime = 1.0; // Posição de tempo na janela de visibilidade

    // Gráfico com pestana completa de 5 pistas no timestamp 1.5s
    const chordNote: ChartNote = {
      id: 'chord_barre_test',
      timestamp: 1.5,
      lane: 0,
      lanes: [0, 1, 2, 3, 4], // Todas as 5 pistas ativas
      type: 'chord',
      provenance: 'USER_EXTRACTED',
      midiPitches: [40, 45, 50, 55, 59, 64],
    };

    const chart: GameChart = {
      songId: 'highway_fidelity_test',
      title: 'Highway Fidelity',
      artist: 'OnTabs Audio Lab',
      bpm: 120,
      laneCount: 5,
      difficulty: 'expert',
      notes: [chordNote],
      durationSeconds: 10,
    };

    const engine = new GameEngine(chart, audio);
    const mockCtx = createMockCanvasContext();

    const drawConfig = {
      width: 500, // 100px por pista (5 pistas)
      height: 600,
      laneCount: 5 as const,
      speedPixelsPerSecond: 400,
      hitZoneY: 500,
      noteRadius: 18,
      laneColors: ['#ef4444', '#f59e0b', '#3b82f6', '#10b981', '#a855f7'],
    };

    engine.attachCanvas(mockCtx, drawConfig);

    // Executa um tick de renderização gráfica
    engine.tick(1.0);

    // O Canvas desenha os anéis alvo das 5 pistas (2 arcos por pista = 10) + as 5 cabeças de nota do acorde = 15 arcos
    expect(mockCtx.drawnArcs.length).toBe(15);

    // Filtra apenas as cabeças de nota do acorde (raio = 20)
    const chordNoteArcs = mockCtx.drawnArcs.filter((a) => a.radius === 20);
    expect(chordNoteArcs.length).toBe(5);

    // Comprova que cada pista recebeu sua coordenada X central correta (50, 150, 250, 350, 450)
    const xCoordinates = chordNoteArcs.map((a) => a.x).sort((a, b) => a - b);
    expect(xCoordinates).toEqual([50, 150, 250, 350, 450]);

    // Comprova que todos os círculos possuem raio visível de acorde (20px) e cores distintas
    for (let i = 0; i < 5; i++) {
      expect(chordNoteArcs[i].radius).toBe(20);
      expect(chordNoteArcs[i].color).toBe(drawConfig.laneColors[i]);
    }
  });

  it('2. Resolução Interativa de Comandos: acertar o acorde registra Perfect, pontua e atualiza combo sem perda', () => {
    const audio = new MockAudioService();
    const chordTime = 2.0;
    audio.currentTime = chordTime; // Exatamente no tempo (0ms diff)

    const chordNote: ChartNote = {
      id: 'interactive_chord_hit',
      timestamp: chordTime,
      lane: 0,
      lanes: [0, 1, 2, 3, 4],
      type: 'chord',
      provenance: 'USER_EXTRACTED',
      midiPitches: [40, 45, 50, 55, 59, 64],
    };

    const chart: GameChart = {
      songId: 'interactive_chord_test',
      title: 'Interactive Chord',
      artist: 'OnTabs Audio Lab',
      bpm: 120,
      laneCount: 5,
      difficulty: 'expert',
      notes: [chordNote],
      durationSeconds: 10,
    };

    const onHitSpy = vi.fn();
    const engine = new GameEngine(chart, audio, { onHit: onHitSpy });

    // Jogador pressiona a pista 0 do acorde na Hit Zone
    const hitResult = engine.hitLane(0);

    expect(hitResult).not.toBeNull();
    expect(hitResult?.judgement).toBe('perfect');
    expect(hitResult?.deltaMs).toBe(0);

    // Validação de estado interno
    const stats = engine.getStats();
    expect(stats.judged).toBe(1);
    expect(stats.perfect).toBe(1);
    expect(stats.combo).toBe(1);
    expect(stats.score).toBe(100);
    expect(stats.multiplier).toBe(1);
    expect(onHitSpy).toHaveBeenCalledTimes(1);
  });

  it('3. Ausência de Notas Fantasmas ou Perda de Timing: notas fora da janela de hit são ignoradas', () => {
    const audio = new MockAudioService();
    audio.currentTime = 0.5; // Nota está em 2.0s (1500ms no futuro)

    const chart: GameChart = {
      songId: 'timing_immunity_test',
      title: 'Timing Immunity',
      artist: 'OnTabs Audio Lab',
      bpm: 120,
      laneCount: 5,
      difficulty: 'expert',
      notes: [{
        id: 'future_note',
        timestamp: 2.0,
        lane: 2,
        type: 'note',
      }],
      durationSeconds: 10,
    };

    const engine = new GameEngine(chart, audio);
    const prematureHit = engine.hitLane(2);

    // Toque prematuro a 1500ms de distância deve ser ignorado sem registrar erro indevido
    expect(prematureHit).toBeNull();
    expect(engine.getStats().perfect).toBe(0);
    expect(engine.getStats().score).toBe(0);
  });
});
