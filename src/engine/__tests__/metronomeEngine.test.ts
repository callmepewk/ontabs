// src/engine/__tests__/metronomeEngine.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MetronomeEngine } from '../metronomeEngine';

describe('MetronomeEngine — Motor de Metrônomo Auditivo e Autônomo', () => {
  let metronome: MetronomeEngine;

  beforeEach(() => {
    metronome = MetronomeEngine.getInstance();
    metronome.stop();
    metronome.setBpm(120);
    metronome.setTimeSignature('4/4');
    metronome.setVolume(0.8);
    metronome.resetTap();
  });

  it('1. Garante singleton e parâmetros padrão', () => {
    const inst1 = MetronomeEngine.getInstance();
    const inst2 = MetronomeEngine.getInstance();
    expect(inst1).toBe(inst2);
    expect(inst1.getBpm()).toBe(120);
    expect(inst1.getTimeSignature()).toBe('4/4');
    expect(inst1.getBeatsPerMeasure()).toBe(4);
    expect(inst1.getVolume()).toBe(0.8);
    expect(inst1.getIsRunning()).toBe(false);
  });

  it('2. Altera andamento respeitando limites seguros (30 a 320 BPM)', () => {
    metronome.setBpm(60);
    expect(metronome.getBpm()).toBe(60);

    metronome.setBpm(15);
    expect(metronome.getBpm()).toBe(30);

    metronome.setBpm(400);
    expect(metronome.getBpm()).toBe(320);
  });

  it('3. Suporta fórmulas de compasso 4/4, 3/4, 2/4 e 6/8', () => {
    metronome.setTimeSignature('3/4');
    expect(metronome.getBeatsPerMeasure()).toBe(3);

    metronome.setTimeSignature('2/4');
    expect(metronome.getBeatsPerMeasure()).toBe(2);

    metronome.setTimeSignature('6/8');
    expect(metronome.getBeatsPerMeasure()).toBe(6);

    metronome.setTimeSignature('4/4');
    expect(metronome.getBeatsPerMeasure()).toBe(4);
  });

  it('4. Controla volume independente de 0.0 a 1.5', () => {
    metronome.setVolume(0.5);
    expect(metronome.getVolume()).toBe(0.5);

    metronome.setVolume(-0.2);
    expect(metronome.getVolume()).toBe(0);

    metronome.setVolume(2.0);
    expect(metronome.getVolume()).toBe(1.5);
  });

  it('5. Tap Tempo calcula o BPM correto com base em pulsos sucessivos', () => {
    vi.useFakeTimers();
    try {
      metronome.resetTap();

      // Simula 4 batidas a cada 500ms (120 BPM)
      metronome.tap();
      vi.advanceTimersByTime(500);
      metronome.tap();
      vi.advanceTimersByTime(500);
      metronome.tap();
      vi.advanceTimersByTime(500);
      const bpm = metronome.tap();

      expect(bpm).toBeCloseTo(120, 0);
      expect(metronome.getBpm()).toBe(120);
    } finally {
      vi.useRealTimers();
    }
  });

  it('6. Sincroniza batidas com cursor de reprodução contínuo (syncTick)', () => {
    const lastBeatRef = { current: -1 };
    metronome.setBpm(120); // 0.5s por batida
    metronome.setTimeSignature('4/4');

    // Em t=0s -> beat 1
    const b0 = metronome.syncTick(0.0, lastBeatRef);
    expect(b0).toBe(1);

    // Em t=0.2s -> ainda no mesmo beat, não redispara
    const b0_same = metronome.syncTick(0.2, lastBeatRef);
    expect(b0_same).toBe(1);

    // Em t=0.55s -> cruzou para beat 2
    const b1 = metronome.syncTick(0.55, lastBeatRef);
    expect(b1).toBe(2);

    // Em t=1.05s -> beat 3
    const b2 = metronome.syncTick(1.05, lastBeatRef);
    expect(b2).toBe(3);

    // Em t=1.55s -> beat 4
    const b3 = metronome.syncTick(1.55, lastBeatRef);
    expect(b3).toBe(4);

    // Em t=2.05s -> compasso novo, volta para beat 1
    const b4 = metronome.syncTick(2.05, lastBeatRef);
    expect(b4).toBe(1);
  });

  it('7. Notifica ouvintes visuais via subscribe', () => {
    const beats: Array<{ beat: number; isDownbeat: boolean }> = [];
    const unsubscribe = metronome.subscribe((beat, isDownbeat) => {
      beats.push({ beat, isDownbeat });
    });

    metronome.playClick(1);
    metronome.playClick(2);

    expect(beats.length).toBe(2);
    expect(beats[0]).toEqual({ beat: 1, isDownbeat: true });
    expect(beats[1]).toEqual({ beat: 2, isDownbeat: false });

    unsubscribe();
    metronome.playClick(3);
    expect(beats.length).toBe(2);
  });
});
