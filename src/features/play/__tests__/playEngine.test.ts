// src/features/play/__tests__/playEngine.test.ts
// Testes unitários formais para o OnTabs Play Engine:
// Janelas de julgamento, combos, multiplicadores, pontuação e ChartGenerator.

import { describe, it, expect, vi } from 'vitest';
import { GameEngine, DEFAULT_TIMING_WINDOWS, STRICT_PRO_WINDOWS } from '../gameEngine';
import { generateGameChart, stringToLane } from '../chartGenerator';
import { GameChart, TabEvent } from '../types';

class MockPlayAudio {
  public time = 0;
  public playing = false;

  getCurrentTime(): number {
    return this.time;
  }
  isPlaying(): boolean {
    return this.playing;
  }
}

describe('OnTabs Play - GameEngine Timing Windows & Judgment', () => {
  const createTestChart = (): GameChart => ({
    songId: 'test_song',
    title: 'Test Song',
    artist: 'Test Artist',
    bpm: 120,
    laneCount: 5,
    difficulty: 'medium',
    durationSeconds: 10,
    notes: [
      { id: 'n1', timestamp: 1.0, lane: 0, type: 'note' },
      { id: 'n2', timestamp: 2.0, lane: 1, type: 'note' },
      { id: 'n3', timestamp: 3.0, lane: 2, type: 'note' },
      { id: 'n4', timestamp: 4.0, lane: 3, type: 'note' },
    ],
  });

  it('classifica Perfect dentro da janela padrão (<= 35ms)', () => {
    expect(DEFAULT_TIMING_WINDOWS.perfectMs).toBe(35);
    const audio = new MockPlayAudio();
    const engine = new GameEngine(createTestChart(), audio);

    // Hit na lane 0 exatamente em 1.020s (20ms de diferença) -> Perfect
    const result = engine.hitLane(0, 1.02);
    expect(result).not.toBeNull();
    expect(result?.judgement).toBe('perfect');
    expect(result?.deltaMs).toBeCloseTo(20, 1);

    const stats = engine.getStats();
    expect(stats.perfect).toBe(1);
    expect(stats.combo).toBe(1);
    expect(stats.score).toBe(100); // 100 * 1x
    expect(stats.accuracy).toBe(100);
  });

  it('classifica Great entre 36ms e 70ms', () => {
    const audio = new MockPlayAudio();
    const engine = new GameEngine(createTestChart(), audio);

    // Hit na lane 0 em 1.050s (50ms de diferença) -> Great
    const result = engine.hitLane(0, 1.05);
    expect(result?.judgement).toBe('great');
    const stats = engine.getStats();
    expect(stats.great).toBe(1);
    expect(stats.score).toBe(70);
  });

  it('classifica Good entre 71ms e 120ms', () => {
    const audio = new MockPlayAudio();
    const engine = new GameEngine(createTestChart(), audio);

    // Hit na lane 0 em 1.095s (95ms de diferença) -> Good
    const result = engine.hitLane(0, 1.095);
    expect(result?.judgement).toBe('good');
    const stats = engine.getStats();
    expect(stats.good).toBe(1);
    expect(stats.score).toBe(40);
  });

  it('ignora toque prematuro fora da janela máxima de hit (> 160ms)', () => {
    const audio = new MockPlayAudio();
    const engine = new GameEngine(createTestChart(), audio);

    // Tenta tocar em 0.700s (300ms antes de 1.0s) -> Fora da janela, ignora
    const result = engine.hitLane(0, 0.7);
    expect(result).toBeNull();
    expect(engine.getStats().judged).toBe(0);
  });

  it('registra Miss automático quando a nota ultrapassa a janela de miss no tick', () => {
    const audio = new MockPlayAudio();
    const onHitMock = vi.fn();
    const engine = new GameEngine(createTestChart(), audio, { onHit: onHitMock });

    // Tick em 1.250s (250ms após a nota de 1.0s, ultrapassando missMs=160ms)
    engine.tick(1.25);

    const stats = engine.getStats();
    expect(stats.miss).toBe(1);
    expect(stats.combo).toBe(0);
    expect(stats.accuracy).toBe(0);
    expect(onHitMock).toHaveBeenCalledWith(
      expect.objectContaining({ judgement: 'miss', noteId: 'n1' }),
      expect.anything()
    );
  });

  it('respeita janelas estritas Pro configuradas (Perfect <= 25ms, Great <= 50ms)', () => {
    const audio = new MockPlayAudio();
    const engine = new GameEngine(createTestChart(), audio, {}, STRICT_PRO_WINDOWS);

    // Diferença de 30ms: em modo padrão seria Perfect (<=35ms), mas no STRICT_PRO vira Great (>25ms)
    const result = engine.hitLane(0, 1.03);
    expect(result?.judgement).toBe('great');
  });
});

describe('OnTabs Play - Combo Multipliers & Scoring Progression', () => {
  it('avança multiplicadores: 1x (0-9), 2x (10-19), 3x (20-29), 4x (30+)', () => {
    // Cria um chart com 35 notas sequenciais
    const notes = Array.from({ length: 35 }, (_, i) => ({
      id: `n${i}`,
      timestamp: i * 0.5 + 0.5,
      lane: 0,
      type: 'note' as const,
    }));
    const chart: GameChart = {
      songId: 's_combo',
      title: 'Combo Test',
      artist: 'Combo Artist',
      bpm: 120,
      laneCount: 5,
      difficulty: 'expert',
      durationSeconds: 20,
      notes,
    };

    const audio = new MockPlayAudio();
    const engine = new GameEngine(chart, audio);

    // Toca as primeiras 9 notas perfeitas
    for (let i = 0; i < 9; i++) {
      engine.hitLane(0, notes[i].timestamp);
    }
    expect(engine.getStats().combo).toBe(9);
    expect(engine.getStats().multiplier).toBe(1);

    // 10ª nota -> Multiplicador sobe para 2x
    engine.hitLane(0, notes[9].timestamp);
    expect(engine.getStats().combo).toBe(10);
    expect(engine.getStats().multiplier).toBe(2);

    // Toca até a 19ª nota
    for (let i = 10; i < 20; i++) {
      engine.hitLane(0, notes[i].timestamp);
    }
    expect(engine.getStats().combo).toBe(20);
    expect(engine.getStats().multiplier).toBe(3);

    // Toca até a 30ª nota -> Multiplicador sobe para 4x
    for (let i = 20; i < 30; i++) {
      engine.hitLane(0, notes[i].timestamp);
    }
    expect(engine.getStats().combo).toBe(30);
    expect(engine.getStats().multiplier).toBe(4);

    // Miss na 31ª nota: zera combo e volta multiplicador para 1x
    engine.tick(notes[30].timestamp + 0.3);
    expect(engine.getStats().combo).toBe(0);
    expect(engine.getStats().multiplier).toBe(1);
    expect(engine.getStats().maxCombo).toBe(30);
  });
});

describe('OnTabs Play - ChartGenerator Provenance', () => {
  it('gera GameChart determinístico e preserva acordes em modo Expert', () => {
    const tabEvents: TabEvent[] = [
      { timestamp: 0.5, strings: [1] },
      { timestamp: 1.0, strings: [1, 2] }, // Acorde
      { timestamp: 1.5, strings: [3], sustainMs: 600 }, // Sustain
    ];

    const chart = generateGameChart(tabEvents, {
      songId: 'canon_prov',
      title: 'Canon Test',
      artist: 'JerryC',
      bpm: 130,
      laneCount: 5,
      difficulty: 'expert',
      durationSeconds: 10,
    });

    expect(chart.notes).toHaveLength(3);
    expect(chart.notes[0].type).toBe('note');
    expect(chart.notes[1].type).toBe('chord');
    expect(chart.notes[1].lanes).toHaveLength(2);
    expect(chart.notes[2].type).toBe('sustain');
    expect(chart.notes[2].duration).toBe(600);
  });

  it('simplifica acordes para notas únicas em modo Easy', () => {
    const tabEvents: TabEvent[] = [
      { timestamp: 0.5, strings: [1, 2, 3] }, // Power chord / tríade
    ];

    const chart = generateGameChart(tabEvents, {
      songId: 'canon_easy',
      title: 'Canon Easy',
      artist: 'JerryC',
      bpm: 130,
      laneCount: 5,
      difficulty: 'easy',
      durationSeconds: 10,
    });

    expect(chart.notes[0].type).toBe('note');
    expect(chart.notes[0].lanes).toBeUndefined();
  });

  describe('Garantia Matemática Anti-Colisão de Cordas (Frente D - Mandato CTO)', () => {
    it('garante que a Corda 1 (Mizinha) e Corda 6 (Mizão) NUNCA colidem na mesma lane (modo 6 pistas)', () => {
      const tabEvents: TabEvent[] = [
        { timestamp: 1.0, strings: [6] }, // Mi grave
        { timestamp: 2.0, strings: [1] }, // Mi agudo
      ];

      const chart = generateGameChart(tabEvents, {
        songId: 'anti_collision_6',
        title: 'Anti Collision 6',
        artist: 'OnTabs',
        bpm: 120,
        laneCount: 6,
        difficulty: 'expert',
        durationSeconds: 5,
      });

      expect(chart.notes[0].lane).toBe(0); // Corda 6 -> Lane 0 (Grave)
      expect(chart.notes[1].lane).toBe(5); // Corda 1 -> Lane 5 (Agudo)
      expect(chart.notes[0].lane).not.toBe(chart.notes[1].lane);
    });

    it('garante que a Corda 1 e Corda 6 NUNCA colidem na mesma lane (modo 5 pistas)', () => {
      const tabEvents: TabEvent[] = [
        { timestamp: 1.0, strings: [6] }, // Mi grave
        { timestamp: 2.0, strings: [1] }, // Mi agudo
      ];

      const chart = generateGameChart(tabEvents, {
        songId: 'anti_collision_5',
        title: 'Anti Collision 5',
        artist: 'OnTabs',
        bpm: 120,
        laneCount: 5,
        difficulty: 'expert',
        durationSeconds: 5,
      });

      expect(chart.notes[0].lane).toBe(0); // Corda 6 -> Lane 0
      expect(chart.notes[1].lane).toBe(4); // Corda 1 -> Lane 4
      expect(chart.notes[0].lane).not.toBe(chart.notes[1].lane);
    });

    it('preserva ambas as cordas em um acorde simultâneo das cordas 1 e 6 sem colisão', () => {
      const tabEvents: TabEvent[] = [
        { timestamp: 1.0, strings: [1, 6] }, // Acorde tocando Mizão e Mizinha juntos
      ];

      const chart = generateGameChart(tabEvents, {
        songId: 'chord_anti_collision',
        title: 'Chord Anti Collision',
        artist: 'OnTabs',
        bpm: 120,
        laneCount: 6,
        difficulty: 'expert',
        durationSeconds: 5,
      });

      expect(chart.notes[0].type).toBe('chord');
      expect(chart.notes[0].lanes).toHaveLength(2);
      expect(chart.notes[0].lanes).toContain(0); // Pista da 6ª corda
      expect(chart.notes[0].lanes).toContain(5); // Pista da 1ª corda
    });

    it('comprova matematicamente bijeção estrita nas 6 cordas físicas em modo 6 pistas (Rocksmith 1:1)', () => {
      // Cordas 1 a 6
      const strings = [1, 2, 3, 4, 5, 6];
      const mappedLanes = strings.map((s) => stringToLane(s, 6));

      // Cada corda deve ter uma pista única (sem repetições)
      const uniqueLanes = new Set(mappedLanes);
      expect(uniqueLanes.size).toBe(6);

      // A imagem deve ser exatamente {0, 1, 2, 3, 4, 5}
      expect(Array.from(uniqueLanes).sort()).toEqual([0, 1, 2, 3, 4, 5]);

      // Mapeamento físico decrescente (Grave à esquerda, Agudo à direita)
      expect(stringToLane(6, 6)).toBe(0); // 6ª corda (Low E) -> Lane 0
      expect(stringToLane(5, 6)).toBe(1); // 5ª corda (A)     -> Lane 1
      expect(stringToLane(4, 6)).toBe(2); // 4ª corda (D)     -> Lane 2
      expect(stringToLane(3, 6)).toBe(3); // 3ª corda (G)     -> Lane 3
      expect(stringToLane(2, 6)).toBe(4); // 2ª corda (B)     -> Lane 4
      expect(stringToLane(1, 6)).toBe(5); // 1ª corda (High E)-> Lane 5
    });

    it('preserva acordes polifônicos complexos de 4 e 6 cordas sem colapso de vozes', () => {
      // 1. Pestana completa de 6 cordas (Fá Maior: cordas 1, 2, 3, 4, 5, 6)
      const tabEvents6: TabEvent[] = [
        { timestamp: 0.5, strings: [1, 2, 3, 4, 5, 6] },
      ];
      const chart6 = generateGameChart(tabEvents6, {
        songId: 'full_barre_6',
        title: 'Full Barre 6',
        artist: 'Guitarist',
        bpm: 120,
        laneCount: 6,
        difficulty: 'expert',
        durationSeconds: 4,
      });

      expect(chart6.notes[0].type).toBe('chord');
      expect(chart6.notes[0].lanes).toHaveLength(6);
      expect(chart6.notes[0].lanes?.sort()).toEqual([0, 1, 2, 3, 4, 5]);

      // 2. Acorde de 4 cordas em modo 5 pistas com resolução dinâmica de colisões
      const tabEvents5: TabEvent[] = [
        { timestamp: 1.0, strings: [1, 2, 3, 4] }, // Cordas agudas
      ];
      const chart5 = generateGameChart(tabEvents5, {
        songId: 'poly_4_lane_5',
        title: 'Poly 4 Lane 5',
        artist: 'Guitarist',
        bpm: 120,
        laneCount: 5,
        difficulty: 'expert',
        durationSeconds: 4,
      });

      expect(chart5.notes[0].type).toBe('chord');
      // No modo 5 pistas, as 4 vozes devem receber pistas distintas sem perda
      expect(chart5.notes[0].lanes).toHaveLength(4);
      const lanesSet = new Set(chart5.notes[0].lanes);
      expect(lanesSet.size).toBe(4);
    });

    it('comprova matematicamente não-descarte de notas e conservação temporal (Δt = 0) em pestanas de 6 cordas no modo 5 pistas', () => {
      // Pestana completa de 6 cordas (Sol Maior: 3 5 5 4 3 3)
      const inputTimestamp = 2.456;
      const fullBarre6Event: TabEvent = {
        timestamp: inputTimestamp,
        strings: [1, 2, 3, 4, 5, 6],
        midiPitches: [43, 47, 50, 55, 59, 67], // G2, B2, D3, G3, B3, G4
      };

      // 1. Geração no Modo 5 Pistas Arcade
      const chart5 = generateGameChart([fullBarre6Event], {
        songId: 'proof_barre_5_lane',
        title: 'Mathematical Proof 5 Lanes',
        artist: 'Domain Math',
        bpm: 120,
        laneCount: 5,
        difficulty: 'expert',
        durationSeconds: 5,
      });

      expect(chart5.notes).toHaveLength(1);
      const note5 = chart5.notes[0];

      // Invariante 1: Conservação Temporal Estrita (Δt = 0)
      expect(note5.timestamp).toBe(inputTimestamp);
      expect(Math.abs(note5.timestamp - inputTimestamp)).toBe(0);

      // Invariante 2: Preservação Harmônica Integral das 6 Notas (Zero descarte acústico)
      expect(note5.midiPitches).toBeDefined();
      expect(note5.midiPitches).toHaveLength(6);
      expect(note5.midiPitches).toEqual([43, 47, 50, 55, 59, 67]);

      // Invariante 3: Saturação Completa da Esteira (Engajamento de todas as 5 pistas disponíveis)
      expect(note5.type).toBe('chord');
      expect(note5.lanes).toBeDefined();
      const uniqueLanes5 = new Set(note5.lanes);
      expect(uniqueLanes5.size).toBe(5);
      expect(Array.from(uniqueLanes5).sort()).toEqual([0, 1, 2, 3, 4]);

      // 2. Geração no Modo 6 Pistas Rocksmith 1:1
      const chart6 = generateGameChart([fullBarre6Event], {
        songId: 'proof_barre_6_lane',
        title: 'Mathematical Proof 6 Lanes',
        artist: 'Domain Math',
        bpm: 120,
        laneCount: 6,
        difficulty: 'expert',
        durationSeconds: 5,
      });

      expect(chart6.notes).toHaveLength(1);
      const note6 = chart6.notes[0];

      // Invariante 4: Bijeção Estrita no Modo 6 Pistas f(c) = 6 - c
      expect(note6.timestamp).toBe(inputTimestamp);
      expect(note6.midiPitches).toHaveLength(6);
      expect(note6.lanes).toHaveLength(6);
      expect(note6.lanes?.sort()).toEqual([0, 1, 2, 3, 4, 5]);

      // Invariante 5: Injetividade Garantida para qualquer subconjunto k <= 5 cordas no modo 5 pistas
      for (let k = 1; k <= 5; k++) {
        const subStrings = [1, 2, 3, 4, 5, 6].slice(0, k);
        const subEvent: TabEvent = {
          timestamp: 1.0,
          strings: subStrings,
          midiPitches: [40, 45, 50, 55, 59, 64].slice(0, k),
        };
        const subChart = generateGameChart([subEvent], {
          songId: `proof_inj_${k}`,
          title: `Injective Proof ${k}`,
          artist: 'Domain Math',
          bpm: 120,
          laneCount: 5,
          difficulty: 'expert',
          durationSeconds: 3,
        });

        if (k === 1) {
          expect(subChart.notes[0].type).toBe('note');
          expect(subChart.notes[0].lane).toBeDefined();
        } else {
          expect(subChart.notes[0].type).toBe('chord');
          const distinctLanes = new Set(subChart.notes[0].lanes);
          expect(distinctLanes.size).toBe(k); // Injetividade comprovada: k cordas -> k pistas distintas
        }
      }
    });
  });
});
