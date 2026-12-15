// ontabs-play/components/HUD.tsx
// OnTabs 2.1 — HUD e Painel de Inteligência Musical (Camadas A, B e C - Seções 3, 6, 7 e 8 do Mandato)
//
// Integração visual de:
// - Metadados fonográficos oficiais (ISRC, Duração Oficial vs Duração do Arranjo)
// - Andamento medido e origem da análise
// - Padrão rítmico musical (Bossa Nova, Rock, Neo-Soul)
// - Afinação recomendada por instrumento
// - Acesso direto ao Modal da Gravação Oficial, Equalizador Master e Letra Sincronizada

import { GameStats } from '../types';

interface HUDProps {
  title: string;
  artist: string;
  difficulty: string;
  bpm: number;
  stats: GameStats;
  provenance?: 'USER_EXTRACTED' | 'SYNTHETIC_DEMO';
  officialDurationSeconds?: number;
  practiceDurationSeconds?: number;
  rhythmStyle?: string;
  tuning?: string;
  bpmSource?: string;
  onOpenOfficialModal?: () => void;
  onOpenEqualizerModal?: () => void;
  onToggleLyrics?: () => void;
  lyricsVisible?: boolean;
  /** D011: sem letra licenciada o botão não pode dizer "Letra Ativa" */
  hasLyrics?: boolean;
  onToggleMetronome?: () => void;
  metronomeActive?: boolean;
  isStudyMode?: boolean;
  currentTime?: number;
  isPlaying?: boolean;
  onTogglePlayPause?: () => void;
  onSeek?: (toSeconds: number) => void;
  sections?: Array<{ id?: string; name: string; startTime: number; endTime?: number }>;
  activeChord?: string;
  chordMode?: 'advanced' | 'simplified';
  onToggleChordMode?: () => void;
}

export function HUD({
  title,
  artist,
  difficulty,
  bpm,
  stats,
  provenance,
  officialDurationSeconds,
  practiceDurationSeconds,
  rhythmStyle = 'Bossa Nova / MPB 4/4',
  tuning = 'E Standard (E A D G B E)',
  bpmSource = 'Autocorrelação espectral',
  onOpenOfficialModal,
  onOpenEqualizerModal,
  onToggleLyrics,
  lyricsVisible,
  hasLyrics = true,
  onToggleMetronome,
  metronomeActive,
  isStudyMode,
  currentTime,
  isPlaying,
  onTogglePlayPause,
  onSeek,
  sections,
  activeChord,
  chordMode = 'advanced',
  onToggleChordMode,
}: HUDProps) {
  const formatSeconds = (sec?: number) => {
    if (!sec) return '—';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="otp-hud" style={{ minHeight: 68, padding: '8px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between' }}>
        {/* Título, Artista e Link para Gravação Oficial */}
        <div className="otp-hud-song" style={{ maxWidth: 260 }}>
          <strong style={{ fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {title}
          </strong>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{artist}</span>
          {onOpenOfficialModal && (
            <button
              onClick={onOpenOfficialModal}
              data-testid="hud-official-track-btn"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#38bdf8',
                fontSize: 10,
                padding: 0,
                cursor: 'pointer',
                textAlign: 'left',
                marginTop: 2,
                fontWeight: 600,
              }}
            >
              ↗ Gravação Oficial (Camada A)
            </button>
          )}
        </div>

        {/* Metadados Musicais Forenses (Duração, BPM, Ritmo, Afinação) */}
        <div className="otp-hud-meta" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="otp-pill" style={{ textTransform: 'uppercase', fontWeight: 700 }}>
            {difficulty}
          </span>
          {isStudyMode ? (
            <span className="otp-pill" style={{ background: 'rgba(234, 179, 8, 0.2)', color: '#facc15', border: '1px solid #facc15' }} title="Modo Estudo Instrumental — Sem loops sintéticos">
              🛡️ Modo Estudo
            </span>
          ) : provenance === 'SYNTHETIC_DEMO' ? (
            <span className="otp-pill" style={{ background: 'rgba(255, 209, 102, 0.2)', color: '#ffd166', border: '1px solid #ffd166' }}>
              Demo
            </span>
          ) : (
            <span className="otp-pill" style={{ background: 'rgba(61, 220, 151, 0.2)', color: '#3ddc97', border: '1px solid #3ddc97' }}>
              Tab da biblioteca
            </span>
          )}
          <span className="otp-pill" title={`Origem do BPM: ${bpmSource}`}>
            ⏱️ {bpm} BPM
          </span>

          {officialDurationSeconds && (
            <span className="otp-pill" title={`Duração Oficial Fonográfica: ${formatSeconds(officialDurationSeconds)} | Arranjo: ${formatSeconds(practiceDurationSeconds)}`}>
              ⏳ {formatSeconds(officialDurationSeconds)}
            </span>
          )}

          <span className="otp-pill" style={{ color: '#ffd166', border: '1px solid rgba(255, 209, 102, 0.4)' }} title="Padrão Rítmico de Execução">
            🥁 {rhythmStyle}
          </span>

          <span className="otp-pill" style={{ color: '#a78bfa', border: '1px solid rgba(167, 139, 250, 0.4)' }} title="Afinação Recomendada">
            🎸 {tuning}
          </span>

          {/* Botões de Ação de Áudio e Interface */}
          {onOpenEqualizerModal && (
            <button
              onClick={onOpenEqualizerModal}
              data-testid="hud-open-eq-btn"
              className="otp-pill"
              style={{
                background: 'rgba(61, 220, 151, 0.15)',
                color: '#3ddc97',
                border: '1px solid #3ddc97',
                cursor: 'pointer',
                fontWeight: 700,
              }}
            >
              🎚️ EQ Master
            </button>
          )}

          {onToggleLyrics && (
            <button
              onClick={onToggleLyrics}
              disabled={!hasLyrics}
              title={hasLyrics ? 'Mostrar/ocultar a letra sincronizada' : 'Letra indisponível: sem licença ou fonte autorizada'}
              data-testid="hud-toggle-lyrics-btn"
              className="otp-pill"
              style={{
                background: lyricsVisible ? 'rgba(56, 189, 248, 0.25)' : 'rgba(39, 39, 42, 0.6)',
                color: lyricsVisible ? '#38bdf8' : '#a1a1aa',
                border: lyricsVisible ? '1px solid #38bdf8' : '1px solid #3f3f46',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              🎤 {!hasLyrics ? 'Sem letra' : lyricsVisible ? 'Letra Ativa' : 'Letra'}
            </button>
          )}

          {onToggleMetronome && (
            <button
              onClick={onToggleMetronome}
              data-testid="hud-toggle-metronome-btn"
              className="otp-pill"
              style={{
                background: metronomeActive ? 'rgba(234, 179, 8, 0.25)' : 'rgba(39, 39, 42, 0.6)',
                color: metronomeActive ? '#facc15' : '#a1a1aa',
                border: metronomeActive ? '1px solid #facc15' : '1px solid #3f3f46',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              ⏱️ {metronomeActive ? 'Metrônomo ON' : 'Metrônomo OFF'}
            </button>
          )}

          {/* Cifra Dual HUD: Avançada vs Simplificada */}
          {activeChord && (
            <div
              data-testid="hud-active-chord-badge"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: chordMode === 'simplified' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(168, 85, 247, 0.2)',
                border: chordMode === 'simplified' ? '1px solid #10b981' : '1px solid #a855f7',
                padding: '2px 8px',
                borderRadius: 6,
              }}
            >
              <span style={{ fontSize: 11, color: '#a1a1aa' }}>Acorde:</span>
              <strong style={{ fontSize: 13, color: chordMode === 'simplified' ? '#10b981' : '#c084fc' }}>
                {activeChord}
              </strong>
              {onToggleChordMode && (
                <button
                  type="button"
                  onClick={onToggleChordMode}
                  data-testid="hud-toggle-chord-mode-btn"
                  title="Alternar entre Cifra Avançada (Completa) e Simplificada (Iniciante)"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#e4e4e7',
                    fontSize: 10,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    padding: '0 2px',
                  }}
                >
                  [{chordMode === 'simplified' ? 'Simplificada' : 'Avançada'}]
                </button>
              )}
            </div>
          )}
        </div>

        {/* Indicadores de Execução (Combo e Multiplicador) */}
        <div className="otp-hud-combo">
          <span className="otp-combo-number">{stats.combo}</span>
          <span className="otp-combo-label">combo</span>
          <span className="otp-multiplier">x{stats.multiplier}</span>
        </div>

        {/* Pontuação e Precisão */}
        <div className="otp-hud-score">
          <div>
            <span className="otp-score-number">{stats.score.toLocaleString('pt-BR')}</span>
            <span className="otp-score-label">score</span>
          </div>
          <div>
            <span className="otp-score-number">{stats.accuracy}%</span>
            <span className="otp-score-label">accuracy</span>
          </div>
        </div>
      </div>

      {/* Barra de Transporte Unificada de Áudio (Mandato 6.0) */}
      {(onTogglePlayPause || onSeek) && (
        <div
          data-testid="hud-transport-bar"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: 'rgba(20, 20, 30, 0.75)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: 8,
            padding: '6px 14px',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          {onTogglePlayPause && (
            <button
              onClick={onTogglePlayPause}
              data-testid="hud-play-pause-btn"
              style={{
                background: isPlaying ? '#ef4444' : '#10b981',
                border: 'none',
                borderRadius: 6,
                color: '#fff',
                padding: '4px 12px',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <span>{isPlaying ? '⏸️ Pausar' : '▶️ Tocar'}</span>
            </button>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
            <span style={{ fontSize: 11, fontFamily: 'monospace', color: '#10b981', minWidth: 42 }}>
              {formatSeconds(currentTime)}
            </span>
            <input
              type="range"
              data-testid="hud-timeline-scrubber"
              min={0}
              max={practiceDurationSeconds || officialDurationSeconds || 180}
              step={0.5}
              value={currentTime || 0}
              onChange={(e) => onSeek?.(Number(e.target.value))}
              style={{
                flex: 1,
                cursor: 'pointer',
                accentColor: '#10b981',
                height: 5,
              }}
            />
            <span style={{ fontSize: 11, fontFamily: 'monospace', color: '#9a9aae', minWidth: 42 }}>
              {formatSeconds(practiceDurationSeconds || officialDurationSeconds || 180)}
            </span>
          </div>

          {sections && sections.length > 0 && onSeek && (
            <select
              data-testid="hud-section-jump-select"
              onChange={(e) => {
                const val = Number(e.target.value);
                if (!isNaN(val)) onSeek(val);
              }}
              value={
                sections.slice().reverse().find((s) => (currentTime || 0) >= s.startTime)?.startTime ?? ''
              }
              style={{
                background: '#18181b',
                color: '#f4f4f5',
                border: '1px solid #3f3f46',
                borderRadius: 6,
                padding: '4px 8px',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                maxWidth: 240,
              }}
            >
              <option value="" disabled>Pular para Seção...</option>
              {sections.map((s, idx) => (
                <option key={idx} value={s.startTime}>
                  {s.name} ({formatSeconds(s.startTime)})
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
}
