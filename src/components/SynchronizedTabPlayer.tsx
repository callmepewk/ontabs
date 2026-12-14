// src/components/SynchronizedTabPlayer.tsx
// OnTabs Synchronized Interactive Tablature Player & Commercial-Grade Editor Studio (Mandate 5.1 / Priority Zero)
//
// Zero-Synthetic-Keyboard:
// - Elimina completamente auto-arranjadores artificiais e baterias sintetizadas durante a reprodução da tablatura.
// - Toca estritamente as notas registradas na tablatura com prioridade a amostras reais PCM SoundFont.
// - Metrônomo auditivo soberano integrado (acento em 1600 Hz no tempo 1, 900 Hz nos tempos 2/3/4), com volume independente,
//   imune ao mudo do áudio principal, com LEDs de pulso e suporte a 4/4, 3/4, 2/4 e 6/8.
// - Editor de tablatura completo: Undo/Redo com histórico, técnicas (hammer, pull, slide, bend, palm mute, vibrato),
//   durações rítmicas, pausas (rests), clipboard (copy, paste, cut), ajuste de afinação e exportação soberana.

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { Tab, TabNoteEvent, TabNoteTechnique } from '@/types/domain';
import { INSTRUMENT_CONFIGS } from '@/engine/tunings';
import { TabEditorEngine, TabEditorHistoryManager } from '@/engine/tabEditor';
import { playInstrumentNote } from '@/engine/instrumentSynthesizer';
import { MetronomeEngine, MetronomeTimeSignature } from '@/engine/metronomeEngine';
import { TabExportModal } from './TabExportModal';
import { StemsMixerWidget } from './StemsMixerWidget';
import { ChordDiagramWidget } from './ChordDiagramWidget';
import { StrummingPatternWidget } from './StrummingPatternWidget';
import { StemType } from '@/engine/stemsMixer';
import { Button } from '@/components/ui';

// Code-splitting via React.lazy para preservar LCP instantâneo da aplicação:
const AlphaTabViewer = React.lazy(() =>
  import('./AlphaTabViewer').then((mod) => ({ default: mod.AlphaTabViewer }))
);

export interface SynchronizedTabPlayerProps {
  initialTab: Tab;
  onSave?: (updatedTab: Tab) => Promise<void> | void;
}

export const SynchronizedTabPlayer: React.FC<SynchronizedTabPlayerProps> = ({
  initialTab,
  onSave,
}) => {
  // Histórico de Edição (Undo / Redo)
  const historyRef = useRef<TabEditorHistoryManager>(new TabEditorHistoryManager(initialTab));
  const [tab, setTab] = useState<Tab>(initialTab);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Estados de Reprodução e Transporte
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [isLooping, setIsLooping] = useState(false);
  const [loopRange, setLoopRange] = useState<[number, number]>([0, initialTab.durationSeconds || 60]);

  // Metrônomo Auditivo Independente
  const metronome = useMemo(() => MetronomeEngine.getInstance(), []);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [metronomeVolume, setMetronomeVolume] = useState(0.8);
  const [timeSignature, setTimeSignature] = useState<MetronomeTimeSignature>('4/4');
  const [activeBeat, setActiveBeat] = useState<number>(1);
  const [isDownbeat, setIsDownbeat] = useState<boolean>(true);

  // Modos de Interface
  const [notationDisplayMode, setNotationDisplayMode] = useState<'alphatab' | 'editor'>('alphatab');
  const [editorMode, setEditorMode] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [showMixer, setShowMixer] = useState(false);
  const [selectedNoteIndex, setSelectedNoteIndex] = useState<number | null>(null);
  const [clipboardNotes, setClipboardNotes] = useState<TabNoteEvent[]>([]);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');

  // Ferramentas do Editor (Duração e Técnica Ativas)
  const [selectedDuration, setSelectedDuration] = useState<number>(0.5); // semínima (0.5s a 120bpm)
  const [selectedTechnique, setSelectedTechnique] = useState<TabNoteTechnique>('normal');
  const [bendSteps, setBendSteps] = useState<number>(1.0);

  // Ganhos efetivos dos Stems
  const [stemGains, setStemGains] = useState<Record<StemType, number>>({
    vocals: 1.0,
    drums: 1.0,
    bass: 1.0,
    guitar: 1.0,
    other: 1.0,
    mix: 1.0,
  });

  // Web Audio Context & Node Refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const guitarGainRef = useRef<GainNode | null>(null);
  const nextNoteIndexRef = useRef(0);
  const lastBeatTimeRef = useRef<{ current: number }>({ current: -1 });
  const animationFrameRef = useRef<number | null>(null);
  const startTimeRef = useRef(0);
  const pausedAtRef = useRef(0);

  const duration = useMemo(() => {
    if (tab.durationSeconds && tab.durationSeconds > 0) return tab.durationSeconds;
    const maxSection = (tab.sections || []).reduce((max, s) => Math.max(max, s.endTime), 0);
    const maxNote = (tab.notes || []).reduce(
      (max, n) => Math.max(max, (n.timestamp || 0) + (n.duration || 0.5)),
      0
    );
    return Math.max(maxSection, maxNote, 60);
  }, [tab.durationSeconds, tab.sections, tab.notes]);

  const instrument = tab.instrument || 'guitar';
  const config = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS['guitar']!;
  const stringCount = config.stringsCount;
  const stringNames = [...config.defaultTuningNotes].reverse();

  // Inicializa AudioContext e nós de ganho do instrumento
  function getAudioContext(): AudioContext {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const master = ctx.destination;
      const gGain = ctx.createGain();
      gGain.connect(master);
      guitarGainRef.current = gGain;

      metronome.setAudioContext(ctx);
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }

  // Atualiza ganho em resposta ao Stems Mixer
  useEffect(() => {
    if (!audioCtxRef.current || !guitarGainRef.current) return;
    const now = audioCtxRef.current.currentTime;
    guitarGainRef.current.gain.setValueAtTime(stemGains.other, now);
  }, [stemGains]);

  // Configura Metrônomo com parâmetros da tab
  useEffect(() => {
    metronome.setBpm(tab.bpm || 120);
    metronome.setTimeSignature(timeSignature);
    metronome.setVolume(metronomeVolume);
  }, [tab.bpm, timeSignature, metronomeVolume, metronome]);

  // Ouvinte de pulsos do Metrônomo para feedback visual dos LEDs
  useEffect(() => {
    const unsubscribe = metronome.subscribe((beat, isDown) => {
      setActiveBeat(beat);
      setIsDownbeat(isDown);
    });
    return () => unsubscribe();
  }, [metronome]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => null);
      }
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, []);

  // Toca nota autêntica via SoundFont com fallback para síntese física
  const playTabNote = useCallback(
    (midiPitch: number, durationSec = 0.5) => {
      try {
        const ctx = getAudioContext();
        if (!guitarGainRef.current) return;
        playInstrumentNote(ctx, guitarGainRef.current, instrument, midiPitch, durationSec, 95);
      } catch (e) {
        void e;
      }
    },
    [instrument]
  );

  // Acorde ativo no tempo atual
  const activeChord = useMemo(() => {
    if (!tab.chords || tab.chords.length === 0) return null;
    const sorted = [...tab.chords].sort((a, b) => a.timestamp - b.timestamp);
    let current = sorted[0];
    for (const c of sorted) {
      if (c.timestamp <= currentTime) current = c;
      else break;
    }
    return current;
  }, [tab.chords, currentTime]);

  // Atualiza histórico após mutação
  const applyTabMutation = useCallback((newTab: Tab) => {
    historyRef.current.push(newTab);
    setTab(newTab);
    setCanUndo(historyRef.current.canUndo());
    setCanRedo(historyRef.current.canRedo());
  }, []);

  const handleUndo = useCallback(() => {
    const prev = historyRef.current.undo();
    if (prev) {
      setTab(prev);
      setCanUndo(historyRef.current.canUndo());
      setCanRedo(historyRef.current.canRedo());
      setSelectedNoteIndex(null);
    }
  }, []);

  const handleRedo = useCallback(() => {
    const next = historyRef.current.redo();
    if (next) {
      setTab(next);
      setCanUndo(historyRef.current.canUndo());
      setCanRedo(historyRef.current.canRedo());
      setSelectedNoteIndex(null);
    }
  }, []);

  // Loop de Animação do Cursor e Disparo de Notas da Tablatura
  // REGRA INEGOCIÁVEL: Zero Loops de bateria ou sintetizadores em contratempo.
  const updatePlayback = useCallback(() => {
    if (!isPlaying) return;

    const ctx = getAudioContext();
    const elapsedReal = (ctx.currentTime - startTimeRef.current) * playbackRate;
    let newTime = pausedAtRef.current + elapsedReal;

    // Loop A-B
    if (isLooping && loopRange[1] > loopRange[0]) {
      if (newTime >= loopRange[1]) {
        newTime = loopRange[0];
        startTimeRef.current = ctx.currentTime;
        pausedAtRef.current = loopRange[0];
        nextNoteIndexRef.current = (tab.notes || []).findIndex((n) => n.timestamp >= loopRange[0]);
        if (nextNoteIndexRef.current === -1) nextNoteIndexRef.current = 0;
        lastBeatTimeRef.current.current = -1;
      }
    } else if (newTime >= duration) {
      setIsPlaying(false);
      setCurrentTime(0);
      pausedAtRef.current = 0;
      lastBeatTimeRef.current.current = -1;
      return;
    }

    setCurrentTime(newTime);

    // Se o metrônomo auditivo estiver ativado pelo usuário, sincroniza o clique
    if (metronomeEnabled) {
      metronome.syncTick(newTime, lastBeatTimeRef.current);
    }

    // Dispara EXCLUSIVAMENTE notas que constam na tablatura quando o cursor as alcança
    const notes = tab.notes || [];
    while (
      nextNoteIndexRef.current < notes.length &&
      notes[nextNoteIndexRef.current].timestamp <= newTime
    ) {
      const note = notes[nextNoteIndexRef.current];
      // Ignora pausas musicais (isRest) e notas já passadas há mais de 0.5s
      if (!note.isRest && newTime - note.timestamp < 0.5) {
        const strNum =
          note.stringNumber !== undefined
            ? note.stringNumber
            : note.strings
            ? note.strings[0]
            : 1;
        const fret = note.fret !== undefined && note.fret >= 0 ? note.fret : 0;
        const midi = (config.defaultTuningMidi[stringCount - strNum] || 40) + fret;
        playTabNote(midi, note.duration || 0.4);
      }
      nextNoteIndexRef.current++;
    }

    animationFrameRef.current = requestAnimationFrame(updatePlayback);
  }, [
    isPlaying,
    playbackRate,
    isLooping,
    loopRange,
    duration,
    tab.notes,
    metronomeEnabled,
    metronome,
    config.defaultTuningMidi,
    stringCount,
    playTabNote,
  ]);

  useEffect(() => {
    if (isPlaying) {
      animationFrameRef.current = requestAnimationFrame(updatePlayback);
    } else if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [isPlaying, updatePlayback]);

  function handlePlayPause() {
    const ctx = getAudioContext();
    if (isPlaying) {
      pausedAtRef.current = currentTime;
      setIsPlaying(false);
    } else {
      startTimeRef.current = ctx.currentTime;
      nextNoteIndexRef.current = (tab.notes || []).findIndex((n) => n.timestamp >= currentTime);
      if (nextNoteIndexRef.current === -1) nextNoteIndexRef.current = tab.notes?.length || 0;
      lastBeatTimeRef.current.current = -1;
      setIsPlaying(true);
    }
  }

  function handleStop() {
    setIsPlaying(false);
    setCurrentTime(0);
    pausedAtRef.current = 0;
    nextNoteIndexRef.current = 0;
    lastBeatTimeRef.current.current = -1;
  }

  function handleSeek(time: number) {
    const clamped = Math.max(0, Math.min(duration, time));
    setCurrentTime(clamped);
    pausedAtRef.current = clamped;
    lastBeatTimeRef.current.current = -1;
    if (isPlaying) {
      const ctx = getAudioContext();
      startTimeRef.current = ctx.currentTime;
      nextNoteIndexRef.current = (tab.notes || []).findIndex((n) => n.timestamp >= clamped);
      if (nextNoteIndexRef.current === -1) nextNoteIndexRef.current = tab.notes?.length || 0;
    }
  }

  // Atalhos de teclado ergonômicos
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handlePlayPause();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleSeek(currentTime + 5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleSeek(currentTime - 5);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNoteIndex !== null) {
        e.preventDefault();
        handleDeleteNote(selectedNoteIndex);
      } else if (/^[0-9]$/.test(e.key) && selectedNoteIndex !== null) {
        e.preventDefault();
        const currentFret = tab.notes?.[selectedNoteIndex]?.fret || 0;
        const newFret = currentFret > 0 && currentFret < 3 ? currentFret * 10 + parseInt(e.key, 10) : parseInt(e.key, 10);
        handleUpdateNoteFret(selectedNoteIndex, Math.min(config.maxFret, newFret));
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentTime, isPlaying, selectedNoteIndex, tab.notes, handleUndo, handleRedo, config.maxFret]);

  function handleTranspose(semitones: number) {
    const updated = TabEditorEngine.transpose(tab, semitones);
    applyTabMutation(updated);
  }

  function handleReoptimize() {
    const updated = TabEditorEngine.reoptimizeFingering(tab);
    applyTabMutation(updated);
  }

  function handleUpdateNoteFret(noteIdx: number, newFret: number) {
    const updated = TabEditorEngine.updateNote(tab, noteIdx, { fret: newFret });
    applyTabMutation(updated);
    if (tab.notes && tab.notes[noteIdx]) {
      const strNum = tab.notes[noteIdx].stringNumber || 1;
      const midi = (config.defaultTuningMidi[stringCount - strNum] || 40) + newFret;
      playTabNote(midi, 0.35);
    }
  }

  function handleUpdateNoteString(noteIdx: number, newString: number) {
    const updated = TabEditorEngine.updateNote(tab, noteIdx, {
      stringNumber: newString,
      strings: [newString],
    });
    applyTabMutation(updated);
  }

  function handleUpdateNoteTechnique(noteIdx: number, tech: TabNoteTechnique) {
    const updated = TabEditorEngine.setNoteTechnique(tab, noteIdx, tech, bendSteps);
    applyTabMutation(updated);
  }

  function handleUpdateNoteDuration(noteIdx: number, durSec: number) {
    const updated = TabEditorEngine.setNoteDuration(tab, noteIdx, durSec);
    applyTabMutation(updated);
  }

  function handleDeleteNote(noteIdx: number) {
    const updated = TabEditorEngine.deleteNote(tab, noteIdx);
    applyTabMutation(updated);
    setSelectedNoteIndex(null);
  }

  function handleAddNoteOnString(stringNumber: number) {
    const newNote: TabNoteEvent = {
      timestamp: Number(currentTime.toFixed(2)),
      stringNumber,
      strings: [stringNumber],
      fret: 0,
      duration: selectedDuration,
      technique: selectedTechnique !== 'normal' ? selectedTechnique : undefined,
      bendValue: selectedTechnique === 'bend' ? bendSteps : undefined,
    };
    const updated = TabEditorEngine.addNote(tab, newNote);
    applyTabMutation(updated);

    const midi = config.defaultTuningMidi[stringCount - stringNumber] || 40;
    playTabNote(midi, selectedDuration);

    const newIdx = (updated.notes || []).findIndex((n) => n.timestamp === newNote.timestamp);
    if (newIdx !== -1) setSelectedNoteIndex(newIdx);
  }

  function handleAddRest() {
    const updated = TabEditorEngine.addRest(tab, currentTime, selectedDuration);
    applyTabMutation(updated);
  }

  function handleCopySelected() {
    if (selectedNoteIndex === null) return;
    const copied = TabEditorEngine.copyNotes(tab, [selectedNoteIndex]);
    setClipboardNotes(copied);
  }

  function handlePasteAtCursor() {
    if (clipboardNotes.length === 0) return;
    const updated = TabEditorEngine.pasteNotes(tab, currentTime, clipboardNotes);
    applyTabMutation(updated);
  }

  async function handleSave() {
    setSaveStatus('saving');
    try {
      if (onSave) {
        await onSave(tab);
      }
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2500);
    } catch (e) {
      setSaveStatus('idle');
    }
  }

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const cursorPercent = Math.min(100, Math.max(0, (currentTime / duration) * 100));
  const beatsPerMeasure = metronome.getBeatsPerMeasure();

  return (
    <div
      style={{
        background: '#0c0c0e',
        border: '1px solid #27272a',
        borderRadius: 14,
        padding: 20,
        marginBottom: 24,
      }}
      data-testid="synchronized-tab-player"
    >
      {/* 1. Barra de Título & Ferramentas Rápidas */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h2
            style={{
              margin: 0,
              fontSize: 18,
              color: '#f4f4f5',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            ▶️ Reprodutor & Estúdio de Tablatura Sincronizada
          </h2>
          <span style={{ fontSize: 12, color: '#a1a1aa' }}>
            {tab.title} · {config.name} · {tab.bpm} BPM · {tab.notes?.length || 0} notas · {tab.chords?.length || 0} acordes
          </span>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {/* Seletor de Modo: Estudo vs Editor */}
          <button
            onClick={() => setEditorMode(!editorMode)}
            style={{
              background: editorMode ? 'rgba(16, 185, 129, 0.2)' : '#18181b',
              border: editorMode ? '1px solid #10b981' : '1px solid #3f3f46',
              color: editorMode ? '#10b981' : '#d4d4d8',
              borderRadius: 6,
              padding: '6px 12px',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
            data-testid="toggle-editor-mode-btn"
          >
            {editorMode ? '✓ Modo Editor Profissional Ativo' : '✏️ Ativar Modo Editor'}
          </button>

          <button
            onClick={() => setShowMixer(!showMixer)}
            style={{
              background: showMixer ? 'rgba(56, 189, 248, 0.2)' : '#18181b',
              border: '1px solid #3f3f46',
              color: showMixer ? '#38bdf8' : '#d4d4d8',
              borderRadius: 6,
              padding: '6px 12px',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            🎛️ {showMixer ? 'Ocultar Mixer' : 'Mixer de Stems'}
          </button>

          <button
            onClick={() => handleTranspose(1)}
            style={{
              background: '#18181b',
              border: '1px solid #3f3f46',
              color: '#d4d4d8',
              borderRadius: 6,
              padding: '6px 10px',
              fontSize: 12,
              cursor: 'pointer',
            }}
            title="Transpor +1 semitom"
          >
            Tom +1
          </button>
          <button
            onClick={() => handleTranspose(-1)}
            style={{
              background: '#18181b',
              border: '1px solid #3f3f46',
              color: '#d4d4d8',
              borderRadius: 6,
              padding: '6px 10px',
              fontSize: 12,
              cursor: 'pointer',
            }}
            title="Transpor -1 semitom"
          >
            Tom -1
          </button>

          <button
            onClick={handleReoptimize}
            style={{
              background: '#18181b',
              border: '1px solid #3f3f46',
              color: '#10b981',
              borderRadius: 6,
              padding: '6px 10px',
              fontSize: 12,
              cursor: 'pointer',
            }}
            title="Recalcular digitação mais ergonômica com Dijkstra Fret Optimizer"
          >
            ⚡ Otimizar Braço
          </button>

          <Button
            variant="secondary"
            onClick={() => setExportModalOpen(true)}
            style={{ padding: '6px 12px', fontSize: 12 }}
          >
            📥 Exportar
          </Button>

          <Button
            variant="primary"
            onClick={handleSave}
            disabled={saveStatus === 'saving'}
            style={{ padding: '6px 14px', fontSize: 12 }}
          >
            {saveStatus === 'saving' ? 'Salvando...' : saveStatus === 'saved' ? '✓ Salvo!' : 'Salvar Tablatura'}
          </Button>
        </div>
      </div>

      {/* 2. Barra de Metrônomo Auditivo Soberano */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          marginBottom: 16,
          padding: '10px 14px',
          background: '#141418',
          borderRadius: 8,
          border: '1px solid #27272a',
          flexWrap: 'wrap',
        }}
        data-testid="metronome-control-bar"
      >
        <span style={{ fontSize: 12, color: '#a1a1aa', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
          🥁 Metrônomo Auditivo:
        </span>

        {/* Botão de Ligar / Desligar */}
        <button
          onClick={() => setMetronomeEnabled(!metronomeEnabled)}
          style={{
            padding: '5px 12px',
            borderRadius: 6,
            border: metronomeEnabled ? '1px solid #10b981' : '1px solid #3f3f46',
            background: metronomeEnabled ? 'rgba(16, 185, 129, 0.25)' : '#27272a',
            color: metronomeEnabled ? '#10b981' : '#a1a1aa',
            fontSize: 12,
            fontWeight: 800,
            cursor: 'pointer',
          }}
          data-testid="metronome-toggle-btn"
        >
          {metronomeEnabled ? '🔔 LIGADO' : '🔕 DESLIGADO'}
        </button>

        {/* LEDs de Pulso Visual do Compasso */}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {Array.from({ length: beatsPerMeasure }).map((_, idx) => {
            const beatNum = idx + 1;
            const isCurrent = activeBeat === beatNum;
            const isDown = isCurrent ? isDownbeat : beatNum === 1;

            return (
              <div
                key={beatNum}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 10,
                  fontWeight: 900,
                  background: isCurrent && metronomeEnabled
                    ? isDown
                      ? '#ef4444'
                      : '#10b981'
                    : '#27272a',
                  color: isCurrent && metronomeEnabled ? '#000' : '#a1a1aa',
                  boxShadow:
                    isCurrent && metronomeEnabled
                      ? `0 0 10px ${isDown ? '#ef4444' : '#10b981'}`
                      : 'none',
                  transition: 'background 0.05s ease',
                }}
                title={`Tempo ${beatNum} de ${beatsPerMeasure}`}
              >
                {beatNum}
              </div>
            );
          })}
        </div>

        {/* Controle de Volume Independente */}
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            color: '#a1a1aa',
          }}
        >
          Volume Metrônomo:
          <input
            type="range"
            min="0"
            max="1.5"
            step="0.05"
            value={metronomeVolume}
            onChange={(e) => setMetronomeVolume(parseFloat(e.target.value))}
            style={{ width: 80, accentColor: '#10b981', cursor: 'pointer' }}
            aria-label="Volume do metrônomo"
            title="Volume independente do clique (continua soando mesmo com áudio em mudo)"
          />
          <span style={{ fontSize: 11, minWidth: 32 }}>{Math.round(metronomeVolume * 100)}%</span>
        </label>

        {/* Fórmula de Compasso */}
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#a1a1aa' }}>
          Compasso:
          <select
            value={timeSignature}
            onChange={(e) => setTimeSignature(e.target.value as MetronomeTimeSignature)}
            style={{
              background: '#27272a',
              border: '1px solid #3f3f46',
              color: '#10b981',
              borderRadius: 4,
              padding: '2px 6px',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            <option value="4/4">4/4</option>
            <option value="3/4">3/4</option>
            <option value="2/4">2/4</option>
            <option value="6/8">6/8</option>
          </select>
        </label>

        {/* Tap Tempo */}
        <button
          onClick={() => {
            const calculated = metronome.tap();
            if (calculated) {
              const updated = TabEditorEngine.changeTempo(tab, calculated);
              applyTabMutation(updated);
            }
          }}
          style={{
            padding: '4px 8px',
            borderRadius: 4,
            background: '#27272a',
            border: '1px solid #3f3f46',
            color: '#38bdf8',
            fontSize: 11,
            cursor: 'pointer',
            fontWeight: 700,
          }}
          title="Clique no ritmo desejado para ajustar o BPM"
        >
          👆 Tap Tempo
        </button>
      </div>

      {/* 3. Barra de Ferramentas do Modo Editor Profissional (Priority Zero) */}
      {editorMode && (
        <div
          style={{
            marginBottom: 16,
            padding: '12px 14px',
            background: '#121216',
            borderRadius: 8,
            border: '1px solid #10b981',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
          data-testid="editor-toolbar"
        >
          {/* Linha 1: Undo/Redo, Duração da Nota e Inserção de Pausa */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#10b981' }}>
              🛠️ Ferramentas de Partitura:
            </span>

            <Button
              variant="secondary"
              onClick={handleUndo}
              disabled={!canUndo}
              style={{ padding: '3px 8px', fontSize: 11 }}
              title="Desfazer última alteração (Ctrl+Z)"
            >
              ↩ Desfazer
            </Button>
            <Button
              variant="secondary"
              onClick={handleRedo}
              disabled={!canRedo}
              style={{ padding: '3px 8px', fontSize: 11 }}
              title="Refazer alteração (Ctrl+Y)"
            >
              ↪ Refazer
            </Button>

            <span style={{ color: '#3f3f46' }}>|</span>

            {/* Seletor de Duração Rítmica */}
            <span style={{ fontSize: 11, color: '#a1a1aa' }}>Duração:</span>
            {[
              { label: 'Semibreve (1)', val: 2.0 },
              { label: 'Mínima (1/2)', val: 1.0 },
              { label: 'Semínima (1/4)', val: 0.5 },
              { label: 'Colcheia (1/8)', val: 0.25 },
              { label: 'Semicolcheia (1/16)', val: 0.125 },
            ].map((d) => (
              <button
                key={d.val}
                onClick={() => setSelectedDuration(d.val)}
                style={{
                  padding: '3px 8px',
                  borderRadius: 4,
                  border: selectedDuration === d.val ? '1px solid #10b981' : '1px solid #3f3f46',
                  background: selectedDuration === d.val ? 'rgba(16, 185, 129, 0.25)' : '#27272a',
                  color: selectedDuration === d.val ? '#10b981' : '#d4d4d8',
                  fontSize: 11,
                  cursor: 'pointer',
                  fontWeight: selectedDuration === d.val ? 800 : 400,
                }}
              >
                {d.label}
              </button>
            ))}

            <button
              onClick={handleAddRest}
              style={{
                padding: '3px 10px',
                borderRadius: 4,
                background: 'rgba(239, 68, 68, 0.2)',
                border: '1px solid rgba(239, 68, 68, 0.4)',
                color: '#ef4444',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
              title="Adiciona pausa musical no cursor temporal"
            >
              ⏸️ Inserir Pausa (Rest)
            </button>
          </div>

          {/* Linha 2: Seletor de Técnicas Expressivas & Clipboard */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, color: '#a1a1aa' }}>Técnica Expressiva:</span>
            {[
              { id: 'normal', label: 'Normal' },
              { id: 'hammer', label: 'Hammer-on (h)' },
              { id: 'pull', label: 'Pull-off (p)' },
              { id: 'slide', label: 'Slide (/)' },
              { id: 'bend', label: 'Bend (b)' },
              { id: 'palm_mute', label: 'Palm Mute (pm)' },
              { id: 'vibrato', label: 'Vibrato (~)' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setSelectedTechnique(t.id as TabNoteTechnique);
                  if (selectedNoteIndex !== null) {
                    handleUpdateNoteTechnique(selectedNoteIndex, t.id as TabNoteTechnique);
                  }
                }}
                style={{
                  padding: '3px 8px',
                  borderRadius: 4,
                  border: selectedTechnique === t.id ? '1px solid #38bdf8' : '1px solid #3f3f46',
                  background: selectedTechnique === t.id ? 'rgba(56, 189, 248, 0.25)' : '#27272a',
                  color: selectedTechnique === t.id ? '#38bdf8' : '#d4d4d8',
                  fontSize: 11,
                  cursor: 'pointer',
                  fontWeight: selectedTechnique === t.id ? 800 : 400,
                }}
              >
                {t.label}
              </button>
            ))}

            {selectedTechnique === 'bend' && (
              <label style={{ fontSize: 11, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: 4 }}>
                Degraus:
                <select
                  value={bendSteps}
                  onChange={(e) => setBendSteps(parseFloat(e.target.value))}
                  style={{ background: '#27272a', color: '#fff', border: '1px solid #3f3f46', fontSize: 11, borderRadius: 4 }}
                >
                  <option value={0.5}>1/2 Tom</option>
                  <option value={1.0}>1 Tom Inteiro</option>
                  <option value={1.5}>1 1/2 Tons</option>
                  <option value={2.0}>2 Tons</option>
                </select>
              </label>
            )}

            <span style={{ color: '#3f3f46' }}>|</span>

            {/* Clipboard */}
            <button
              onClick={handleCopySelected}
              disabled={selectedNoteIndex === null}
              style={{
                padding: '3px 8px',
                borderRadius: 4,
                background: '#27272a',
                border: '1px solid #3f3f46',
                color: selectedNoteIndex !== null ? '#fff' : '#a1a1aa',
                fontSize: 11,
                cursor: selectedNoteIndex !== null ? 'pointer' : 'not-allowed',
              }}
              title="Copiar nota selecionada"
            >
              📋 Copiar
            </button>
            <button
              onClick={handlePasteAtCursor}
              disabled={clipboardNotes.length === 0}
              style={{
                padding: '3px 8px',
                borderRadius: 4,
                background: clipboardNotes.length > 0 ? 'rgba(16, 185, 129, 0.2)' : '#27272a',
                border: '1px solid #3f3f46',
                color: clipboardNotes.length > 0 ? '#10b981' : '#a1a1aa',
                fontSize: 11,
                cursor: clipboardNotes.length > 0 ? 'pointer' : 'not-allowed',
              }}
              title="Colar notas no cursor temporal atual"
            >
              📥 Colar no Cursor ({clipboardNotes.length})
            </button>
          </div>
        </div>
      )}

      {/* 4. Mixer de Stems */}
      {showMixer && (
        <div style={{ marginBottom: 16 }}>
          <StemsMixerWidget
            onGainChange={(gains) => setStemGains(gains)}
            stemsAvailable={true}
            // Diretiva 007: o player da tab SINTETIZA as notas; não há multitrack de estúdio
            // (antes: tabs importadas apareciam como "faixas master isoladas em estúdio")
            provenance="SYNTHESIZED_ACCOMPANIMENT"
          />
        </div>
      )}

      {/* 5. Guia Rítmico de Levadas */}
      <StrummingPatternWidget
        songId={tab.songId || tab.id}
        songTitle={tab.title}
        songBpm={tab.bpm || 120}
        currentChord={activeChord}
        notes={tab.notes}
      />

      {/* 6. Dicionário de Acordes da Música */}
      {tab.chords && tab.chords.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: 6 }}>
              🎸 Acordes da Música:
            </span>
            {activeChord && (
              <span
                style={{
                  fontSize: 12,
                  background: 'rgba(16, 185, 129, 0.2)',
                  color: '#10b981',
                  border: '1px solid #10b981',
                  padding: '2px 8px',
                  borderRadius: 6,
                  fontWeight: 800,
                }}
              >
                Acorde Atual: {activeChord.name}
              </span>
            )}
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Diagramas de acordes (role para o lado)"
            style={{
              display: 'flex',
              gap: 10,
              overflowX: 'auto',
              paddingBottom: 6,
              scrollbarWidth: 'thin',
            }}
          >
            {tab.chords.map((chord, idx) => (
              <ChordDiagramWidget
                key={idx}
                chord={chord}
                isActive={activeChord?.name === chord.name}
                onPlay={() => {}}
              />
            ))}
          </div>
        </div>
      )}

      {/* Alternador de Modo de Notação e Notação Profissional AlphaTab */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 6, background: '#18181b', padding: 4, borderRadius: 8, border: '1px solid #27272a' }}>
          <button
            type="button"
            onClick={() => setNotationDisplayMode('alphatab')}
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              background: notationDisplayMode === 'alphatab' ? '#10b981' : 'transparent',
              color: notationDisplayMode === 'alphatab' ? '#000' : '#a1a1aa',
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
              border: 'none',
              transition: 'all 0.15s ease',
            }}
          >
            🎼 Notação Oficial (AlphaTab)
          </button>
          <button
            type="button"
            onClick={() => setNotationDisplayMode('editor')}
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              background: notationDisplayMode === 'editor' ? '#3b82f6' : 'transparent',
              color: notationDisplayMode === 'editor' ? '#fff' : '#a1a1aa',
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
              border: 'none',
              transition: 'all 0.15s ease',
            }}
          >
            ✏️ Grade de Edição Interativa
          </button>
        </div>
        <span style={{ fontSize: 11, color: '#a1a1aa' }}>
          Renderização com compassos, claves, armaduras e divisão proporcional
        </span>
      </div>

      {/* Notação Oficial Industrial AlphaTab (Code-Splitted via Suspense) */}
      <div style={{ marginBottom: 20 }}>
        <React.Suspense
          fallback={
            <div style={{ padding: 24, textAlign: 'center', color: '#a1a1aa', background: '#09090b', borderRadius: 8, border: '1px solid #1f1f23' }}>
              Carregando Notação Musical Oficial...
            </div>
          }
        >
          <AlphaTabViewer
            tab={tab}
            currentTime={currentTime}
            isPlaying={isPlaying}
          />
        </React.Suspense>
      </div>

      {/* 7. Grade da Tablatura com Cursor Móvel & Interatividade */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Grade da tablatura (role para o lado)"
        style={{
          position: 'relative',
          background: '#09090b',
          border: '1px solid #1f1f23',
          borderRadius: 8,
          padding: '28px 16px',
          overflowX: 'auto',
          fontFamily: 'monospace',
          userSelect: 'none',
        }}
      >
        <div style={{ position: 'relative', minWidth: 720, paddingRight: 40 }}>
          {/* Indicador do Acorde Ativo Flutuando no Playhead */}
          {activeChord && (
            <div
              style={{
                position: 'absolute',
                top: -24,
                left: `${cursorPercent}%`,
                transform: 'translateX(-50%)',
                background: '#10b981',
                color: '#000',
                padding: '2px 8px',
                borderRadius: 4,
                fontSize: 11,
                fontWeight: 900,
                boxShadow: '0 0 12px rgba(16, 185, 129, 0.6)',
                zIndex: 15,
                pointerEvents: 'none',
              }}
            >
              {activeChord.name}
            </div>
          )}

          {/* Cursor de Linha Temporal (Playhead) */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${cursorPercent}%`,
              width: 3,
              background: '#dc2626',
              boxShadow: '0 0 10px #ef4444',
              zIndex: 10,
              pointerEvents: 'none',
              transition: isPlaying ? 'none' : 'left 0.1s ease',
            }}
          >
            <div
              style={{
                position: 'absolute',
                bottom: -20,
                left: -18,
                background: '#dc2626',
                color: '#fff',
                fontSize: 10,
                fontWeight: 700,
                padding: '1px 4px',
                borderRadius: 4,
              }}
            >
              {formatTimer(currentTime)}
            </div>
          </div>

          {/* Cordas da Tablatura */}
          {stringNames.map((strName, strIdx) => {
            const stringNumber = strIdx + 1; // 1 = agudo
            return (
              <div
                key={stringNumber}
                onClick={(e) => {
                  if (
                    e.target === e.currentTarget ||
                    (e.target as HTMLElement).className?.includes('string-line')
                  ) {
                    handleAddNoteOnString(stringNumber);
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  height: 34,
                  position: 'relative',
                  cursor: 'crosshair',
                }}
                title={`Corda ${stringNumber} (${strName}) — Clique para adicionar nota no cursor atual`}
              >
                <div style={{ width: 36, fontWeight: 'bold', color: '#10b981', fontSize: 13 }}>
                  {strName}|
                </div>

                <div
                  className="string-line"
                  style={{
                    flex: 1,
                    height: 2,
                    background: '#27272a',
                    position: 'relative',
                  }}
                >
                  {/* Notas na corda */}
                  {tab.notes &&
                    tab.notes
                      .map((n, originalIdx) => ({ n, originalIdx }))
                      .filter(
                        ({ n }) =>
                          (n.stringNumber !== undefined
                            ? n.stringNumber
                            : n.strings
                            ? n.strings[0]
                            : 1) === stringNumber
                      )
                      .map(({ n, originalIdx }) => {
                        const notePercent = Math.min(
                          98,
                          Math.max(0, (n.timestamp / duration) * 100)
                        );
                        const isHit = Math.abs(currentTime - n.timestamp) < 0.15;
                        const isSelected = selectedNoteIndex === originalIdx;
                        const isRest = n.isRest;

                        // Distintivo de técnica (h, p, /, b, pm, ~)
                        let badge = '';
                        if (n.technique === 'hammer') badge = 'h';
                        else if (n.technique === 'pull') badge = 'p';
                        else if (n.technique === 'slide') badge = '/';
                        else if (n.technique === 'bend') badge = 'b';
                        else if (n.technique === 'palm_mute') badge = 'pm';
                        else if (n.technique === 'vibrato') badge = '~';

                        return (
                          <div
                            key={originalIdx}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedNoteIndex(isSelected ? null : originalIdx);
                              if (!isRest) {
                                const midi =
                                  (config.defaultTuningMidi[stringCount - stringNumber] || 40) +
                                  (n.fret || 0);
                                playTabNote(midi, n.duration || 0.4);
                              }
                            }}
                            title={`Tempo: ${n.timestamp}s | Casa: ${n.fret}${
                              n.technique ? ` | Técnica: ${n.technique}` : ''
                            } | Clique para selecionar e editar`}
                            style={{
                              position: 'absolute',
                              left: `${notePercent}%`,
                              top: -12,
                              background: isHit
                                ? '#f59e0b'
                                : isSelected
                                ? '#38bdf8'
                                : isRest
                                ? '#52525b'
                                : '#10b981',
                              color: isRest ? '#e4e4e7' : '#000',
                              borderRadius: 4,
                              padding: '2px 6px',
                              fontSize: 12,
                              fontWeight: 800,
                              transform: 'translateX(-50%)',
                              cursor: 'pointer',
                              boxShadow: isHit
                                ? '0 0 12px #f59e0b'
                                : isSelected
                                ? '0 0 8px #38bdf8'
                                : 'none',
                              zIndex: 5,
                              border: isSelected ? '1px solid #fff' : 'none',
                            }}
                          >
                            {isRest ? '⏸' : `${n.fret !== undefined ? n.fret : 0}${badge}`}
                          </div>
                        );
                      })}
                </div>
                <div style={{ width: 14, color: '#27272a' }}>|</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 8. Painel de Edição da Nota Selecionada */}
      {selectedNoteIndex !== null && tab.notes && tab.notes[selectedNoteIndex] && (
        <div
          style={{
            marginTop: 12,
            background: '#18181b',
            border: '1px solid #38bdf8',
            borderRadius: 8,
            padding: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
          data-testid="selected-note-inspector"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, color: '#38bdf8', fontWeight: 700 }}>
              ✏️ Nota Selecionada (t = {tab.notes[selectedNoteIndex].timestamp}s):
            </span>

            {/* Traste / Casa */}
            <label style={{ fontSize: 12, color: '#a1a1aa', display: 'flex', alignItems: 'center', gap: 6 }}>
              Casa (Fret):
              <input
                type="number"
                min="0"
                max={config.maxFret}
                value={tab.notes[selectedNoteIndex].fret || 0}
                onChange={(e) =>
                  handleUpdateNoteFret(selectedNoteIndex, parseInt(e.target.value, 10) || 0)
                }
                style={{
                  width: 50,
                  background: '#27272a',
                  border: '1px solid #3f3f46',
                  color: '#fff',
                  borderRadius: 4,
                  padding: '2px 6px',
                  textAlign: 'center',
                }}
              />
            </label>

            {/* Corda */}
            <label style={{ fontSize: 12, color: '#a1a1aa', display: 'flex', alignItems: 'center', gap: 6 }}>
              Corda:
              <select
                value={tab.notes[selectedNoteIndex].stringNumber || 1}
                onChange={(e) =>
                  handleUpdateNoteString(selectedNoteIndex, parseInt(e.target.value, 10) || 1)
                }
                style={{
                  background: '#27272a',
                  border: '1px solid #3f3f46',
                  color: '#fff',
                  borderRadius: 4,
                  padding: '2px 6px',
                }}
              >
                {stringNames.map((sName, sIdx) => (
                  <option key={sIdx + 1} value={sIdx + 1}>
                    Corda {sIdx + 1} ({sName})
                  </option>
                ))}
              </select>
            </label>

            {/* Duração */}
            <label style={{ fontSize: 12, color: '#a1a1aa', display: 'flex', alignItems: 'center', gap: 6 }}>
              Duração:
              <select
                value={tab.notes[selectedNoteIndex].duration || 0.5}
                onChange={(e) =>
                  handleUpdateNoteDuration(selectedNoteIndex, parseFloat(e.target.value) || 0.5)
                }
                style={{
                  background: '#27272a',
                  border: '1px solid #3f3f46',
                  color: '#fff',
                  borderRadius: 4,
                  padding: '2px 6px',
                }}
              >
                <option value={2.0}>Semibreve (2.0s)</option>
                <option value={1.0}>Mínima (1.0s)</option>
                <option value={0.5}>Semínima (0.5s)</option>
                <option value={0.25}>Colcheia (0.25s)</option>
                <option value={0.125}>Semicolcheia (0.125s)</option>
              </select>
            </label>

            {/* Técnica */}
            <label style={{ fontSize: 12, color: '#a1a1aa', display: 'flex', alignItems: 'center', gap: 6 }}>
              Técnica:
              <select
                value={tab.notes[selectedNoteIndex].technique || 'normal'}
                onChange={(e) =>
                  handleUpdateNoteTechnique(selectedNoteIndex, e.target.value as TabNoteTechnique)
                }
                style={{
                  background: '#27272a',
                  border: '1px solid #3f3f46',
                  color: '#38bdf8',
                  borderRadius: 4,
                  padding: '2px 6px',
                  fontWeight: 700,
                }}
              >
                <option value="normal">Normal</option>
                <option value="hammer">Hammer-on</option>
                <option value="pull">Pull-off</option>
                <option value="slide">Slide</option>
                <option value="bend">Bend</option>
                <option value="palm_mute">Palm Mute</option>
                <option value="vibrato">Vibrato</option>
              </select>
            </label>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              variant="secondary"
              onClick={() => {
                const n = tab.notes![selectedNoteIndex];
                const strNum = n.stringNumber || 1;
                const midi =
                  (config.defaultTuningMidi[stringCount - strNum] || 40) + (n.fret || 0);
                playTabNote(midi, n.duration || 0.5);
              }}
              style={{ padding: '4px 10px', fontSize: 12 }}
            >
              🔊 Ouvir Nota
            </Button>
            <Button
              variant="secondary"
              onClick={() => handleDeleteNote(selectedNoteIndex)}
              style={{
                padding: '4px 10px',
                fontSize: 12,
                background: 'rgba(239, 68, 68, 0.2)',
                color: '#ef4444',
                border: '1px solid rgba(239, 68, 68, 0.4)',
              }}
            >
              🗑️ Excluir Nota
            </Button>
            <Button
              variant="secondary"
              onClick={() => setSelectedNoteIndex(null)}
              style={{ padding: '4px 10px', fontSize: 12 }}
            >
              Fechar
            </Button>
          </div>
        </div>
      )}

      {/* 9. Barra de Transporte e Controles de Execução */}
      <div
        style={{
          marginTop: 16,
          background: '#121216',
          border: '1px solid #27272a',
          borderRadius: 10,
          padding: 14,
        }}
      >
        {/* Barra de Progresso / Scrubber */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <span style={{ fontSize: 12, color: '#a1a1aa', minWidth: 42 }}>{formatTimer(currentTime)}</span>
          <input
            type="range"
            min="0"
            max={duration}
            step="0.1"
            value={currentTime}
            onChange={(e) => handleSeek(parseFloat(e.target.value))}
            aria-label="Posição na música"
            aria-valuetext={`${formatTimer(currentTime)} de ${formatTimer(duration)}`}
            style={{ flex: 1, accentColor: '#10b981', cursor: 'pointer' }}
          />
          <span style={{ fontSize: 12, color: '#a1a1aa', minWidth: 42 }}>{formatTimer(duration)}</span>
        </div>

        {/* Botões de Ação */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              onClick={handleStop}
              style={{
                background: '#27272a',
                border: 'none',
                color: '#fff',
                borderRadius: 6,
                padding: '8px 12px',
                fontSize: 13,
                cursor: 'pointer',
              }}
              title="Parar e voltar ao início"
            >
              ⏹️ Stop
            </button>

            <button
              onClick={handlePlayPause}
              style={{
                background: isPlaying ? '#f59e0b' : '#10b981',
                border: 'none',
                color: '#000',
                borderRadius: 8,
                padding: '8px 22px',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
              data-testid="play-pause-btn"
            >
              {isPlaying ? '⏸️ Pausar (Space)' : '▶️ Tocar Tablatura (Space)'}
            </button>

            <button
              onClick={() => handleSeek(currentTime - 5)}
              style={{
                background: 'transparent',
                border: '1px solid #3f3f46',
                color: '#a1a1aa',
                borderRadius: 6,
                padding: '6px 10px',
                fontSize: 12,
                cursor: 'pointer',
              }}
              title="Voltar 5 segundos (Seta Esquerda)"
            >
              ⏪ -5s
            </button>
            <button
              onClick={() => handleSeek(currentTime + 5)}
              style={{
                background: 'transparent',
                border: '1px solid #3f3f46',
                color: '#a1a1aa',
                borderRadius: 6,
                padding: '6px 10px',
                fontSize: 12,
                cursor: 'pointer',
              }}
              title="Avançar 5 segundos (Seta Direita)"
            >
              +5s ⏩
            </button>
          </div>

          {/* Velocidade e Loop */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label style={{ fontSize: 12, color: '#a1a1aa', display: 'flex', alignItems: 'center', gap: 6 }}>
              Velocidade:
              <select
                value={playbackRate}
                onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
                style={{
                  background: '#18181b',
                  border: '1px solid #3f3f46',
                  color: '#10b981',
                  borderRadius: 6,
                  padding: '4px 8px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <option value={0.5}>0.50x (Super Lento)</option>
                <option value={0.75}>0.75x (Treino)</option>
                <option value={1.0}>1.00x (Normal)</option>
                <option value={1.25}>1.25x (Acelerado)</option>
              </select>
            </label>

            <button
              onClick={() => setIsLooping(!isLooping)}
              style={{
                background: isLooping ? 'rgba(16, 185, 129, 0.2)' : 'transparent',
                border: isLooping ? '1px solid #10b981' : '1px solid #3f3f46',
                color: isLooping ? '#10b981' : '#a1a1aa',
                borderRadius: 6,
                padding: '6px 10px',
                fontSize: 12,
                cursor: 'pointer',
                fontWeight: isLooping ? 700 : 400,
              }}
              title="Repetir trecho continuamente (Loop)"
            >
              🔁 Loop {isLooping ? 'ON' : 'OFF'}
            </button>

            {isLooping && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  onClick={() => setLoopRange([currentTime, Math.max(currentTime + 1, loopRange[1])])}
                  style={{
                    background: '#27272a',
                    border: '1px solid #3f3f46',
                    color: '#38bdf8',
                    borderRadius: 4,
                    padding: '3px 6px',
                    fontSize: 11,
                    cursor: 'pointer',
                    fontWeight: 700,
                  }}
                  title="Marcar início do Loop (Ponto A) no cursor atual"
                >
                  A: {loopRange[0].toFixed(1)}s
                </button>
                <button
                  onClick={() => setLoopRange([Math.min(loopRange[0], currentTime - 1), currentTime])}
                  style={{
                    background: '#27272a',
                    border: '1px solid #3f3f46',
                    color: '#38bdf8',
                    borderRadius: 4,
                    padding: '3px 6px',
                    fontSize: 11,
                    cursor: 'pointer',
                    fontWeight: 700,
                  }}
                  title="Marcar fim do Loop (Ponto B) no cursor atual"
                >
                  B: {loopRange[1].toFixed(1)}s
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 10. Modal de Exportação */}
      <TabExportModal
        tab={tab}
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
      />
    </div>
  );
};
