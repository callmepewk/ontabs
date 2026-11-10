// src/components/AlphaTabViewer.tsx
// OnTabs AlphaTab Professional Notation & Tablature Engine
// Replaces amateurish CSS percentage divs with authentic musical engraving (AlphaTab)

import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as alphaTab from '@coderline/alphatab';
import { Tab, TabNoteEvent } from '@/types/domain';
import { tabToAlphaTex } from '@/engine/notation/alphaTexAdapter';

export interface AlphaTabViewerProps {
  tab: Tab;
  currentTime?: number;
  isPlaying?: boolean;
  onSeek?: (seconds: number) => void;
  onNoteSelect?: (note: TabNoteEvent, index: number) => void;
  initialLayout?: 'page' | 'horizontal';
  initialStaveProfile?: 'score-tab' | 'tab' | 'score';
  className?: string;
}

export const AlphaTabViewer: React.FC<AlphaTabViewerProps> = ({
  tab,
  currentTime = 0,
  isPlaying: _isPlaying = false,
  onSeek: _onSeek,
  onNoteSelect: _onNoteSelect,
  initialLayout = 'page',
  initialStaveProfile = 'score-tab',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<alphaTab.AlphaTabApi | null>(null);

  const [layoutMode, setLayoutMode] = useState<'page' | 'horizontal'>(initialLayout);
  const [staveProfile, setStaveProfile] = useState<'score-tab' | 'tab' | 'score'>(initialStaveProfile);
  const [zoom, setZoom] = useState<number>(1.0);
  const [isRendered, setIsRendered] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Mapeamento dos perfis para enum do AlphaTab
  const getAlphaTabStaveProfile = (profile: 'score-tab' | 'tab' | 'score') => {
    switch (profile) {
      case 'tab':
        return alphaTab.StaveProfile.Tab;
      case 'score':
        return alphaTab.StaveProfile.Score;
      case 'score-tab':
      default:
        return alphaTab.StaveProfile.ScoreTab;
    }
  };

  const getAlphaTabLayoutMode = (mode: 'page' | 'horizontal') => {
    return mode === 'horizontal' ? alphaTab.LayoutMode.Horizontal : alphaTab.LayoutMode.Page;
  };

  // Inicialização do AlphaTabApi
  useEffect(() => {
    if (!containerRef.current) return;

    try {
      // Destruir instância anterior se existir
      if (apiRef.current) {
        apiRef.current.destroy();
        apiRef.current = null;
      }

      const settings: alphaTab.Settings = new alphaTab.Settings();
      settings.core.engine = 'svg';
      settings.core.useWorkers = false; // Compatibilidade em todos os navegadores
      settings.display.layoutMode = getAlphaTabLayoutMode(layoutMode);
      settings.display.staveProfile = getAlphaTabStaveProfile(staveProfile);
      settings.display.scale = zoom;
      settings.player.enablePlayer = false; // Usamos o motor de áudio master do OnTabs para playback

      const api = new alphaTab.AlphaTabApi(containerRef.current, settings as any);
      apiRef.current = api;

      api.renderFinished.on(() => {
        setIsRendered(true);
      });

      api.error.on((err) => {
        console.error('[AlphaTabViewer] Erro no AlphaTab:', err);
        setErrorMessage(err.message || 'Erro ao renderizar partitura');
      });

      // Renderizar a partitura via AlphaTex
      const tex = tabToAlphaTex(tab);
      api.tex(tex);
    } catch (err: any) {
      console.warn('[AlphaTabViewer] Falha de inicialização:', err);
      setErrorMessage(err.message || 'Ambiente incompatível com renderização SVG');
    }

    return () => {
      if (apiRef.current) {
        try {
          apiRef.current.destroy();
        } catch (err) {
          void err;
        }
        apiRef.current = null;
      }
    };
  }, [tab, layoutMode, staveProfile, zoom]);

  // Sincronização do cursor visual de reprodução com o tempo do player
  useEffect(() => {
    if (!apiRef.current || !isRendered) return;

    try {
      const timeMs = currentTime * 1000;
      apiRef.current.timePosition = timeMs;
    } catch (err) {
      void err;
      // timePosition pode falhar se o score ainda não tiver bounds mapeados
    }
  }, [currentTime, isRendered]);

  const handlePrint = useCallback(() => {
    if (apiRef.current) {
      apiRef.current.print();
    }
  }, []);

  return (
    <div
      className={`alpha-tab-viewer-container flex flex-col bg-zinc-950 border border-zinc-800 rounded-xl overflow-hidden shadow-2xl ${className}`}
      style={{ minHeight: 420 }}
    >
      {/* Barra de Ferramentas de Notação */}
      <div className="flex flex-wrap items-center justify-between px-4 py-2 bg-zinc-900 border-b border-zinc-800 text-xs text-zinc-300 gap-2">
        <div className="flex items-center space-x-2">
          <span className="font-semibold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Notação & Tablatura Oficial
          </span>
          <span className="text-zinc-600">|</span>
          <span className="text-zinc-400">
            {tab.title} — {tab.artist} ({tab.bpm || 120} BPM)
          </span>
        </div>

        <div className="flex items-center space-x-3">
          {/* Modo de Clave/Pautas */}
          <div className="flex rounded-lg bg-zinc-800 p-0.5 border border-zinc-700">
            <button
              type="button"
              onClick={() => setStaveProfile('score-tab')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                staveProfile === 'score-tab' ? 'bg-emerald-600 text-white font-medium' : 'hover:text-white'
              }`}
            >
              Partitura + Tab
            </button>
            <button
              type="button"
              onClick={() => setStaveProfile('tab')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                staveProfile === 'tab' ? 'bg-emerald-600 text-white font-medium' : 'hover:text-white'
              }`}
            >
              Apenas Tab
            </button>
            <button
              type="button"
              onClick={() => setStaveProfile('score')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                staveProfile === 'score' ? 'bg-emerald-600 text-white font-medium' : 'hover:text-white'
              }`}
            >
              Apenas Partitura
            </button>
          </div>

          {/* Layout Mode */}
          <div className="flex rounded-lg bg-zinc-800 p-0.5 border border-zinc-700">
            <button
              type="button"
              onClick={() => setLayoutMode('page')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                layoutMode === 'page' ? 'bg-zinc-700 text-white' : 'hover:text-white'
              }`}
              title="Layout em Páginas Verticais"
            >
              Vertical
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('horizontal')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                layoutMode === 'horizontal' ? 'bg-zinc-700 text-white' : 'hover:text-white'
              }`}
              title="Layout em Faixa Horizontal Contínua"
            >
              Horizontal
            </button>
          </div>

          {/* Zoom */}
          <div className="flex items-center space-x-1 bg-zinc-800 px-2 py-0.5 rounded-lg border border-zinc-700">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, z - 0.15))}
              className="px-1.5 py-0.5 hover:text-white"
              title="Diminuir Zoom"
            >
              -
            </button>
            <span className="w-10 text-center font-mono">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.0, z + 0.15))}
              className="px-1.5 py-0.5 hover:text-white"
              title="Aumentar Zoom"
            >
              +
            </button>
          </div>

          {/* Imprimir / Salvar PDF */}
          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 rounded-lg transition-colors flex items-center gap-1"
            title="Exportar ou Imprimir Notação Musical (PDF)"
          >
            Imprimir
          </button>
        </div>
      </div>

      {/* Área de Renderização da Notação */}
      <div
        className="alpha-tab-scroll-wrapper relative flex-1 p-6 overflow-auto bg-[#1a1a1c] flex justify-center"
        style={{ minHeight: 360 }}
      >
        {errorMessage && (
          <div className="p-4 bg-red-950/50 border border-red-800 text-red-200 rounded-lg my-auto text-center max-w-md">
            <p className="font-semibold mb-1">Aviso na Notação Musical</p>
            <p className="text-xs text-red-300">{errorMessage}</p>
          </div>
        )}

        <div
          ref={containerRef}
          className="alpha-tab-surface w-full max-w-5xl"
          style={{ minHeight: 320 }}
        />
      </div>
    </div>
  );
};
