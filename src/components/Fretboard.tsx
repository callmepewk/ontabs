// src/components/Fretboard.tsx
// Diretiva 011 (Fase C): o braço do instrumento. Antes, o modo Play de guitarra e baixo era só uma "highway" de
// pistas acionadas por teclas do computador (A S D J K L): a casa de cada nota não aparecia em lugar nenhum e o
// instrumento virava um teclado genérico. Aqui cada nota da tablatura aparece na corda e na casa reais,
// sincronizada com o mesmo relógio da reprodução, e qualquer casa pode ser tocada (som do próprio instrumento) e
// identificada (nome da nota).
import { useMemo, useState } from 'react';
import { INSTRUMENT_CONFIGS, parseTuningToMidi } from '@/engine/tunings';

export interface FretboardNote {
  timestamp: number;
  stringNumber?: number; // 1 = corda mais aguda
  fret?: number;
  duration?: number; // segundos
}

export interface FretboardProps {
  instrument: string;
  tuning: string[]; // grave → aguda, ex.: ['E2','A2','D3','G3','B3','E4']
  notes: FretboardNote[];
  currentTime: number;
  lookaheadSeconds?: number;
  /** Toca a nota clicada (MIDI). Sem isto, o clique só identifica a nota. */
  onPlayNote?: (midi: number, stringNumber: number, fret: number) => void;
  compact?: boolean;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function midiName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

/** Afinação em MIDI (grave → aguda); usa a padrão do instrumento quando a tab só traz letras sem oitava. */
export function tuningToMidi(instrument: string, tuning: string[]): number[] {
  try {
    const m = parseTuningToMidi(tuning);
    if (m.length && m.every((v) => Number.isFinite(v))) return m;
  } catch { /* sem oitava: cai no padrão */ }
  const cfg = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS.guitar;
  const def = cfg?.defaultTuningMidi ?? [40, 45, 50, 55, 59, 64];
  return tuning.length && tuning.length !== def.length ? def.slice(-tuning.length) : def;
}

const INLAYS = [3, 5, 7, 9, 15, 17, 19, 21];

export function Fretboard({ instrument, tuning, notes, currentTime, lookaheadSeconds = 2, onPlayNote, compact }: FretboardProps) {
  const tuningMidi = useMemo(() => tuningToMidi(instrument, tuning), [instrument, tuning]);
  const stringCount = tuningMidi.length;
  const maxNoteFret = useMemo(() => notes.reduce((m, n) => Math.max(m, n.fret ?? 0), 0), [notes]);
  const fretCount = Math.min(24, Math.max(12, maxNoteFret + 2));
  const [lastPlayed, setLastPlayed] = useState<{ stringNumber: number; fret: number; midi: number } | null>(null);

  const playable = useMemo(
    () => notes.filter((n) => typeof n.stringNumber === 'number' && typeof n.fret === 'number' && n.stringNumber >= 1 && n.stringNumber <= stringCount),
    [notes, stringCount],
  );
  const active = playable.filter((n) => currentTime >= n.timestamp && currentTime < n.timestamp + Math.max(n.duration ?? 0.25, 0.12));
  const upcoming = playable.filter((n) => n.timestamp > currentTime && n.timestamp <= currentTime + lookaheadSeconds);

  // Geometria: corda 1 (aguda) em cima, como na tablatura
  const W = 1000;
  const left = 46;
  const right = 12;
  const top = 18;
  const rowH = compact ? 22 : 28;
  const H = top * 2 + rowH * (stringCount - 1) + 16;
  const fretW = (W - left - right) / fretCount;
  const xFret = (f: number) => left + f * fretW;
  const xNote = (f: number) => (f === 0 ? left - 18 : left + (f - 0.5) * fretW);
  const yString = (s: number) => top + (s - 1) * rowH;
  const midiAt = (s: number, f: number) => tuningMidi[stringCount - s] + f;

  const handleClick = (s: number, f: number) => {
    const midi = midiAt(s, f);
    setLastPlayed({ stringNumber: s, fret: f, midi });
    onPlayNote?.(midi, s, f);
  };

  return (
    <div data-testid="fretboard" data-instrument={instrument} data-strings={stringCount} style={{ width: '100%' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`Braço do instrumento: ${stringCount} cordas, ${fretCount} casas`} style={{ display: 'block', background: '#2a1d14', borderRadius: 8 }}>
        {/* casas e marcações */}
        {Array.from({ length: fretCount + 1 }, (_, f) => (
          <line key={`f${f}`} x1={xFret(f)} x2={xFret(f)} y1={top - 8} y2={yString(stringCount) + 8} stroke={f === 0 ? '#e8e2d0' : '#9a8f7a'} strokeWidth={f === 0 ? 5 : 1.5} />
        ))}
        {INLAYS.filter((f) => f <= fretCount).map((f) => (
          <circle key={`i${f}`} cx={left + (f - 0.5) * fretW} cy={(yString(1) + yString(stringCount)) / 2} r={5} fill="#5b4a3a" />
        ))}
        {fretCount >= 12 && (
          <>
            <circle cx={left + 11.5 * fretW} cy={yString(1) + rowH * 0.8} r={5} fill="#5b4a3a" />
            <circle cx={left + 11.5 * fretW} cy={yString(stringCount) - rowH * 0.8} r={5} fill="#5b4a3a" />
          </>
        )}
        {Array.from({ length: fretCount }, (_, i) => (
          <text key={`n${i}`} x={left + (i + 0.5) * fretW} y={H - 3} fontSize={10} fill="#bfb6a3" textAnchor="middle">{i + 1}</text>
        ))}
        {/* cordas (mais grossas no grave) */}
        {Array.from({ length: stringCount }, (_, i) => {
          const s = i + 1;
          return (
            <g key={`s${s}`}>
              <line x1={left - 30} x2={W - right} y1={yString(s)} y2={yString(s)} stroke="#d9d4c7" strokeWidth={0.8 + (s - 1) * 0.35} />
              <text x={6} y={yString(s) + 4} fontSize={11} fill="#e8e2d0">{midiName(tuningMidi[stringCount - s]).replace(/-?\d+$/, '')}</text>
            </g>
          );
        })}
        {/* alvos clicáveis: cada casa de cada corda */}
        {Array.from({ length: stringCount }, (_, i) => i + 1).flatMap((s) =>
          Array.from({ length: fretCount + 1 }, (_, f) => (
            <rect
              key={`c${s}-${f}`}
              data-testid={`fret-cell-s${s}-f${f}`}
              x={f === 0 ? left - 30 : xFret(f - 1)}
              y={yString(s) - rowH / 2}
              width={f === 0 ? 30 : fretW}
              height={rowH}
              fill="transparent"
              style={{ cursor: 'pointer' }}
              onClick={() => handleClick(s, f)}
            >
              <title>{`Corda ${s}, casa ${f}: ${midiName(midiAt(s, f))}`}</title>
            </rect>
          )),
        )}
        {/* próximas notas (contorno, mais fortes quanto mais perto) */}
        {upcoming.map((n, idx) => {
          const prox = 1 - (n.timestamp - currentTime) / lookaheadSeconds;
          return (
            <g key={`u${idx}`} data-testid="fretboard-upcoming-note" pointerEvents="none">
              <circle cx={xNote(n.fret!)} cy={yString(n.stringNumber!)} r={10} fill="none" stroke="#7dd3fc" strokeWidth={2} opacity={0.25 + prox * 0.6} />
              <text x={xNote(n.fret!)} y={yString(n.stringNumber!) + 4} fontSize={10} fill="#7dd3fc" textAnchor="middle" opacity={0.3 + prox * 0.7}>{n.fret}</text>
            </g>
          );
        })}
        {/* notas soando agora */}
        {active.map((n, idx) => (
          <g key={`a${idx}`} data-testid="fretboard-active-note" data-string={n.stringNumber} data-fret={n.fret} pointerEvents="none">
            <circle cx={xNote(n.fret!)} cy={yString(n.stringNumber!)} r={12} fill="#22c55e" stroke="#fff" strokeWidth={2} />
            <text x={xNote(n.fret!)} y={yString(n.stringNumber!) + 4} fontSize={11} fontWeight={700} fill="#06210f" textAnchor="middle">{n.fret}</text>
          </g>
        ))}
        {lastPlayed && (
          <circle data-testid="fretboard-last-played" cx={xNote(lastPlayed.fret)} cy={yString(lastPlayed.stringNumber)} r={9} fill="#f59e0b" opacity={0.85} pointerEvents="none" />
        )}
      </svg>
      <div aria-live="polite" style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, color: 'var(--text-muted, #a1a1aa)', marginTop: 6 }}>
        <span data-testid="fretboard-now">
          Agora: {active.length ? active.map((n) => `${midiName(midiAt(n.stringNumber!, n.fret!))} (corda ${n.stringNumber}, casa ${n.fret})`).join(' + ') : '—'}
        </span>
        {lastPlayed && (
          <span data-testid="fretboard-identified">
            Nota tocada: <strong>{midiName(lastPlayed.midi)}</strong> — corda {lastPlayed.stringNumber}, casa {lastPlayed.fret}
          </span>
        )}
        {!onPlayNote && <span>Clique numa casa para identificar a nota.</span>}
      </div>
    </div>
  );
}
