// ontabs-play/PlayScreen.tsx
// OnTabs 2.1 — Reengenharia da Experiência Musical (Camadas A, B e C)
//
// Integração completa de:
// - Camada A: Identidade fonográfica oficial e link seguro externo (OfficialRecordingModal)
// - Camada B: OnTabs Play acompanhamento instrumental sem vocal via InstrumentArrangementEngine
//   com modos autênticos (Full, Minus Guitar, Minus Bass, Backing Only) e fidelidade de estúdio FluidR3 GM
// - Camada C: HUD de inteligência musical com duração oficial, BPM, ritmo, afinação recomendada,
//   Equalizador Master de 3 bandas com limiter anti-clipping e Letra Sincronizada opcional no topo.

import { useEffect, useMemo, useState } from 'react';
import { useGameEngine } from './hooks/useGameEngine';
import { DEFAULT_KEY_BINDINGS, laneKeys } from './gamepadManager';
import { settingsService } from '@/services/settingsService';
import { Highway } from './components/Highway';
import { HUD } from './components/HUD';
import { GamepadPanel } from './components/GamepadPanel';
import { TouchControls } from './components/TouchControls';
import { TrainingPanel } from './components/TrainingPanel';
import { LearnModeTabs } from './components/LearnModeTabs';
import { DifficultySelector } from './components/DifficultySelector';
import { ResultsScreen } from './components/ResultsScreen';
import { SynchronizedLyricsWidget } from './components/SynchronizedLyricsWidget';
import { OfficialRecordingModal } from './components/OfficialRecordingModal';
import { EqualizerModal } from './components/EqualizerModal';
import { ProgressService } from './progressStore';
import { describeAudioSourcePill } from './audioEngine';
import { GameChart, Difficulty, LearnMode, KeyBindings } from './types';
import { InstrumentEngine } from '@/engine/instrumentEngine';
import { MetronomeEngine } from '@/engine/metronomeEngine';
import { SynchronizedTabPlayer } from '@/components/SynchronizedTabPlayer';
import { ChordDiagramWidget } from '@/components/ChordDiagramWidget';
import { StrummingPatternWidget } from '@/components/StrummingPatternWidget';
import { StemsMixerWidget } from '@/components/StemsMixerWidget';
import { playInstrumentNote } from '@/engine/instrumentSynthesizer';
import { simplifyChordSymbol } from '@/engine/harmony/dualChordEngine';
import { Tab, Song } from '@/types/domain';
import { Fretboard, tuningToMidi } from '@/components/Fretboard';
import { findPositionsForMidi, INSTRUMENT_CONFIGS } from '@/engine/tunings';
import './play.css';

const LANE_COLORS = ['#3ddc97', '#ff5e6c', '#ffd166', '#4d8dff', '#ff8f3f', '#c77dff'];

interface PlayScreenProps {
  chart: GameChart;
  audioUrl: string;
  rawTab?: Tab | null;
  song?: Song | null;
  onDifficultyChange?: (d: Difficulty) => void;
  onExit?: () => void;
}

export function PlayScreen({ chart, audioUrl, rawTab, song: _song, onDifficultyChange, onExit }: PlayScreenProps) {
  const [difficulty, setDifficulty] = useState<Difficulty>(chart.difficulty);
  const [selectedInstrument, setSelectedInstrument] = useState(chart.instrument || 'electric_guitar_clean');
  // Diretiva 011: guitarra/baixo abrem no braço do instrumento (casa e corda reais), não na highway de teclas
  const [learnMode, setLearnMode] = useState<LearnMode>(() => (INSTRUMENT_CONFIGS[rawTab?.instrument || 'guitar'] ? 'fretboard' : 'game'));
  const [bindingsBase, setBindings] = useState<KeyBindings>(() => {
    const saved = settingsService.getSettings().keyBindings;
    return {
      ...DEFAULT_KEY_BINDINGS,
      keyboard: saved.length === 5 ? [...saved] : DEFAULT_KEY_BINDINGS.keyboard,
    };
  });
  // Diretiva 011: uma tecla por pista, inclusive a 6ª (laneKeys)
  const bindings = useMemo<KeyBindings>(() => ({ ...bindingsBase, keyboard: laneKeys(bindingsBase.keyboard, chart.laneCount) }), [bindingsBase, chart.laneCount]);
  useEffect(() => {
    return settingsService.subscribe((next) => {
      if (next.keyBindings.length === 5) {
        setBindings((prev) => ({ ...prev, keyboard: [...next.keyBindings] }));
      }
    });
  }, []);
  const [isTouch, setIsTouch] = useState(false);
  const [started, setStarted] = useState(false);
  const [practiceMode, setPracticeMode] = useState<'full' | 'minus_instrument' | 'backing_only'>('full');
  const [bestAccuracy, setBestAccuracy] = useState(0);
  const [playing, setPlaying] = useState(false);

  // Estados dos Modais e Recursos Musicais do Mandato 2.1 e 5.2
  const [isOfficialModalOpen, setIsOfficialModalOpen] = useState(false);
  const [isEqualizerModalOpen, setIsEqualizerModalOpen] = useState(false);
  const [lyricsVisible, setLyricsVisible] = useState(true);
  const [metronomeActive, setMetronomeActive] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [chordMode, setChordMode] = useState<'advanced' | 'simplified'>('advanced');

  const activeRawChord = useMemo(() => {
    if (!chart.chords || chart.chords.length === 0) return null;
    const pastChords = chart.chords.filter((c) => c.timestamp <= currentTime + 0.15);
    if (pastChords.length > 0) {
      return pastChords[pastChords.length - 1];
    }
    return chart.chords[0];
  }, [chart.chords, currentTime]);

  const activeChordName = useMemo(() => {
    if (!activeRawChord) return undefined;
    if (chordMode === 'simplified') {
      return simplifyChordSymbol(activeRawChord.name).symbol;
    }
    return activeRawChord.name;
  }, [activeRawChord, chordMode]);

  const progress = useMemo(() => new ProgressService(), []);
  const {
    ready,
    stats,
    ended,
    engine,
    audio,
    gamepadManager,
    input,
    playFromStart,
    pause,
    resume,
    seek,
    instrumentSupportError,
  } = useGameEngine({
    chart,
    audioUrl,
    bindings,
  });

  const effectiveTab = useMemo<Tab>(() => {
    if (rawTab) return rawTab;
    return {
      id: chart.songId,
      songId: chart.songId,
      title: chart.title,
      artist: chart.artist,
      instrument: (chart.instrument as any) || 'guitar',
      tuning: chart.tuning ? chart.tuning.split(' ') : ['E', 'A', 'D', 'G', 'B', 'E'],
      bpm: chart.bpm,
      durationSeconds: chart.durationSeconds,
      difficulty: chart.difficulty as any,
      sections: chart.sections?.map((s, i) => ({
        id: s.id || `sec_${i}`,
        name: s.name,
        startTime: s.startTime,
        endTime: s.endTime || s.startTime + 16,
      })) || [],
      // Diretiva 011: a casa vem da altura real da nota na afinação (antes: "midiPitch % 12", uma casa inventada).
      // Sem altura conhecida a nota não ganha posição no braço.
      notes: chart.notes.flatMap((n) => {
        if (typeof n.midiPitch !== 'number') return [];
        const tuningMidi = tuningToMidi('guitar', chart.tuning ? chart.tuning.replace(/^.*\(|\)$/g, '').split(' ') : []);
        const pos = findPositionsForMidi(n.midiPitch, tuningMidi, 22);
        if (!pos.length) return [];
        const best = pos.find((p) => p.stringNumber === n.lane + 1) ?? pos.reduce((a, b) => (b.fret < a.fret ? b : a));
        return [{ timestamp: n.timestamp, stringNumber: best.stringNumber, fret: best.fret, duration: (n.duration || 500) / 1000 }];
      }),
      chords: chart.chords?.map((c) => ({
        name: c.name,
        timestamp: c.timestamp,
        frets: c.frets as any,
      })),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'manual',
    };
  }, [rawTab, chart]);

  useEffect(() => {
    setIsTouch('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }, []);

  useEffect(() => {
    progress.get(chart.songId, difficulty).then((r) => setBestAccuracy(r?.bestAccuracy ?? 0));
  }, [chart.songId, difficulty, progress]);

  // Atualiza tempo de reprodução para sincronização da letra via RAF (Zero Jitter / Zero setInterval)
  useEffect(() => {
    if (!started || !audio) return;
    let rafId: number;
    const updateTime = () => {
      setCurrentTime(audio.getCurrentTime());
      rafId = requestAnimationFrame(updateTime);
    };
    rafId = requestAnimationFrame(updateTime);
    return () => cancelAnimationFrame(rafId);
  }, [started, audio]);

  // Salva tempo praticado periodicamente
  useEffect(() => {
    if (!started) return;
    const id = setInterval(() => {
      progress.addPracticeTime(chart.songId, difficulty, 5);
    }, 5000);
    return () => clearInterval(id);
  }, [started, chart.songId, difficulty, progress]);

  useEffect(() => {
    if (ended && stats) {
      const completed = stats.miss === 0 && stats.judged === stats.totalNotes;
      progress.recordRun(chart.songId, difficulty, stats, completed);
    }
  }, [ended, stats, chart.songId, difficulty, progress]);

  useEffect(() => {
    return () => {
      MetronomeEngine.getInstance().stop();
    };
  }, []);

  function handleStart() {
    setStarted(true);
    playFromStart();
    setPlaying(true);
    if (metronomeActive && audio) {
      const metronome = MetronomeEngine.getInstance();
      metronome.setAudioContext(audio.getContext());
      metronome.setBpm(chart.bpm || 120);
      metronome.start();
    }
  }

  const handleTogglePlayPause = () => {
    if (audio?.isPlaying()) {
      pause();
      setPlaying(false);
    } else {
      resume();
      setPlaying(true);
    }
  };

  const handleSeek = (time: number) => {
    seek(time);
    setCurrentTime(time);
  };

  const handleToggleMetronome = () => {
    const nextState = !metronomeActive;
    setMetronomeActive(nextState);
    if (audio) {
      const metronome = MetronomeEngine.getInstance();
      metronome.setAudioContext(audio.getContext());
      if (nextState) {
        metronome.setBpm(chart.bpm || 120);
        metronome.start();
      } else {
        metronome.stop();
      }
    }
  };

  const displayStats = stats ?? {
    score: 0, combo: 0, maxCombo: 0, multiplier: 1 as const,
    totalNotes: chart.notes.length, judged: 0, perfect: 0, great: 0, good: 0, miss: 0, accuracy: 100,
  };

  const formatSeconds = (sec?: number) => {
    if (!sec) return '—';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="otp-root">
      {!started && (
        <div className="otp-pregame" style={{ maxWidth: 760, margin: '20px auto', padding: '24px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <h1 style={{ margin: 0 }}>OnTabs Play</h1>
            {/* V-01: só com referência real (ISRC ou link); antes aparecia para qualquer tab, com dados inventados */}
            {(chart.isrc || chart.officialUrl) && (
            <button
              onClick={() => setIsOfficialModalOpen(true)}
              data-testid="pregame-official-track-btn"
              style={{
                background: 'rgba(56, 189, 248, 0.15)',
                border: '1px solid #38bdf8',
                color: '#38bdf8',
                borderRadius: 6,
                padding: '4px 10px',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ↗ Gravação Original (Camada A)
            </button>
            )}
          </div>

          <h2>{chart.title} <span>· {chart.artist}</span></h2>

          {/* Banner de Metadados Forenses da Música */}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', margin: '10px 0 16px' }}>
            {(() => {
              const pill = describeAudioSourcePill(audio?.audioSourceKind ?? 'SILENT_STUDY', chart.notes.length, rawTab?.notes?.length ?? null);
              const style = pill.tone === 'recording'
                ? { background: 'rgba(61, 220, 151, 0.15)', color: '#3ddc97', border: '1px solid #3ddc97', fontSize: 11 }
                : { background: 'rgba(234, 179, 8, 0.2)', color: '#facc15', border: '1px solid #facc15', fontSize: 11, fontWeight: 700 };
              return <span className="otp-pill" data-testid="audio-source-pill" style={style}>{pill.text}</span>;
            })()}
            <span className="otp-pill" style={{ fontSize: 11 }}>
              ⏱️ {chart.bpm} BPM ({chart.bpmSource || 'Medido'})
            </span>
            <span className="otp-pill" style={{ color: '#ffd166', border: '1px solid rgba(255, 209, 102, 0.4)', fontSize: 11 }}>
              🥁 {chart.rhythmStyle || 'Bossa Nova / MPB 4/4'}
            </span>
            <span className="otp-pill" style={{ color: '#a78bfa', border: '1px solid rgba(167, 139, 250, 0.4)', fontSize: 11 }}>
              🎸 {chart.tuning || 'E Standard (E A D G B E)'}
            </span>
            {chart.officialDurationSeconds && (
              <span className="otp-pill" style={{ fontSize: 11 }}>
                ⏳ Duração Oficial: {formatSeconds(chart.officialDurationSeconds)}
              </span>
            )}
          </div>

          {/* Seletor Canônico de Instrumentos (7 Perfis Mandatórios) */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>
              Instrumento de Execução (Fidelidade Acústica Real):
            </div>
            <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap', maxWidth: 720, margin: '0 auto' }}>
              {[
                { id: 'acoustic_guitar_steel', label: '🎸 Violão Aço', cat: 'Violão' },
                { id: 'acoustic_guitar_nylon', label: '🎸 Violão Nylon', cat: 'Violão' },
                { id: 'electric_guitar_clean', label: '⚡ Guitarra Clean', cat: 'Guitarra' },
                { id: 'electric_guitar_crunch', label: '🔥 Guitarra Crunch', cat: 'Guitarra' },
                { id: 'electric_guitar_lead', label: '⚡ Guitarra Solo', cat: 'Guitarra' },
                { id: 'electric_bass_4', label: '🎸 Baixo Elétrico (4c)', cat: 'Baixo' },
                { id: 'electric_bass_5', label: '🎸 Baixo Elétrico (5c)', cat: 'Baixo' },
                { id: 'acoustic_upright_bass', label: '🎻 Contrabaixo Acústico', cat: 'Baixo' },
              ].map((inst) => {
                const currentInst = selectedInstrument || chart.instrument || 'electric_guitar_clean';
                const active = currentInst === inst.id || (currentInst === 'guitar' && inst.id === 'electric_guitar_clean') || (currentInst === 'bass' && inst.id === 'electric_bass_4');
                return (
                  <button
                    key={inst.id}
                    data-testid={`instrument-btn-${inst.id}`}
                    onClick={() => {
                      chart.instrument = inst.id;
                      setSelectedInstrument(inst.id);
                      InstrumentEngine.getInstance().preloadInstrument(inst.id as any).catch(() => {});
                      if (audio) {
                        audio.applyInstrumentEqProfile(inst.id);
                      }
                    }}
                    style={{
                      padding: '5px 11px',
                      borderRadius: 6,
                      border: active ? '2px solid #3ddc97' : '1px solid #3f3f46',
                      background: active ? 'rgba(61, 220, 151, 0.25)' : '#18181b',
                      color: active ? '#3ddc97' : '#d4d4d8',
                      fontWeight: 700,
                      fontSize: 11,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {inst.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Seletor de Modo de Acompanhamento / Status de Gravação Fonográfica */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>
              {audio?.isStudyMode ? 'Status de Gravação & Acompanhamento de Banda:' : 'Acompanhamento:'}
            </div>
            {audio?.isStudyMode ? (
              <div style={{
                background: 'rgba(39, 39, 42, 0.4)',
                border: '1px solid rgba(234, 179, 8, 0.3)',
                borderRadius: 8,
                padding: '10px 14px',
                maxWidth: 620,
                margin: '0 auto',
                fontSize: 12,
                color: '#d4d4d8',
                lineHeight: 1.5,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#facc15', fontWeight: 700, marginBottom: 4 }}>
                  <span>🛡️</span>
                  <span>Gravação Master Fonográfica Indisponível (Licenciamento Sob Consulta)</span>
                </div>
                <div style={{ fontSize: 11, color: '#a1a1aa' }}>
                  Não há gravação nem notas suficientes para um acompanhamento. Você pratica em <strong>Modo Estudo</strong>, com a tablatura sincronizada e o metrônomo ({chart.bpm} BPM), ouvindo o seu próprio instrumento.
                </div>
              </div>
            ) : (
              audio?.audioSourceKind === 'RECORDING' ? (
                // Diretiva 007: com gravação, os modos "sem instrumento" não se aplicam (não separamos a gravação)
                <div data-testid="audio-source-label" style={{ fontSize: 12, color: '#d4d4d8', textAlign: 'center' }}>
                  Tocando junto com o arquivo de áudio carregado.
                </div>
              ) : (
              <div>
              <div data-testid="audio-source-label" style={{ fontSize: 11, color: '#a1a1aa', textAlign: 'center', marginBottom: 8 }}>
                Acompanhamento <strong>sintetizado pelo OnTabs</strong> a partir da tablatura: não é a gravação nem o arranjo original da música.
                {audio?.accompanimentProvenance?.harmony === 'NONE' && ' Esta tab não tem acordes, então não há harmonia: só as notas da tab e um ritmo de bateria genérico.'}
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                {[
                  { id: 'full', label: '🎧 Acompanhamento completo', desc: 'Notas da tab + baixo e harmonia dos acordes da tab + bateria genérica (sintetizados)' },
                  { id: 'minus_instrument', label: '🎸 Sem o seu instrumento', desc: 'Remove a sua parte do acompanhamento sintetizado' },
                  { id: 'backing_only', label: '🥁 Só base', desc: 'Baixo e bateria sintetizados (sem a melodia da tab)' },
                ].map((m) => {
                  const active = practiceMode === m.id;
                  return (
                    <button
                      key={m.id}
                      data-testid={`practice-mode-btn-${m.id}`}
                      onClick={() => {
                        const newMode = m.id as 'full' | 'minus_instrument' | 'backing_only';
                        setPracticeMode(newMode);
                        if (audio) {
                          if (newMode === 'minus_instrument') {
                            const isBass = (chart.instrument || '').includes('bass') || (chart.instrument || '').includes('baixo') || (chart.instrument || '').includes('upright');
                            audio.setPracticeMode(isBass ? 'minus_bass' : 'minus_guitar');
                          } else {
                            audio.setPracticeMode(newMode);
                          }
                        }
                      }}
                      title={m.desc}
                      style={{
                        padding: '5px 12px',
                        borderRadius: 6,
                        border: active ? '2px solid #38bdf8' : '1px solid #3f3f46',
                        background: active ? 'rgba(56, 189, 248, 0.2)' : '#18181b',
                        color: active ? '#38bdf8' : '#a1a1aa',
                        fontWeight: 700,
                        fontSize: 11,
                        cursor: 'pointer',
                      }}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
              </div>
              )
            )}
          </div>

          <DifficultySelector
            value={difficulty}
            onChange={(d) => { setDifficulty(d); onDifficultyChange?.(d); }}
            bestByDifficulty={{ [difficulty]: { accuracy: bestAccuracy, completed: false } }}
          />

          {gamepadManager && (
            <GamepadPanel gamepadManager={gamepadManager} bindings={bindings} onRemap={setBindings} />
          )}

          <div style={{ display: 'flex', justifyContent: 'center', margin: '14px 0 6px' }}>
            <button
              onClick={handleToggleMetronome}
              data-testid="pregame-metronome-toggle"
              style={{
                background: metronomeActive ? 'rgba(234, 179, 8, 0.25)' : 'rgba(39, 39, 42, 0.6)',
                border: metronomeActive ? '1px solid #facc15' : '1px solid #3f3f46',
                color: metronomeActive ? '#facc15' : '#a1a1aa',
                borderRadius: 6,
                padding: '6px 14px',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                transition: 'all 0.15s ease',
              }}
            >
              <span>⏱️ Metrônomo Guia ({chart.bpm} BPM):</span>
              <span style={{ color: metronomeActive ? '#facc15' : '#a1a1aa' }}>
                {metronomeActive ? 'ATIVADO (1600Hz / 900Hz)' : 'DESATIVADO'}
              </span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: 12, marginTop: 14 }}>
            {onExit && (
              <button
                className="otp-start-btn"
                style={{ background: '#27272a', color: '#fff', border: '1px solid #3f3f46' }}
                onClick={onExit}
              >
                ← Voltar
              </button>
            )}
            <button
              className="otp-start-btn"
              data-testid="start-highway-btn"
              style={{ flex: 1 }}
              disabled={!ready}
              onClick={handleStart}
            >
              {ready ? 'Começar Execução' : 'Preparando arranjo...'}
            </button>
          </div>
        </div>
      )}

      {started && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Alerta de Instrumento Bloqueado / Não Suportado (Mandato 5.2) */}
          {instrumentSupportError && (
            <div
              data-testid="unsupported-instrument-alert"
              style={{
                background: 'rgba(239, 68, 68, 0.2)',
                borderBottom: '1px solid #ef4444',
                color: '#f87171',
                padding: '6px 14px',
                textAlign: 'center',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              🛑 {instrumentSupportError}
            </div>
          )}

          {/* Banner de Modo Estudo Mandato 5.2 (Sem Loops Procedurais Nem Teclado) */}
          {audio?.isStudyMode && (
            <div
              data-testid="hud-study-mode-banner"
              style={{
                background: 'rgba(234, 179, 8, 0.15)',
                borderBottom: '1px solid rgba(234, 179, 8, 0.35)',
                color: '#facc15',
                fontSize: 12,
                fontWeight: 700,
                padding: '6px 12px',
                textAlign: 'center',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <span>🛡️</span>
              <span>Modo Prática Instrumental — Gravação Master Indisponível (Sem Fitas Sintéticas)</span>
              <span style={{ color: '#a1a1aa', fontWeight: 400, fontSize: 11 }}>· Apenas seu instrumento em primeiro plano e metrônomo</span>
            </div>
          )}

          {/* Letra Sincronizada Opcional no Topo (Camada C - Seção 6) */}
          <SynchronizedLyricsWidget
            lyrics={chart.lyrics}
            currentTime={currentTime}
            visible={lyricsVisible}
            onToggleVisible={() => setLyricsVisible(!lyricsVisible)}
            provenance={chart.lyricsProvenance}
          />

          {/* HUD e Transporte de Áudio Unificado (Mandato 6.0) */}
          <HUD
            title={chart.title}
            artist={chart.artist}
            difficulty={difficulty}
            bpm={chart.bpm}
            stats={displayStats}
            provenance={chart.provenance}
            officialDurationSeconds={chart.officialDurationSeconds}
            practiceDurationSeconds={chart.durationSeconds}
            rhythmStyle={chart.rhythmStyle}
            tuning={chart.tuning}
            bpmSource={chart.bpmSource}
            onOpenOfficialModal={chart.isrc || chart.officialUrl ? () => setIsOfficialModalOpen(true) : undefined}
            onOpenEqualizerModal={() => setIsEqualizerModalOpen(true)}
            onToggleLyrics={() => setLyricsVisible(!lyricsVisible)}
            lyricsVisible={lyricsVisible}
            hasLyrics={Boolean(chart.lyrics && chart.lyrics.length)}
            onToggleMetronome={handleToggleMetronome}
            metronomeActive={metronomeActive}
            isStudyMode={audio?.isStudyMode}
            currentTime={currentTime}
            isPlaying={playing}
            onTogglePlayPause={handleTogglePlayPause}
            onSeek={handleSeek}
            sections={chart.sections}
            activeChord={activeChordName}
            chordMode={chordMode}
            onToggleChordMode={() => setChordMode((m) => (m === 'advanced' ? 'simplified' : 'advanced'))}
          />

          {/* Navegação Entre Vistas Musicais (Mandato 6.0) */}
          <LearnModeTabs mode={learnMode} onChange={setLearnMode} />

          {/* Viewports Específicos por Modo */}
          {learnMode === 'fretboard' && (
            <div data-testid="play-fretboard-viewport" style={{ flex: 1, overflowY: 'auto', padding: '18px 20px', maxWidth: 1180, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
              <p style={{ margin: '0 0 10px', fontSize: 13, color: '#a1a1aa' }}>
                Cada nota da tablatura aparece na corda e na casa em que é tocada, no tempo da música (verde = soando agora,
                contorno azul = próximas). Clique numa casa para ouvir e identificar a nota.
              </p>
              <Fretboard
                instrument={effectiveTab.instrument}
                tuning={effectiveTab.tuning}
                notes={effectiveTab.notes}
                currentTime={currentTime}
                onPlayNote={(midi) => {
                  const ctx = audio?.getContext();
                  if (!ctx) return;
                  if (ctx.state === 'suspended') void ctx.resume();
                  playInstrumentNote(ctx, ctx.destination, effectiveTab.instrument === 'bass' ? 'bass' : 'guitar', midi, 1.0, 95);
                }}
              />
              {audio && <TrainingPanel audio={audio} durationSeconds={chart.durationSeconds} />}
            </div>
          )}

          {learnMode === 'game' && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <Highway engine={engine} laneCount={chart.laneCount} laneColors={LANE_COLORS} keyLabels={bindings.keyboard} />

              {isTouch && input && (
                <TouchControls laneCount={chart.laneCount} laneColors={LANE_COLORS} input={input} />
              )}

              {audio && <TrainingPanel audio={audio} durationSeconds={chart.durationSeconds} />}
            </div>
          )}

          {learnMode === 'tab' && (
            <div
              data-testid="play-tab-viewport"
              style={{ flex: 1, overflowY: 'auto', padding: '12px 18px', background: 'rgba(10,10,16,0.85)' }}
            >
              <SynchronizedTabPlayer initialTab={effectiveTab} />
            </div>
          )}

          {learnMode === 'chords' && (
            <div
              data-testid="play-chords-viewport"
              style={{ flex: 1, overflowY: 'auto', padding: '24px 20px', maxWidth: 1040, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}
            >
              <div style={{ marginBottom: 16 }}>
                <h3 style={{ margin: '0 0 4px', fontSize: 18, color: '#f4f4f5' }}>🎸 Diagramas de Acordes Canônicos</h3>
                <p style={{ margin: 0, fontSize: 13, color: '#a1a1aa' }}>
                  Acordes extraídos da partitura da música. Clique em qualquer diagrama para ouvir o acorde tocado no instrumento.
                </p>
              </div>

              {/* Acorde ativo no tempo atual */}
              {chart.chords && chart.chords.length > 0 && (
                <div style={{ marginBottom: 20, padding: 14, background: 'rgba(16, 185, 129, 0.1)', border: '1px solid #10b981', borderRadius: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#10b981', textTransform: 'uppercase', marginBottom: 4 }}>
                    Acorde Sincronizado no Momento ({formatSeconds(currentTime)}):
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: '#fff' }}>
                    {chart.chords.slice().reverse().find((c) => currentTime >= c.timestamp)?.name || chart.chords[0].name}
                  </div>
                </div>
              )}

              {/* Grade de diagramas de acordes */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 14 }}>
                {(effectiveTab.chords || chart.chords || []).map((ch, idx) => {
                  const isActive = chart.chords?.slice().reverse().find((c) => currentTime >= c.timestamp)?.name === ch.name;
                  return (
                    <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <ChordDiagramWidget
                        chord={ch as any}
                        isActive={isActive}
                        onPlay={(chordData) => {
                          if (audio) {
                            const ctx = audio.getContext();
                            if (ctx) {
                              if (ctx.state === 'suspended') ctx.resume();
                              const bases = [40, 45, 50, 55, 59, 64];
                              const frets = chordData.frets || ['x', 0, 2, 2, 1, 0];
                              frets.forEach((f, sIdx) => {
                                if (typeof f === 'number' && f >= 0) {
                                  playInstrumentNote(ctx, ctx.destination, 'guitar', bases[sIdx] + f, 1.2, 85);
                                }
                              });
                            }
                          }
                        }}
                      />
                      <span style={{ fontSize: 11, color: '#9a9aae', marginTop: 4 }}>
                        {formatSeconds(ch.timestamp)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {learnMode === 'rhythm' && (
            <div
              data-testid="play-rhythm-viewport"
              style={{ flex: 1, overflowY: 'auto', padding: '24px 20px', maxWidth: 1040, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}
            >
              <div style={{ marginBottom: 16 }}>
                <h3 style={{ margin: '0 0 4px', fontSize: 18, color: '#f4f4f5' }}>🥁 Levada e Padrão Rítmico da Canção</h3>
                <p style={{ margin: 0, fontSize: 13, color: '#a1a1aa' }}>
                  Levada com subdivisão métrica 16th e setas de palhetada alternada.
                </p>
              </div>
              <StrummingPatternWidget
                songId={chart.songId}
                songTitle={chart.title}
                songBpm={chart.bpm}
              />
            </div>
          )}

          {learnMode === 'mixer' && (
            <div
              data-testid="play-mixer-viewport"
              style={{ flex: 1, overflowY: 'auto', padding: '24px 20px', maxWidth: 1040, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}
            >
              <div style={{ marginBottom: 16 }}>
                <h3 style={{ margin: '0 0 4px', fontSize: 18, color: '#f4f4f5' }}>🎛️ Mixer Multi-Track Stems</h3>
                <p style={{ margin: 0, fontSize: 13, color: '#a1a1aa' }}>
                  Controle independente de volume, Mute, Solo e Pan para cada elemento do arranjo.
                </p>
              </div>
              <StemsMixerWidget
                // Diretiva 007: origem real (antes: padrão "MULTI-TRACK ESTÚDIO" para síntese e até para o upload)
                provenance="SYNTHESIZED_ACCOMPANIMENT"
                stemsAvailable={audio?.audioSourceKind === 'SYNTHESIZED_ACCOMPANIMENT'}
                onGainChange={(gains) => {
                  audio?.setStemGains(gains);
                }}
              />
            </div>
          )}
        </div>
      )}

      {ended && stats && (
        <ResultsScreen
          stats={stats}
          isNewBest={stats.accuracy > bestAccuracy}
          onRetry={handleStart}
          onExit={() => onExit?.()}
        />
      )}

      {/* Modal da Gravação Original (Camada A) */}
      <OfficialRecordingModal
        isOpen={isOfficialModalOpen}
        onClose={() => setIsOfficialModalOpen(false)}
        details={{
          title: chart.title,
          artist: chart.artist,
          album: chart.album,
          releaseYear: chart.releaseYear,
          isrc: chart.isrc,
          officialDurationSeconds: chart.officialDurationSeconds,
          practiceDurationSeconds: chart.durationSeconds,
          officialUrl: chart.officialUrl,
          officialPlatform: chart.officialPlatform,
        }}
      />

      {/* Modal do Equalizador Master & Limiter (Seção 8) */}
      {audio && (
        <EqualizerModal
          isOpen={isEqualizerModalOpen}
          onClose={() => setIsEqualizerModalOpen(false)}
          audio={audio}
          selectedInstrument={selectedInstrument}
        />
      )}
    </div>
  );
}
