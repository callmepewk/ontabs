// src/components/__tests__/SynchronizedTabPlayer.test.tsx
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SynchronizedTabPlayer } from '../SynchronizedTabPlayer';
import { Tab } from '@/types/domain';

const sampleTab: Tab = {
  id: 'tab_test_sync',
  songId: 'song_test_sync',
  title: 'Blackbird Practice Tab',
  artist: 'The Beatles',
  instrument: 'guitar',
  tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
  bpm: 94,
  durationSeconds: 138,
  difficulty: 'medium',
  sections: [],
  notes: [
    { timestamp: 0.0, stringNumber: 5, strings: [5], fret: 0, duration: 0.5 }, // A2
    { timestamp: 0.0, stringNumber: 2, strings: [2], fret: 0, duration: 0.5 }, // B3
    { timestamp: 0.5, stringNumber: 5, strings: [5], fret: 2, duration: 0.5 }, // B2
    { timestamp: 0.5, stringNumber: 2, strings: [2], fret: 1, duration: 0.5 }, // C4
  ],
  chords: [
    { name: 'G', timestamp: 0.0, frets: [3, 2, 0, 0, 0, 3] },
    { name: 'Am7', timestamp: 0.5, frets: ['x', 0, 2, 0, 1, 0] },
  ],
  createdAt: '2026-11-07T12:00:00.000Z',
  updatedAt: '2026-11-07T12:00:00.000Z',
  source: 'manual',
};

describe('SynchronizedTabPlayer — Estúdio de Tablatura e Editor Profissional', () => {
  beforeAll(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('1. Renderiza o estúdio interativo com cabeçalho de tablatura e BPM oficial', () => {
    const html = renderToStaticMarkup(<SynchronizedTabPlayer initialTab={sampleTab} />);

    expect(html).toContain('Blackbird Practice Tab');
    expect(html).toContain('94 BPM');
    expect(html).toContain('4 notas');
    expect(html).toContain('2 acordes');
    expect(html).toContain('Guitarra Elétrica');
  });

  it('2. Apresenta o Metrônomo Auditivo Soberano com controles independentes e LEDs', () => {
    const html = renderToStaticMarkup(<SynchronizedTabPlayer initialTab={sampleTab} />);

    expect(html).toContain('data-testid="metronome-control-bar"');
    expect(html).toContain('data-testid="metronome-toggle-btn"');
    expect(html).toContain('Volume Metrônomo:');
    expect(html).toContain('Compasso:');
    expect(html).toContain('Tap Tempo');
  });

  it('3. Renderiza o botão de alternância para o Modo Editor Profissional', () => {
    const html = renderToStaticMarkup(<SynchronizedTabPlayer initialTab={sampleTab} />);

    expect(html).toContain('data-testid="toggle-editor-mode-btn"');
    expect(html).toContain('Ativar Modo Editor');
  });

  it('4. Renderiza as cordas da tablatura com afinação e notas mapeadas', () => {
    const html = renderToStaticMarkup(<SynchronizedTabPlayer initialTab={sampleTab} />);

    expect(html).toContain('E4|');
    expect(html).toContain('B3|');
    expect(html).toContain('G3|');
    expect(html).toContain('D3|');
    expect(html).toContain('A2|');
    expect(html).toContain('E2|');
  });

  it('5. Renderiza a barra de transporte com Play, Stop, Loop e Velocidade', () => {
    const html = renderToStaticMarkup(<SynchronizedTabPlayer initialTab={sampleTab} />);

    expect(html).toContain('data-testid="play-pause-btn"');
    expect(html).toContain('Stop');
    expect(html).toContain('Loop');
    expect(html).toContain('Velocidade:');
  });

  it('6. Garante ausência absoluta de geradores automáticos de teclado ou buzinas', () => {
    const html = renderToStaticMarkup(<SynchronizedTabPlayer initialTab={sampleTab} />);

    // Não deve haver menção a casio, buzina ou acompanhamento forçado
    expect(html).not.toContain('Casio');
    expect(html).not.toContain('buzina');
    expect(html).not.toContain('toy-synth');
  });
});
