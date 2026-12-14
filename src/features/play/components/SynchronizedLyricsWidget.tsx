// src/features/play/components/SynchronizedLyricsWidget.tsx
// OnTabs 2.1 — Letra Sincronizada Opcional e Independente (Camada C - Seção 6 do Mandato)
//
// Posicionada na parte superior da experiência de reprodução:
// - Apresenta linhas com espaçamento confortável
// - Acompanha o tempo musical do AudioEngine em tempo real
// - Destaca a linha atual com leitura estável
// - Permite ocultar completamente a letra a qualquer momento
// - Preserva a área da tablatura e do Highway
// - Identifica a procedência e autorização legal

import React, { useMemo } from 'react';

export interface LyricLine {
  time: number;  // timestamp em segundos
  text: string;
}

interface SynchronizedLyricsWidgetProps {
  lyrics?: LyricLine[];
  currentTime: number;
  visible: boolean;
  onToggleVisible: () => void;
  provenance?: string;
}

export const SynchronizedLyricsWidget: React.FC<SynchronizedLyricsWidgetProps> = ({
  lyrics,
  currentTime,
  visible,
  onToggleVisible,
  provenance = 'Letra licenciada para estudo musical ou fornecida pelo usuário',
}) => {
  // Encontra a linha ativa com base no tempo atual
  const activeIndex = useMemo(() => {
    if (!lyrics || lyrics.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (currentTime >= lyrics[i].time) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, currentTime]);

  if (!lyrics || lyrics.length === 0) {
    return (
      <div
        style={{
          position: 'absolute',
          top: 10,
          right: 20,
          zIndex: 40,
          fontSize: 11,
          color: 'var(--text-muted, #71717a)',
          background: 'rgba(24, 24, 27, 0.75)',
          padding: '4px 10px',
          borderRadius: 6,
          border: '1px solid #27272a',
        }}
      >
        <span>Letra: Indisponível (Sem licença ou fonte autorizada)</span>
      </div>
    );
  }

  return (
    <div
      className="otp-lyrics-widget"
      data-testid="synchronized-lyrics"
      style={{
        position: 'absolute',
        top: 8,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 40,
        width: '90%',
        maxWidth: 680,
        pointerEvents: 'auto',
      }}
    >
      <div
        style={{
          background: 'rgba(15, 17, 23, 0.88)',
          backdropFilter: 'blur(8px)',
          borderRadius: 8,
          border: '1px solid rgba(63, 63, 70, 0.5)',
          padding: '6px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13 }}>🎤</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#e4e4e7', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Letra Sincronizada
            </span>
            <span style={{ fontSize: 10, color: '#a1a1aa' }}>· {provenance}</span>
          </div>

          <button
            onClick={onToggleVisible}
            data-testid="toggle-lyrics-btn"
            style={{
              background: visible ? 'rgba(56, 189, 248, 0.2)' : '#27272a',
              border: visible ? '1px solid #38bdf8' : '1px solid #3f3f46',
              color: visible ? '#38bdf8' : '#a1a1aa',
              fontSize: 10,
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 4,
              cursor: 'pointer',
            }}
          >
            {visible ? 'Ocultar Letra' : 'Mostrar Letra'}
          </button>
        </div>

        {visible && (
          <div style={{ marginTop: 4, textAlign: 'center', minHeight: 32 }}>
            {activeIndex >= 0 ? (
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#3ddc97', textShadow: '0 0 10px rgba(61, 220, 151, 0.4)' }}>
                  {lyrics[activeIndex].text}
                </div>
                {activeIndex + 1 < lyrics.length && (
                  <div style={{ fontSize: 12, color: '#a1a1aa', marginTop: 2 }}>
                    {lyrics[activeIndex + 1].text}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: '#a1a1aa', fontStyle: 'italic' }}>
                (Introdução Instrumental...)
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
