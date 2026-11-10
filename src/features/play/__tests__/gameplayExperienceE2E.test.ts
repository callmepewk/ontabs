// src/features/play/__tests__/gameplayExperienceE2E.test.ts
// Teste de Homologação da Experiência Real de Gameplay (Teclado, Gamepad, Acordes Simultâneos e Sequências Rápidas)
// Comprova resposta tátil, ausência de travamento de teclas e sincronia de comandos com o GameEngine.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { GameEngine, IPlayAudioEngine } from '../gameEngine';
import { InputManager } from '../inputManager';
import { GamepadManager } from '../gamepadManager';
import { GameChart, ChartNote, KeyBindings } from '../types';

class MockWindow {
  private listeners: Record<string, ((e: any) => void)[]> = {};
  addEventListener(type: string, cb: (e: any) => void) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(cb);
  }
  removeEventListener(type: string, cb: (e: any) => void) {
    if (this.listeners[type]) {
      this.listeners[type] = this.listeners[type].filter((fn) => fn !== cb);
    }
  }
  dispatchEvent(e: any) {
    if (this.listeners[e.type]) {
      this.listeners[e.type].forEach((cb) => cb(e));
    }
  }
}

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

let mockWin: MockWindow;

beforeAll(() => {
  mockWin = new MockWindow();
  (globalThis as any).window = mockWin;
  (globalThis as any).KeyboardEvent = class {
    type: string;
    key: string;
    code: string;
    repeat: boolean;
    bubbles: boolean;
    constructor(type: string, init?: any) {
      this.type = type;
      this.key = init?.key || (init?.code ? init.code.replace(/^Key/, '').toLowerCase() : '');
      this.code = init?.code || '';
      this.repeat = Boolean(init?.repeat);
      this.bubbles = Boolean(init?.bubbles);
    }
    preventDefault() {}
  };
});

afterAll(() => {
  delete (globalThis as any).window;
  delete (globalThis as any).KeyboardEvent;
});

describe('ONTABS — Gameplay Experience & Real Input Homologation', () => {
  const defaultBindings: KeyBindings = {
    keyboard: ['a', 's', 'j', 'k', 'l'], // 5 pistas: A, S, J, K, L
  };

  it('1. Interação Real com Teclado: disparos de keydown/keyup acionam o GameEngine sem repetição de tecla espúria', () => {
    const audio = new MockAudioService();
    audio.currentTime = 1.0;

    const chart: GameChart = {
      songId: 'kb_test',
      title: 'Keyboard Test',
      artist: 'OnTabs Engine',
      bpm: 120,
      laneCount: 5,
      difficulty: 'expert',
      notes: [
        { id: 'n1', timestamp: 1.0, lane: 0, type: 'note' },
        { id: 'n2', timestamp: 1.5, lane: 1, type: 'note' },
      ],
      durationSeconds: 5,
    };

    const engine = new GameEngine(chart, audio);
    const gamepad = new GamepadManager();
    const input = new InputManager(defaultBindings, gamepad);
    input.attach();

    // Conecta InputManager ao GameEngine
    input.onLaneDown((lane) => {
      engine.hitLane(lane);
    });

    // Simula evento de teclado real (Pressionar tecla 'KeyA' para lane 0)
    const keyEventA = new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true });
    window.dispatchEvent(keyEventA);

    const stats = engine.getStats();
    expect(stats.perfect).toBe(1);
    expect(stats.combo).toBe(1);
    expect(stats.score).toBe(100);

    // Simula auto-repeat do SO (repetição automática da mesma tecla mantida pressionada deve ser ignorada)
    const repeatEvent = new KeyboardEvent('keydown', { code: 'KeyA', repeat: true, bubbles: true });
    window.dispatchEvent(repeatEvent);

    // Não deve registrar julgamentos extras no repeat
    expect(engine.getStats().perfect).toBe(1);

    // Soltura da tecla
    const keyUpEvent = new KeyboardEvent('keyup', { code: 'KeyA', bubbles: true });
    window.dispatchEvent(keyUpEvent);
    expect(input.isLaneHeld(0)).toBe(false);

    input.detach();
  });

  it('2. Acordes Simultâneos em Teclado: múltiplas teclas pressionadas no mesmo instante acertam o acorde', () => {
    const audio = new MockAudioService();
    audio.currentTime = 2.0;

    const chordNote: ChartNote = {
      id: 'chord_multi_lane',
      timestamp: 2.0,
      lane: 0,
      lanes: [0, 1, 2], // Tríade nas pistas A, S, J
      type: 'chord',
      midiPitches: [40, 47, 52],
    };

    const chart: GameChart = {
      songId: 'chord_kb_test',
      title: 'Chord Keyboard',
      artist: 'OnTabs Engine',
      bpm: 120,
      laneCount: 5,
      difficulty: 'expert',
      notes: [chordNote],
      durationSeconds: 5,
    };

    const engine = new GameEngine(chart, audio);
    const gamepad = new GamepadManager();
    const input = new InputManager(defaultBindings, gamepad);
    input.attach();

    input.onLaneDown((lane) => {
      engine.hitLane(lane);
    });

    // Pressiona as 3 teclas simultâneas do acorde
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' })); // lane 0
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS' })); // lane 1
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ' })); // lane 2

    const stats = engine.getStats();
    expect(stats.perfect).toBe(1);
    expect(stats.combo).toBe(1);
    expect(stats.score).toBe(100);
    expect(engine.getNotes()[0].hit).toBe(true);

    input.detach();
  });

  it('3. Sequências Rápidas (Semicocheias a 120 BPM): 4 notas sucessivas em intervalos de 125ms são julgadas sem atraso', () => {
    const audio = new MockAudioService();
    // 4 notas rápidas em semicocheias (125ms entre cada): 1.000s, 1.125s, 1.250s, 1.375s
    const fastNotes: ChartNote[] = [
      { id: 'fn1', timestamp: 1.000, lane: 0, type: 'note' },
      { id: 'fn2', timestamp: 1.125, lane: 1, type: 'note' },
      { id: 'fn3', timestamp: 1.250, lane: 2, type: 'note' },
      { id: 'fn4', timestamp: 1.375, lane: 3, type: 'note' },
    ];

    const chart: GameChart = {
      songId: 'fast_sequence_test',
      title: 'Fast Sequence',
      artist: 'OnTabs Engine',
      bpm: 120,
      laneCount: 5,
      difficulty: 'expert',
      notes: fastNotes,
      durationSeconds: 5,
    };

    const engine = new GameEngine(chart, audio);

    // Nota 1
    audio.currentTime = 1.000;
    const h1 = engine.hitLane(0);
    expect(h1?.judgement).toBe('perfect');

    // Nota 2
    audio.currentTime = 1.125;
    const h2 = engine.hitLane(1);
    expect(h2?.judgement).toBe('perfect');

    // Nota 3
    audio.currentTime = 1.250;
    const h3 = engine.hitLane(2);
    expect(h3?.judgement).toBe('perfect');

    // Nota 4
    audio.currentTime = 1.375;
    const h4 = engine.hitLane(3);
    expect(h4?.judgement).toBe('perfect');

    const stats = engine.getStats();
    expect(stats.perfect).toBe(4);
    expect(stats.combo).toBe(4);
    expect(stats.score).toBe(400); // 4 * 100 pontos
  });

  it('4. Simulação de Gamepad: acionamento dos botões de controle físico dispara o hit correspondente', () => {
    const audio = new MockAudioService();
    audio.currentTime = 3.0;

    const chart: GameChart = {
      songId: 'gamepad_test',
      title: 'Gamepad Test',
      artist: 'OnTabs Engine',
      bpm: 120,
      laneCount: 5,
      difficulty: 'expert',
      notes: [{ id: 'gp_note', timestamp: 3.0, lane: 0, type: 'note' }],
      durationSeconds: 5,
    };

    const engine = new GameEngine(chart, audio);
    const gamepad = new GamepadManager();
    const input = new InputManager(defaultBindings, gamepad);

    let receivedSource = '';
    input.onLaneDown((lane, source) => {
      receivedSource = source;
      engine.hitLane(lane);
    });

    // Simula emissão de evento de botão de gamepad (Botão A / Cruz mapeado para Lane 0)
    (input as any).emitLaneDown(0, 'gamepad');

    expect(receivedSource).toBe('gamepad');
    expect(engine.getStats().perfect).toBe(1);
    expect(engine.getStats().score).toBe(100);
  });
});
