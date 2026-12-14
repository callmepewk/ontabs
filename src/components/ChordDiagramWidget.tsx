// src/components/ChordDiagramWidget.tsx
// Componente de renderização visual de diagramas de acordes (Chord Boxes) com feedback sonoro interativo.

import React from 'react';
import { TabChordEvent } from '@/types/domain';
import { parseChordSymbol } from '@/engine/activeListener';
import { CHROMATIC_SHARPS } from '@/engine/notes';

interface ChordDiagramWidgetProps {
  chord: TabChordEvent;
  isActive?: boolean;
  onPlay?: (chord: TabChordEvent) => void;
}

export const ChordDiagramWidget: React.FC<ChordDiagramWidgetProps> = ({
  chord,
  isActive = false,
  onPlay,
}) => {
  // Diretiva 007: antes, sem casas definidas, desenhava SEMPRE x02210 (Lá menor) para qualquer acorde.
  // Agora mostra as notas do acorde e diz que o diagrama não está disponível — nunca um desenho errado.
  if (!chord.frets || chord.frets.length !== 6) {
    const parsed = parseChordSymbol(chord.name);
    const tones = parsed ? parsed.intervals.map((i) => CHROMATIC_SHARPS[(parsed.rootPc + i) % 12]).join(' · ') : null;
    return (
      <div
        data-testid="chord-diagram-unavailable"
        onClick={() => onPlay?.(chord)}
        title={`Tocar acorde ${chord.name}`}
        style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', padding: '8px 10px', minWidth: 90,
          background: isActive ? 'rgba(16, 185, 129, 0.15)' : '#18181b', border: isActive ? '2px solid #10b981' : '1px solid #27272a',
          borderRadius: 8, cursor: 'pointer', userSelect: 'none' }}
      >
        <div style={{ fontWeight: 800, fontSize: 13, color: isActive ? '#10b981' : '#f4f4f5', marginBottom: 4 }}>{chord.name}</div>
        {tones && <div style={{ fontSize: 12, color: '#d4d4d8' }}>{tones}</div>}
        <div style={{ fontSize: 10, color: '#a1a1aa', marginTop: 4 }}>diagrama indisponível</div>
      </div>
    );
  }
  const frets = chord.frets;
  const baseFret = chord.baseFret || 1;

  // Encontra o range de trastes a desenhar (geralmente 4 trastes a partir de baseFret)
  const numFrets = 4;
  const stringPositions = [12, 26, 40, 54, 68, 82]; // 6 cordas: 6 (E grave) a 1 (E agudo)
  const fretLines = [24, 42, 60, 78, 96];

  return (
    <div
      onClick={() => onPlay?.(chord)}
      title={`Tocar acorde ${chord.name}`}
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '8px 10px',
        background: isActive ? 'rgba(16, 185, 129, 0.15)' : '#18181b',
        border: isActive ? '2px solid #10b981' : '1px solid #27272a',
        borderRadius: 8,
        cursor: 'pointer',
        transition: 'all 0.15s ease',
        boxShadow: isActive ? '0 0 12px rgba(16, 185, 129, 0.4)' : 'none',
        minWidth: 90,
        userSelect: 'none',
      }}
    >
      <div style={{ fontWeight: 800, fontSize: 13, color: isActive ? '#10b981' : '#f4f4f5', marginBottom: 4 }}>
        {chord.name}
      </div>

      <svg width="94" height="106" viewBox="0 0 94 106">
        {/* Nut (Pestana inicial) se baseFret === 1 */}
        {baseFret === 1 ? (
          <line x1="12" y1="24" x2="82" y2="24" stroke="#e4e4e7" strokeWidth="3" />
        ) : (
          <>
            <line x1="12" y1="24" x2="82" y2="24" stroke="#52525b" strokeWidth="1" />
            <text x="2" y="38" fill="#a1a1aa" fontSize="10" fontWeight="bold">
              {baseFret}ª
            </text>
          </>
        )}

        {/* Linhas de Trastes */}
        {fretLines.map((y, idx) => (
          <line key={idx} x1="12" y1={y} x2="82" y2={y} stroke="#3f3f46" strokeWidth="1" />
        ))}

        {/* Linhas de Cordas */}
        {stringPositions.map((x, idx) => (
          <line key={idx} x1={x} y1="24" x2={x} y2="96" stroke="#52525b" strokeWidth={idx === 0 ? 1.8 : idx === 5 ? 0.8 : 1.2} />
        ))}

        {/* Marcadores de cordas abertas (O), mudas (X) ou dedos no traste */}
        {frets.map((fretVal, strIdx) => {
          const x = stringPositions[strIdx];
          if (fretVal === 'x' || fretVal === -1) {
            return (
              <text key={strIdx} x={x} y="16" fill="#ef4444" fontSize="11" fontWeight="bold" textAnchor="middle">
                ✕
              </text>
            );
          }
          if (fretVal === 0) {
            return (
              <circle key={strIdx} cx={x} cy="14" r="3.5" fill="none" stroke="#10b981" strokeWidth="1.5" />
            );
          }

          const relativeFret = (Number(fretVal) - baseFret) + 1;
          if (relativeFret >= 1 && relativeFret <= numFrets) {
            const y = 24 + (relativeFret - 0.5) * 18;
            return (
              <circle
                key={strIdx}
                cx={x}
                cy={y}
                r="5.5"
                fill={isActive ? '#10b981' : '#38bdf8'}
                stroke="#fff"
                strokeWidth="1"
              />
            );
          }
          return null;
        })}
      </svg>
    </div>
  );
};
