// src/components/StrummingPatternWidget.tsx
// Visualizador Interativo e Reprodutor Independente de Levadas e Dedilhados (Ultimate Guitar Style)
// Permite audição isolada da levada com síntese acústica dedicada, visualização de setas e subdivisões 16th.

import React, { useState, useEffect, useRef } from 'react';
import {
  StrummingPattern,
  FingerpickingPattern,
  resolveStrummingPattern,
  getSongFingerpickingPattern,
  playStrummingStrokeAudio,
} from '@/engine/strummingPattern';
import { TabChordEvent, TabNoteEvent } from '@/types/domain';

interface StrummingPatternWidgetProps {
  songId: string;
  songTitle?: string;
  songBpm?: number;
  currentChord?: TabChordEvent | null;
  /** Notas da tab: quando houver acordes suficientes, a levada é DERIVADA delas. */
  notes?: TabNoteEvent[];
}

export const StrummingPatternWidget: React.FC<StrummingPatternWidgetProps> = ({
  songId,
  songTitle,
  songBpm = 120,
  currentChord,
  notes,
}) => {
  const [pattern, setPattern] = useState<StrummingPattern | null>(() =>
    resolveStrummingPattern(songId, songTitle, notes, songBpm)
  );
  const [fingerpicking, setFingerpicking] = useState<FingerpickingPattern | null>(() =>
    getSongFingerpickingPattern(songId, songTitle)
  );

  const [activeMode, setActiveMode] = useState<'strumming' | 'fingerpicking'>('strumming');
  const [bpm, setBpm] = useState<number>(songBpm);
  const [isPlayingRhythm, setIsPlayingRhythm] = useState<boolean>(false);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(-1);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const loopTimerRef = useRef<number | null>(null);
  const isPlayingRef = useRef<boolean>(false);

  useEffect(() => {
    setPattern(resolveStrummingPattern(songId, songTitle, notes, songBpm));
    setFingerpicking(getSongFingerpickingPattern(songId, songTitle));
    setBpm(songBpm);
  }, [songId, songTitle, songBpm, notes]);

  // Limpeza de áudio ao desmontar
  useEffect(() => {
    return () => {
      stopRhythm();
    };
  }, []);

  const stopRhythm = () => {
    isPlayingRef.current = false;
    setIsPlayingRhythm(false);
    setCurrentStepIndex(-1);
    if (loopTimerRef.current) {
      clearInterval(loopTimerRef.current);
      loopTimerRef.current = null;
    }
  };

  const startRhythm = () => {
    if (!pattern) return;
    if (isPlayingRhythm) {
      stopRhythm();
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => null);
    }

    isPlayingRef.current = true;
    setIsPlayingRhythm(true);

    const secondsPerBeat = 60 / bpm;
    // Subdivisão em 16ths = 4 passos por beat
    const stepDurationMs = (secondsPerBeat / 4) * 1000;
    let step = 0;
    const totalSteps = pattern.strokes.length;

    // Frequências das cordas baseadas no acorde atual ou E standard
    const chordFreqs = currentChord?.frets
      ? [82.4, 110.0, 146.8, 196.0, 246.9, 329.6] // simplificado para violão padrão
      : [82.4, 110.0, 146.8, 196.0, 246.9, 329.6];

    const tick = () => {
      if (!isPlayingRef.current) return;
      setCurrentStepIndex(step);

      const stroke = pattern.strokes[step];
      if (stroke && stroke.direction !== 'rest' && audioCtxRef.current) {
        playStrummingStrokeAudio(
          audioCtxRef.current,
          stroke,
          chordFreqs,
          audioCtxRef.current.destination,
          audioCtxRef.current.currentTime
        );
      }

      step = (step + 1) % totalSteps;
    };

    tick();
    loopTimerRef.current = window.setInterval(tick, stepDurationMs);
  };

  // Diretiva 007: sem evidência nas notas, dizemos que não sabemos — sem padrão genérico por gênero
  if (!pattern) {
    return (
      <div data-testid="strumming-unknown" style={{ border: '1px solid #27272a', borderRadius: 12, padding: '14px 18px', marginBottom: 20, color: '#a1a1aa', fontSize: 13 }}>
        <strong style={{ color: '#e4e4e7' }}>Levada: não identificada.</strong>{' '}
        Esta tablatura não tem acordes suficientes para medir a levada, e não sugerimos padrões genéricos no lugar.
      </div>
    );
  }

  return (
    <div style={{
      background: 'linear-gradient(180deg, #13141f 0%, #0d0e15 100%)',
      border: '1px solid #27272a',
      borderRadius: 12,
      padding: '16px 20px',
      marginBottom: 20,
    }}>
      {/* Cabeçalho */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 20 }}>🎸</span>
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: '#f59e0b', display: 'flex', alignItems: 'center', gap: 8 }}>
              Padrão de Levada & Ritmo: {pattern.name}
              <span
                data-testid="strumming-provenance"
                style={{ marginLeft: 8, fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999,
                  background: pattern.provenance === 'DERIVED_FROM_NOTES' ? 'rgba(16,185,129,0.15)' : 'rgba(255,209,102,0.15)',
                  color: pattern.provenance === 'DERIVED_FROM_NOTES' ? '#10b981' : '#ffd166' }}
              >
                {pattern.provenance === 'DERIVED_FROM_NOTES'
                  ? `medida na tab · confiança ${Math.round((pattern.confidence ?? 0) * 100)}%`
                  : 'sugestão por gênero — não medida nesta música'}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Compasso {pattern.timeSignature} · Andamento {bpm} BPM · Subdivisão em semicolcheias ({pattern.subdivisionType})
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {fingerpicking && (
            <div style={{ display: 'flex', background: '#18181b', borderRadius: 6, padding: 2, border: '1px solid #3f3f46' }}>
              <button
                onClick={() => setActiveMode('strumming')}
                style={{
                  background: activeMode === 'strumming' ? '#27272a' : 'transparent',
                  color: activeMode === 'strumming' ? '#f59e0b' : '#a1a1aa',
                  border: 'none',
                  borderRadius: 4,
                  padding: '4px 10px',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Batida (Strumming)
              </button>
              <button
                onClick={() => setActiveMode('fingerpicking')}
                style={{
                  background: activeMode === 'fingerpicking' ? '#10b981' : 'transparent',
                  color: activeMode === 'fingerpicking' ? '#000' : '#a1a1aa',
                  border: 'none',
                  borderRadius: 4,
                  padding: '4px 10px',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Dedilhado (P-I-M-A)
              </button>
            </div>
          )}

          {/* Ajuste de BPM da Levada */}
          <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
            BPM:
            <input
              type="number"
              min={40}
              max={240}
              value={bpm}
              onChange={(e) => setBpm(parseInt(e.target.value, 10) || 120)}
              style={{
                width: 56,
                background: '#18181b',
                border: '1px solid #3f3f46',
                color: '#f59e0b',
                borderRadius: 4,
                padding: '3px 6px',
                fontSize: 12,
                fontWeight: 700,
                textAlign: 'center',
              }}
            />
          </label>

          {/* Botão Ouvir Só a Levada */}
          <button
            onClick={startRhythm}
            style={{
              background: isPlayingRhythm ? '#ef4444' : '#f59e0b',
              color: '#000',
              fontWeight: 800,
              fontSize: 12,
              padding: '6px 14px',
              borderRadius: 6,
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {isPlayingRhythm ? '⏹ Parar Levada' : '▶ Ouvir Só a Levada'}
          </button>
        </div>
      </div>

      <p style={{ margin: '0 0 12px 0', fontSize: 12, color: '#d4d4d8', lineHeight: 1.5 }}>
        {pattern.description}
      </p>

      {/* Grid de Subdivisão Rítmica Estilo Ultimate Guitar */}
      {activeMode === 'strumming' ? (
        <div style={{
          background: '#0a0a10',
          border: '1px solid #27272a',
          borderRadius: 8,
          padding: '12px 14px',
          overflowX: 'auto',
        }}>
          <div style={{ display: 'flex', minWidth: 620, justifyContent: 'space-between', gap: 4 }}>
            {pattern.strokes.map((stroke, idx) => {
              const isCurrent = isPlayingRhythm && currentStepIndex === idx;
              const isDown = stroke.direction === 'down' || stroke.direction === 'muted_down';
              const isUp = stroke.direction === 'up' || stroke.direction === 'muted_up';
              const isMuted = stroke.direction === 'muted_down' || stroke.direction === 'muted_up';
              const isRest = stroke.direction === 'rest';

              return (
                <div
                  key={idx}
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    background: isCurrent ? 'rgba(245, 158, 11, 0.25)' : 'rgba(255, 255, 255, 0.02)',
                    border: isCurrent ? '1px solid #f59e0b' : '1px solid rgba(255, 255, 255, 0.05)',
                    borderRadius: 6,
                    padding: '8px 2px',
                    transition: 'all 0.08s ease',
                  }}
                >
                  {/* Linha 1: Subdivisão de Tempo (1, e, &, a) */}
                  <span style={{ fontSize: 10, fontWeight: 700, color: stroke.subdivisionIndex % 4 === 0 ? '#f4f4f5' : '#a1a1aa', marginBottom: 6 }}>
                    {stroke.subdivision}
                  </span>

                  {/* Linha 2: Seta de Palhetada */}
                  <div style={{
                    width: 32,
                    height: 32,
                    borderRadius: 6,
                    background: isCurrent ? '#f59e0b' : isRest ? 'transparent' : '#1f202a',
                    color: isCurrent ? '#000' : isRest ? '#52525b' : '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: isRest ? 14 : 18,
                    fontWeight: 900,
                    marginBottom: 4,
                  }}>
                    {isDown && (isMuted ? '↓x' : '↓')}
                    {isUp && (isMuted ? '↑x' : '↑')}
                    {isRest && '—'}
                  </div>

                  {/* Linha 3: Marcador de Acentuação */}
                  <span style={{ fontSize: 11, fontWeight: 900, color: stroke.accent ? '#f59e0b' : 'transparent', height: 14 }}>
                    {stroke.accent ? '>' : ''}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Legenda Explicativa */}
          <div style={{ display: 'flex', gap: 16, marginTop: 10, fontSize: 11, color: '#a1a1aa', borderTop: '1px solid #1f2028', paddingTop: 8, flexWrap: 'wrap' }}>
            <span><strong style={{ color: '#fff' }}>↓</strong> Batida para Baixo</span>
            <span><strong style={{ color: '#fff' }}>↑</strong> Batida para Cima</span>
            <span><strong style={{ color: '#f59e0b' }}>↓x / ↑x</strong> Batida Abafada (Chuk / Palm Mute)</span>
            <span><strong style={{ color: '#f59e0b' }}>&gt;</strong> Acentuação Dinâmica</span>
            <span><strong style={{ color: '#a1a1aa' }}>—</strong> Pausa / Sem ataque</span>
          </div>
        </div>
      ) : (
        /* Modo Dedilhado (Fingerpicking P-I-M-A) */
        <div style={{
          background: '#0a0a10',
          border: '1px solid #27272a',
          borderRadius: 8,
          padding: '14px',
        }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#10b981', marginBottom: 6 }}>
            {fingerpicking?.name}
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '0 0 10px 0' }}>
            {fingerpicking?.description}
          </p>

          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 6 }}>
            {fingerpicking?.attacks.map((att, idx) => (
              <div
                key={idx}
                style={{
                  background: '#18181b',
                  border: '1px solid #3f3f46',
                  borderRadius: 6,
                  padding: '6px 12px',
                  textAlign: 'center',
                  minWidth: 60,
                }}
              >
                <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Tempo {att.subdivision}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: att.isThumbBass ? '#f59e0b' : '#38bdf8' }}>
                  Corda {att.stringNumber}
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#10b981' }}>
                  Dedo: {att.finger?.toUpperCase()}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
