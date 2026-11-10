// src/components/__tests__/AlphaTabViewer.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AlphaTabViewer } from '../AlphaTabViewer';
import { Tab } from '@/types/domain';

// Mock do @coderline/alphatab para ambiente SSR / Headless
vi.mock('@coderline/alphatab', () => {
  return {
    LayoutMode: {
      Page: 0,
      Horizontal: 1,
      Parchment: 2,
    },
    StaveProfile: {
      Default: 0,
      ScoreTab: 1,
      Score: 2,
      Tab: 3,
      TabMixed: 4,
    },
    Settings: vi.fn().mockImplementation(() => ({
      core: {},
      display: {},
      player: {},
    })),
    AlphaTabApi: vi.fn().mockImplementation(() => ({
      renderFinished: { on: vi.fn() },
      error: { on: vi.fn() },
      tex: vi.fn(),
      destroy: vi.fn(),
      print: vi.fn(),
      timePosition: 0,
    })),
  };
});

describe('AlphaTabViewer Component', () => {
  const mockTab: Tab = {
    id: 'test_score',
    title: 'Sultans of Swing',
    artist: 'Dire Straits',
    instrument: 'guitar',
    tuning: ['E', 'B', 'G', 'D', 'A', 'E'],
    bpm: 148,
    durationSeconds: 120,
    difficulty: 'advanced',
    sections: [],
    notes: [
      { timestamp: 0.0, stringNumber: 3, fret: 7, duration: 0.5 },
      { timestamp: 0.5, stringNumber: 2, fret: 8, duration: 0.5 },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    source: 'manual',
  };

  it('renderiza os controles da notação e cabeçalho com metadados da música', () => {
    const html = renderToStaticMarkup(<AlphaTabViewer tab={mockTab} />);

    expect(html).toContain('Notação &amp; Tablatura Oficial');
    expect(html).toContain('Sultans of Swing — Dire Straits');
    expect(html).toContain('Partitura + Tab');
    expect(html).toContain('Apenas Tab');
    expect(html).toContain('Apenas Partitura');
    expect(html).toContain('alpha-tab-surface');
  });

  it('renderiza os botões de controle de zoom e layout', () => {
    const html = renderToStaticMarkup(<AlphaTabViewer tab={mockTab} />);

    expect(html).toContain('Vertical');
    expect(html).toContain('Horizontal');
    expect(html).toContain('100%');
    expect(html).toContain('Imprimir');
  });
});
