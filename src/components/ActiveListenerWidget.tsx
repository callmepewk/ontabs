// src/components/ActiveListenerWidget.tsx
// OnTabs Active Listener 2.0: Instrument-First Intelligence, Professional Tuner,
// Metronome com Tap Tempo, Avaliação Separada de Pitch/Timing e Modo Vocal Secundário.

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { calculateTunerPitch, ACTIVE_LISTENER_PRIVACY_DISCLOSURE, evaluateGuidedPitch, buildGuidedPracticeTargets, ACTIVE_LISTENER_PITCH_RANGE, describeMicrophoneError, ACTIVE_LISTENER_KNOWN_LIMITS } from '@/engine/activeListener';
import { estimatePitchAutocorrelation, extractWindowChroma } from '@/engine/audioAnalysis';
import { identifyChordFromChroma, ChordCandidate } from '@/engine/chords';
import { CHROMATIC_SHARPS } from '@/engine/notes';
import { CanonicalMusicalEvent, canonicalEventsToTabNotes } from '@/engine/canonicalEvents';
import { exportToMidi, exportToAsciiTab, downloadFile } from '@/engine/tabExport';
import { Tab, TabNoteEvent } from '@/types/domain';

export interface ActiveListenerWidgetProps {
  activeTab?: Tab;
}

export type ActiveListenerTabMode = 'instrument_tuner' | 'metronome' | 'guided_practice' | 'vocal_mode';
export type TunerPreset = 'guitar_standard' | 'bass_4string' | 'bass_5string' | 'drop_d' | 'chromatic';

export interface TunerStringTarget {
  name: string;
  targetMidi: number;
  targetHz: number;
  stringNumber: number;
}

export const TUNER_PRESETS: Record<TunerPreset, { name: string; strings: TunerStringTarget[] }> = {
  guitar_standard: {
    name: 'Guitarra / Violão (E A D G B E)',
    strings: [
      { name: '1E (Mizinha)', targetMidi: 64, targetHz: 329.63, stringNumber: 1 },
      { name: '2B (Si)', targetMidi: 59, targetHz: 246.94, stringNumber: 2 },
      { name: '3G (Sol)', targetMidi: 55, targetHz: 196.00, stringNumber: 3 },
      { name: '4D (Ré)', targetMidi: 50, targetHz: 146.83, stringNumber: 4 },
      { name: '5A (Lá)', targetMidi: 45, targetHz: 110.00, stringNumber: 5 },
      { name: '6E (Mizão)', targetMidi: 40, targetHz: 82.41, stringNumber: 6 },
    ],
  },
  drop_d: {
    name: 'Drop D (D A D G B E)',
    strings: [
      { name: '1E', targetMidi: 64, targetHz: 329.63, stringNumber: 1 },
      { name: '2B', targetMidi: 59, targetHz: 246.94, stringNumber: 2 },
      { name: '3G', targetMidi: 55, targetHz: 196.00, stringNumber: 3 },
      { name: '4D', targetMidi: 50, targetHz: 146.83, stringNumber: 4 },
      { name: '5A', targetMidi: 45, targetHz: 110.00, stringNumber: 5 },
      { name: '6D (Drop Ré)', targetMidi: 38, targetHz: 73.42, stringNumber: 6 },
    ],
  },
  bass_4string: {
    name: 'Contrabaixo 4 Cordas (E A D G)',
    strings: [
      { name: '1G (Sol)', targetMidi: 43, targetHz: 98.00, stringNumber: 1 },
      { name: '2D (Ré)', targetMidi: 38, targetHz: 73.42, stringNumber: 2 },
      { name: '3A (Lá)', targetMidi: 33, targetHz: 55.00, stringNumber: 3 },
      { name: '4E (Mi)', targetMidi: 28, targetHz: 41.20, stringNumber: 4 },
    ],
  },
  bass_5string: {
    name: 'Contrabaixo 5 Cordas (B E A D G)',
    strings: [
      { name: '1G (Sol)', targetMidi: 43, targetHz: 98.00, stringNumber: 1 },
      { name: '2D (Ré)', targetMidi: 38, targetHz: 73.42, stringNumber: 2 },
      { name: '3A (Lá)', targetMidi: 33, targetHz: 55.00, stringNumber: 3 },
      { name: '4E (Mi)', targetMidi: 28, targetHz: 41.20, stringNumber: 4 },
      { name: '5B (Si Grave)', targetMidi: 23, targetHz: 30.87, stringNumber: 5 },
    ],
  },
  chromatic: {
    name: 'Cromático Livre (Todos os Instrumentos)',
    strings: [],
  },
};

export const ActiveListenerWidget: React.FC<ActiveListenerWidgetProps> = ({ activeTab }) => {
  const [activeTabMode, setActiveTabMode] = useState<ActiveListenerTabMode>('instrument_tuner');
  const [isListening, setIsListening] = useState<boolean>(false);
  const [referenceA4, setReferenceA4] = useState<number>(440);
  const [tunerPreset, setTunerPreset] = useState<TunerPreset>('guitar_standard');
  const [selectedString, setSelectedString] = useState<TunerStringTarget | null>(null);

  // Detecção Monofônica (F0 / Afinador)
  const [detectedNote, setDetectedNote] = useState<string>('—');
  const [detectedOctave, setDetectedOctave] = useState<number | null>(null);
  const [detectedFreq, setDetectedFreq] = useState<number>(0);
  const [targetFreq, setTargetFreq] = useState<number>(440.0);
  const [centsDeviation, setCentsDeviation] = useState<number>(0);
  const [clarity, setClarity] = useState<number>(0);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [micError, setMicError] = useState<string | null>(null);

  // Detecção Polifônica (Chroma / Acordes)
  const [detectedChord, setDetectedChord] = useState<ChordCandidate | null>(null);
  const [chordCandidates, setChordCandidates] = useState<ChordCandidate[]>([]);
  const [chromaVector, setChromaVector] = useState<number[]>(new Array(12).fill(0));

  // Prática Guiada: Comparador com separação explícita de Pitch vs Timing
  const [practiceStepIndex, setPracticeStepIndex] = useState<number>(0);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(true);
  const [practiceFeedback, setPracticeFeedback] = useState<{
    pitchStatus: 'MATCH' | 'FLAT' | 'SHARP' | 'WRONG_OCTAVE' | 'WRONG_NOTE' | 'WAITING';
    /** NOT_EVALUATED: a prática guiada é passo a passo (sem grade de tempo); o tempo não é medido. */
    timingStatus: 'ON_BEAT' | 'EARLY' | 'LATE' | 'WAITING' | 'NOT_EVALUATED';
    message: string;
  }>({
    pitchStatus: 'WAITING',
    timingStatus: 'WAITING',
    message: 'Toque a nota indicada. A prática guiada avalia altura e afinação; o tempo não é avaliado neste modo.',
  });

  // Metrônomo
  const [metronomeBpm, setMetronomeBpm] = useState<number>(activeTab?.bpm || 120);
  const [metronomePlaying, setMetronomePlaying] = useState<boolean>(false);
  const [timeSignature, setTimeSignature] = useState<'4/4' | '3/4' | '2/4' | '6/8'>('4/4');
  const [currentBeat, setCurrentBeat] = useState<number>(1);
  const metronomeTimerRef = useRef<number | null>(null);
  const tapTimesRef = useRef<number[]>([]);

  // Gravação de Sessão Canônica (v1)
  const [isRecordingSession, setIsRecordingSession] = useState<boolean>(false);
  const [recordedEvents, setRecordedEvents] = useState<CanonicalMusicalEvent[]>([]);
  const sessionStartTimeRef = useRef<number>(0);
  const recordedEventsRef = useRef<CanonicalMusicalEvent[]>([]);

  // Referências de Áudio
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const consecutiveMatchCountRef = useRef<number>(0);

  // Eventos da tablatura para prática
  // Diretiva 007: alvos vêm de stringNumber/fret + afinação da tab (antes: todo alvo virava C4)
  const practiceItems = React.useMemo(() => buildGuidedPracticeTargets(activeTab, 50), [activeTab]);

  // Metrônomo: Start / Stop
  const toggleMetronome = () => {
    if (metronomePlaying) {
      if (metronomeTimerRef.current) clearInterval(metronomeTimerRef.current);
      metronomeTimerRef.current = null;
      setMetronomePlaying(false);
      setCurrentBeat(1);
    } else {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => null);

      setMetronomePlaying(true);
      const beatsPerMeasure = timeSignature === '3/4' ? 3 : timeSignature === '2/4' ? 2 : timeSignature === '6/8' ? 6 : 4;
      const intervalMs = (60 / metronomeBpm) * 1000;
      let beat = 1;

      const click = () => {
        setCurrentBeat(beat);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        // Beat 1 é agudo acentuado (1600Hz), outros beats são graves de referência (900Hz)
        osc.frequency.setValueAtTime(beat === 1 ? 1600 : 900, ctx.currentTime);
        gain.gain.setValueAtTime(beat === 1 ? 0.45 : 0.25, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.025);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);

        beat = beat >= beatsPerMeasure ? 1 : beat + 1;
      };

      click();
      metronomeTimerRef.current = window.setInterval(click, intervalMs);
    }
  };

  // Metrônomo: Tap Tempo
  const handleTapTempo = () => {
    const now = Date.now();
    tapTimesRef.current.push(now);
    if (tapTimesRef.current.length > 4) tapTimesRef.current.shift();

    if (tapTimesRef.current.length >= 2) {
      const deltas: number[] = [];
      for (let i = 1; i < tapTimesRef.current.length; i++) {
        deltas.push(tapTimesRef.current[i] - tapTimesRef.current[i - 1]);
      }
      const avgDelta = deltas.reduce((a, b) => a + b, 0) / deltas.length;
      const calculatedBpm = Math.round(60000 / avgDelta);
      if (calculatedBpm >= 40 && calculatedBpm <= 240) {
        setMetronomeBpm(calculatedBpm);
      }
    }
  };

  // Parada limpa de microfone
  const stopListening = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed' && !metronomePlaying) {
      audioCtxRef.current.close().catch(() => null);
      audioCtxRef.current = null;
    }
    setIsListening(false);
    setAudioLevel(0);
  }, [metronomePlaying]);

  // Início da captura de áudio ao vivo
  const startListening = useCallback(async () => {
    setMicError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw Object.assign(new Error('unsupported'), { name: window.isSecureContext === false ? 'SecurityError' : 'UNSUPPORTED' });
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      mediaStreamRef.current = stream;
      // Diretiva 007: perda do dispositivo (cabo/USB desconectado, permissão revogada) encerra a escuta com aviso
      stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          setMicError(describeMicrophoneError({ name: 'MICROPHONE_DISCONNECTED' }));
          stopListening();
        };
      });
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = audioCtxRef.current || new AudioCtx();
      audioCtxRef.current = ctx;

      if (ctx.state === 'suspended') await ctx.resume();

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      // Diretiva 007: 8192 amostras (~186 ms) para acordes; o afinador usa só as 2048 mais recentes
      analyser.fftSize = 8192;
      source.connect(analyser);
      analyserRef.current = analyser;

      setIsListening(true);
      const buffer = new Float32Array(analyser.fftSize);
      const pitchWindow = buffer.subarray(buffer.length - 2048); // janela curta = resposta rápida do afinador
      let frameCounter = 0;

      const processFrame = () => {
        if (!analyserRef.current || !audioCtxRef.current) return;
        analyserRef.current.getFloatTimeDomainData(buffer);
        frameCounter++;

        // RMS Level
        let sumSq = 0;
        for (let i = 0; i < pitchWindow.length; i++) sumSq += pitchWindow[i] * pitchWindow[i];
        const rms = Math.sqrt(sumSq / pitchWindow.length);
        setAudioLevel(Math.min(100, Math.round(rms * 450)));

        if (rms >= 0.008) {
          // Extração Polifônica Chroma a cada 4 frames
          if (frameCounter % 4 === 0 && activeTabMode !== 'vocal_mode') {
            const chroma = extractWindowChroma(buffer, 0, buffer.length, audioCtxRef.current.sampleRate);
            setChromaVector(Array.from(chroma));
            const candidates = identifyChordFromChroma(chroma, 3);
            setChordCandidates(candidates);
            if (candidates.length > 0 && candidates[0].score >= 0.40) {
              setDetectedChord(candidates[0]);
            }
          }

          // Rastreamento F0 Autocorrelação
          // Modo vocal tem alcance de frequência mais estreito e adaptado para voz humana (80 a 900 Hz)
          const range = activeTabMode === 'vocal_mode' ? ACTIVE_LISTENER_PITCH_RANGE.vocal : ACTIVE_LISTENER_PITCH_RANGE.instrument;
          const minPitchHz = range.minHz; // 27 Hz cobre o B0 do baixo de 5 cordas (antes: 35 Hz)
          const maxPitchHz = range.maxHz;

          const pitch = estimatePitchAutocorrelation(
            pitchWindow,
            audioCtxRef.current.sampleRate,
            0,
            pitchWindow.length,
            minPitchHz,
            maxPitchHz,
            0.35
          );

          if (pitch && pitch.frequency > minPitchHz) {
            const tuner = calculateTunerPitch(pitch.frequency, referenceA4);
            if (tuner) {
              setDetectedNote(tuner.noteName);
              setDetectedOctave(tuner.octave);
              setDetectedFreq(tuner.frequency);
              const target = selectedString ? selectedString.targetHz : referenceA4 * Math.pow(2, (tuner.midi - 69) / 12);
              setTargetFreq(Number(target.toFixed(1)));

              // Cents deviation contra corda selecionada ou nota mais próxima
              const actualCents = selectedString
                ? Math.round(1200 * Math.log2(tuner.frequency / selectedString.targetHz))
                : tuner.centsDeviation;
              setCentsDeviation(actualCents);
              setClarity(pitch.clarity);

              // Gravação de sessão canônica
              if (sessionStartTimeRef.current > 0 && pitch.clarity > 0.45) {
                const nowSec = (Date.now() - sessionStartTimeRef.current) / 1000;
                const lastEv = recordedEventsRef.current[recordedEventsRef.current.length - 1];
                if (!lastEv || Math.abs(lastEv.timestamp - nowSec) > 0.12 || lastEv.pitch !== tuner.midi) {
                  const newEv: CanonicalMusicalEvent = {
                    version: 1,
                    id: `rec-${recordedEventsRef.current.length + 1}-${Date.now()}`,
                    timestamp: Number(nowSec.toFixed(3)),
                    duration: 0.25,
                    instrument: (activeTab?.instrument as any) || 'guitar',
                    pitch: tuner.midi,
                    frequency: Number(tuner.frequency.toFixed(1)),
                    velocity: Math.min(127, Math.max(45, Math.round(rms * 750))),
                    confidence: Number(pitch.clarity.toFixed(2)),
                    provenance: 'OBSERVED',
                  };
                  recordedEventsRef.current.push(newEv);
                  setRecordedEvents([...recordedEventsRef.current]);
                }
              }

              // Comparador de Prática com SEPARAÇÃO de Pitch e Timing
              const currentTarget = practiceItems[practiceStepIndex];
              if (currentTarget && activeTabMode === 'guided_practice') {
                // Avaliação de altura com OITAVA (antes: só classe de altura — uma oitava errada contava como "perfeita")
                const evalPitch = evaluateGuidedPitch(tuner.midi, tuner.centsDeviation, currentTarget.expectedPitch);
                const pitchStatus = evalPitch.status;
                const absCents = Math.abs(tuner.centsDeviation);
                void absCents;

                // Tempo NÃO é medido na prática guiada passo a passo (antes: fixo em 'ON_BEAT' — falso positivo)
                const timingStatus = 'NOT_EVALUATED' as const;

                if (pitchStatus === 'MATCH') {
                  consecutiveMatchCountRef.current++;
                  setPracticeFeedback({
                    pitchStatus: 'MATCH',
                    timingStatus,
                    message: `✓ ${tuner.noteName}${tuner.octave} correta (${tuner.centsDeviation > 0 ? '+' : ''}${tuner.centsDeviation}¢). Tempo não avaliado neste modo.`,
                  });
                  if (autoAdvance && consecutiveMatchCountRef.current >= 4) {
                    consecutiveMatchCountRef.current = 0;
                    setPracticeStepIndex((p) => Math.min(practiceItems.length - 1, p + 1));
                  }
                } else if (pitchStatus === 'FLAT') {
                  setPracticeFeedback({
                    pitchStatus: 'FLAT',
                    timingStatus,
                    message: `Nota ${tuner.noteName} correta, mas afinação está Flat (-${Math.abs(tuner.centsDeviation)}¢). Tensione a corda.`,
                  });
                } else if (pitchStatus === 'SHARP') {
                  setPracticeFeedback({
                    pitchStatus: 'SHARP',
                    timingStatus,
                    message: `Nota ${tuner.noteName} correta, mas afinação está Sharp (+${tuner.centsDeviation}¢). Afrouxe a corda.`,
                  });
                } else if (pitchStatus === 'WRONG_OCTAVE') {
                  consecutiveMatchCountRef.current = 0;
                  setPracticeFeedback({
                    pitchStatus: 'WRONG_OCTAVE',
                    timingStatus,
                    message: `Nota certa, oitava errada: você tocou ${tuner.noteName}${tuner.octave}, o alvo é ${currentTarget.noteName} (${currentTarget.stringDisplay}).`,
                  });
                } else {
                  consecutiveMatchCountRef.current = 0;
                  setPracticeFeedback({
                    pitchStatus: 'WRONG_NOTE',
                    timingStatus,
                    message: `Você tocou ${tuner.noteName}${tuner.octave}. Alvo: ${currentTarget.noteName} (${currentTarget.stringDisplay}).`,
                  });
                }
              }
            }
          }
        }
        animationFrameRef.current = requestAnimationFrame(processFrame);
      };
      animationFrameRef.current = requestAnimationFrame(processFrame);
    } catch (err: unknown) {
      setMicError(describeMicrophoneError(err, typeof window === 'undefined' ? true : window.isSecureContext !== false));
      stopListening();
    }
  }, [referenceA4, stopListening, practiceItems, practiceStepIndex, autoAdvance, activeTab, selectedString, activeTabMode]);

  useEffect(() => {
    return () => {
      stopListening();
      if (metronomeTimerRef.current) clearInterval(metronomeTimerRef.current);
    };
  }, [stopListening]);

  const toggleListening = () => {
    if (isListening) stopListening();
    else startListening();
  };

  const toggleSessionRecording = () => {
    if (isRecordingSession) {
      sessionStartTimeRef.current = 0;
      setIsRecordingSession(false);
    } else {
      recordedEventsRef.current = [];
      setRecordedEvents([]);
      sessionStartTimeRef.current = Date.now();
      setIsRecordingSession(true);
      if (!isListening) startListening();
    }
  };

  const handleExportSessionMidi = () => {
    if (recordedEvents.length === 0) return;
    const tabNotes: TabNoteEvent[] = canonicalEventsToTabNotes(recordedEvents);
    const mockTab: Tab = {
      id: `session-${Date.now()}`,
      songId: 'live-recording',
      instrument: activeTab?.instrument || 'guitar',
      title: `Sessão Gravada Ouvinte Ativo`,
      artist: 'Live Musician',
      tuning: ['E', 'A', 'D', 'G', 'B', 'E'],
      bpm: metronomeBpm,
      difficulty: 'medium',
      sections: [],
      notes: tabNotes,
      durationSeconds: Math.ceil(recordedEvents[recordedEvents.length - 1].timestamp + 2),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'manual',
    };
    const midiBytes = exportToMidi(mockTab);
    downloadFile(midiBytes, `ontabs-session-${Date.now()}.mid`, 'audio/midi');
  };

  const handleExportSessionAscii = () => {
    if (recordedEvents.length === 0) return;
    const tabNotes: TabNoteEvent[] = canonicalEventsToTabNotes(recordedEvents);
    const mockTab: Tab = {
      id: `session-${Date.now()}`,
      songId: 'live-recording',
      instrument: activeTab?.instrument || 'guitar',
      title: `Sessão Gravada Ouvinte Ativo`,
      artist: 'Live Musician',
      tuning: ['E', 'A', 'D', 'G', 'B', 'E'],
      bpm: metronomeBpm,
      difficulty: 'medium',
      sections: [],
      notes: tabNotes,
      durationSeconds: Math.ceil(recordedEvents[recordedEvents.length - 1].timestamp + 2),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'manual',
    };
    const ascii = exportToAsciiTab(mockTab);
    downloadFile(ascii, `ontabs-session-${Date.now()}.txt`, 'text/plain');
  };

  const absCents = Math.abs(centsDeviation);
  const needleColor = absCents <= 6 ? '#10b981' : absCents <= 18 ? '#ffd166' : '#ef4444';

  return (
    <div className="card" style={{ padding: 22, marginBottom: 20, background: '#0e0f17', border: '1px solid var(--border)', borderRadius: 12 }}>
      {/* Barra de Abas do Active Listener 2.0 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { id: 'instrument_tuner', label: '🎸 Afinador de Instrumentos', icon: '🎸' },
            { id: 'metronome', label: '🥁 Metrônomo Interativo', icon: '🥁' },
            { id: 'guided_practice', label: '🎯 Prática Guiada Nota a Nota', icon: '🎯' },
            { id: 'vocal_mode', label: '🎤 Modo Trajetória Vocal', icon: '🎤' },
          ].map((tabBtn) => (
            <button
              key={tabBtn.id}
              onClick={() => setActiveTabMode(tabBtn.id as ActiveListenerTabMode)}
              style={{
                background: activeTabMode === tabBtn.id ? '#10b981' : '#18181b',
                color: activeTabMode === tabBtn.id ? '#000' : '#d4d4d8',
                fontWeight: activeTabMode === tabBtn.id ? 800 : 500,
                border: '1px solid #3f3f46',
                borderRadius: 8,
                padding: '6px 12px',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {tabBtn.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Botão Gravação Canônica */}
          <button
            onClick={toggleSessionRecording}
            style={{
              background: isRecordingSession ? '#ef4444' : '#27272a',
              color: '#fff',
              fontWeight: 600,
              fontSize: 12,
              padding: '6px 12px',
              borderRadius: 6,
              border: '1px solid #3f3f46',
              cursor: 'pointer',
            }}
          >
            {isRecordingSession ? '⏹ Parar Gravação' : '⏺ Gravar Sessão'}
          </button>

          {/* Ativar/Desativar Microfone */}
          <button
            onClick={toggleListening}
            style={{
              background: isListening ? '#ef4444' : '#10b981',
              color: '#000',
              fontWeight: 800,
              fontSize: 12,
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              cursor: 'pointer',
            }}
          >
            {isListening ? '⏹ Desativar Mic' : '▶ Ativar Microfone'}
          </button>
        </div>
      </div>

      {isListening && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          background: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid #27272a',
          borderRadius: 8,
          padding: '8px 12px',
          marginBottom: 14,
          fontSize: 12,
          flexWrap: 'wrap',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>Nível de Entrada:</span>
            <div style={{ width: 80, height: 8, background: '#18181b', borderRadius: 4, overflow: 'hidden' }}>
              <div
                style={{
                  width: `${audioLevel}%`,
                  height: '100%',
                  background: audioLevel > 80 ? '#ef4444' : audioLevel > 50 ? '#ffd166' : '#10b981',
                  transition: 'width 0.05s ease-out',
                }}
              />
            </div>
          </div>

          <div style={{ color: '#a1a1aa', fontSize: 11 }}>
            Clareza do Sinal: <strong style={{ color: clarity > 0.6 ? '#10b981' : '#ffd166' }}>{(clarity * 100).toFixed(0)}%</strong>
          </div>

          {detectedChord && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#38bdf8' }}>
              <span>Acorde Harmônico:</span>
              <strong style={{ fontSize: 12, background: 'rgba(56, 189, 248, 0.15)', padding: '2px 6px', borderRadius: 4 }}>
                {detectedChord.name} ({Math.round(detectedChord.score * 100)}%)
              </strong>
            </div>
          )}

          {chordCandidates.length > 1 && (
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
              Outras hipóteses: {chordCandidates.slice(1, 3).map((c) => c.name).join(', ')}
            </div>
          )}

          {chromaVector.some((v) => v > 0.3) && (
            <div style={{ display: 'flex', gap: 2, alignItems: 'flex-end', height: 16, marginLeft: 'auto' }} title="Vetor de Energia Cromática (12 semitons)">
              {chromaVector.map((val, idx) => (
                <div
                  key={idx}
                  style={{
                    width: 4,
                    height: `${Math.max(2, Math.min(16, val * 16))}px`,
                    background: val > 0.7 ? '#10b981' : '#3f3f46',
                    borderRadius: 1,
                  }}
                  title={`${CHROMATIC_SHARPS[idx]}: ${(val * 100).toFixed(0)}%`}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {micError && (
        <div data-testid="mic-error" role="alert" style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid #ef4444', borderRadius: 8, padding: 10, marginBottom: 14, color: '#f87171', fontSize: 12 }}>
          ⚠️ {micError}
        </div>
      )}

      {/* Diretiva 007: limites conhecidos, ditos ao músico */}
      <details data-testid="listener-limits" style={{ marginBottom: 14, fontSize: 12, color: '#a1a1aa' }}>
        <summary style={{ cursor: 'pointer' }}>O que o Ouvinte Ativo ainda não faz</summary>
        <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
          {ACTIVE_LISTENER_KNOWN_LIMITS.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </details>

      {/* ABA 1: AFINADOR PROFISSIONAL DE INSTRUMENTOS */}
      {activeTabMode === 'instrument_tuner' && (
        <div>
          {/* Seletor de Preset de Instrumento */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Instrumento / Afinação:</span>
            <select
              value={tunerPreset}
              onChange={(e) => {
                setTunerPreset(e.target.value as TunerPreset);
                setSelectedString(null);
              }}
              style={{
                background: '#18181b',
                border: '1px solid #3f3f46',
                color: '#10b981',
                borderRadius: 6,
                padding: '4px 10px',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <option value="guitar_standard">Guitarra / Violão (E A D G B E)</option>
              <option value="bass_4string">Contrabaixo 4 Cordas (E A D G)</option>
              <option value="bass_5string">Contrabaixo 5 Cordas (B E A D G)</option>
              <option value="drop_d">Drop D (D A D G B E)</option>
              <option value="chromatic">Cromático Livre</option>
            </select>

            <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 12 }}>Calibração A4:</span>
            <select
              value={referenceA4}
              onChange={(e) => setReferenceA4(parseInt(e.target.value, 10) || 440)}
              style={{
                background: '#18181b',
                border: '1px solid #3f3f46',
                color: '#f59e0b',
                borderRadius: 6,
                padding: '4px 8px',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <option value={440}>440 Hz (Padrão)</option>
              <option value={432}>432 Hz (Verdi)</option>
              <option value={442}>442 Hz (Orquestral)</option>
            </select>
          </div>

          {/* Botões de Seleção Específica de Cordas */}
          {TUNER_PRESETS[tunerPreset].strings.length > 0 && (
            <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, color: '#a1a1aa', alignSelf: 'center', marginRight: 4 }}>Alvo:</span>
              <button
                onClick={() => setSelectedString(null)}
                style={{
                  background: selectedString === null ? '#10b981' : '#18181b',
                  color: selectedString === null ? '#000' : '#d4d4d8',
                  border: '1px solid #3f3f46',
                  borderRadius: 6,
                  padding: '4px 10px',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Auto (Todas as Cordas)
              </button>
              {TUNER_PRESETS[tunerPreset].strings.map((str) => (
                <button
                  key={str.stringNumber}
                  onClick={() => setSelectedString(str)}
                  style={{
                    background: selectedString?.stringNumber === str.stringNumber ? '#38bdf8' : '#18181b',
                    color: selectedString?.stringNumber === str.stringNumber ? '#000' : '#d4d4d8',
                    border: '1px solid #3f3f46',
                    borderRadius: 6,
                    padding: '4px 10px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {str.name} ({str.targetHz.toFixed(1)} Hz)
                </button>
              ))}
            </div>
          )}

          {/* Medidor Central de Afinação com Ponteiro em Cents */}
          <div style={{
            background: '#0a0a10',
            borderRadius: 10,
            padding: '20px 24px',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            marginBottom: 16,
          }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 4 }}>
              <span style={{ fontSize: 52, fontWeight: 900, color: '#fff', letterSpacing: -1 }}>
                {detectedNote}{detectedOctave !== null ? detectedOctave : ''}
              </span>
              <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                {detectedFreq > 0 ? `${detectedFreq.toFixed(1)} Hz` : '—'}
                {detectedFreq > 0 && <span style={{ marginLeft: 8, color: '#a1a1aa' }}>(Alvo: {targetFreq} Hz)</span>}
              </span>
            </div>

            {/* Medidor Analógico -50¢ a +50¢ */}
            <div style={{ width: '100%', maxWidth: 360, marginTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                <span>-50¢ (Flat)</span>
                <span>-25¢</span>
                <span style={{ color: '#10b981', fontWeight: 700 }}>0¢ (Afinado)</span>
                <span>+25¢</span>
                <span>+50¢ (Sharp)</span>
              </div>
              <div style={{ position: 'relative', height: 14, background: 'rgba(255, 255, 255, 0.08)', borderRadius: 7, overflow: 'hidden' }}>
                <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, background: 'rgba(255, 255, 255, 0.4)', transform: 'translateX(-50%)', zIndex: 1 }} />
                <div style={{ position: 'absolute', left: '44%', width: '12%', top: 0, bottom: 0, background: 'rgba(16, 185, 129, 0.25)' }} />
                <div
                  style={{
                    position: 'absolute',
                    left: `${Math.min(98, Math.max(2, 50 + centsDeviation))}%`,
                    top: 0,
                    bottom: 0,
                    width: 8,
                    borderRadius: 4,
                    background: needleColor,
                    transform: 'translateX(-50%)',
                    boxShadow: `0 0 10px ${needleColor}`,
                    transition: 'all 0.1s ease-out',
                    zIndex: 2,
                  }}
                />
              </div>
              <div style={{ textAlign: 'center', fontSize: 12, marginTop: 8, color: needleColor, fontWeight: 700 }}>
                {detectedFreq > 0 ? (
                  <>
                    Desvio: {centsDeviation > 0 ? `+${centsDeviation}` : centsDeviation} cents
                    {absCents <= 6 ? ' (Perfeito)' : centsDeviation < 0 ? ' (Abaixo do Tom · Flat)' : ' (Acima do Tom · Sharp)'}
                  </>
                ) : (
                  'Toque uma corda solta para afinar...'
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: METRÔNOMO INTERATIVO COM TAP TEMPO */}
      {activeTabMode === 'metronome' && (
        <div style={{
          background: '#0a0a10',
          borderRadius: 10,
          padding: '20px',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 16,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            {/* Visualizador de Pulso / Batidas */}
            <div style={{ display: 'flex', gap: 10 }}>
              {[1, 2, 3, 4].slice(0, timeSignature === '3/4' ? 3 : timeSignature === '2/4' ? 2 : 4).map((b) => (
                <div
                  key={b}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: metronomePlaying && currentBeat === b ? (b === 1 ? '#ef4444' : '#10b981') : '#27272a',
                    boxShadow: metronomePlaying && currentBeat === b ? `0 0 14px ${b === 1 ? '#ef4444' : '#10b981'}` : 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    color: metronomePlaying && currentBeat === b ? '#000' : '#a1a1aa',
                    transition: 'all 0.05s ease',
                  }}
                >
                  {b}
                </div>
              ))}
            </div>

            <div style={{ fontSize: 36, fontWeight: 900, color: '#f59e0b' }}>
              {metronomeBpm} <span style={{ fontSize: 16, color: 'var(--text-muted)' }}>BPM</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              onClick={toggleMetronome}
              style={{
                background: metronomePlaying ? '#ef4444' : '#10b981',
                color: '#000',
                fontWeight: 800,
                fontSize: 14,
                padding: '8px 20px',
                borderRadius: 8,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              {metronomePlaying ? '⏹ Parar' : '▶ Iniciar Metrônomo'}
            </button>

            <button
              onClick={handleTapTempo}
              style={{
                background: '#27272a',
                color: '#f59e0b',
                fontWeight: 700,
                fontSize: 13,
                padding: '8px 16px',
                borderRadius: 8,
                border: '1px solid #3f3f46',
                cursor: 'pointer',
              }}
            >
              👆 Tap Tempo
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
              Compasso:
              <select
                value={timeSignature}
                onChange={(e) => setTimeSignature(e.target.value as any)}
                style={{
                  background: '#18181b',
                  border: '1px solid #3f3f46',
                  color: '#fff',
                  borderRadius: 6,
                  padding: '4px 8px',
                  fontSize: 12,
                }}
              >
                <option value="4/4">4/4</option>
                <option value="3/4">3/4 (Valsa)</option>
                <option value="2/4">2/4 (Samba / Choro)</option>
                <option value="6/8">6/8</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* ABA 3: PRÁTICA GUIADA — avalia a altura (pitch); o timing NÃO é medido (timingStatus = NOT_EVALUATED) */}
      {activeTabMode === 'guided_practice' && practiceItems.length > 0 && (
        <div style={{
          background: 'rgba(255, 255, 255, 0.02)',
          border: '1px solid #27272a',
          borderRadius: 10,
          padding: 16,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontWeight: 700, fontSize: 13, color: '#f4f4f5' }}>
              🎯 Prática Guiada Nota a Nota (Passo {practiceStepIndex + 1} de {practiceItems.length})
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="btn"
                onClick={() => setPracticeStepIndex((p) => Math.max(0, p - 1))}
                disabled={practiceStepIndex === 0}
                style={{ padding: '4px 10px', fontSize: 11 }}
              >
                ◀ Anterior
              </button>
              <button
                className="btn"
                onClick={() => setPracticeStepIndex((p) => Math.min(practiceItems.length - 1, p + 1))}
                disabled={practiceStepIndex >= practiceItems.length - 1}
                style={{ padding: '4px 10px', fontSize: 11 }}
              >
                Próxima ▶
              </button>
            </div>
          </div>

          {practiceItems[practiceStepIndex] && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, background: '#12131e', padding: 12, borderRadius: 8, border: '1px solid #3f3f46', marginBottom: 12 }}>
              <div style={{ textAlign: 'center', minWidth: 80 }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>NOTA ALVO</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: '#38bdf8' }}>
                  {practiceItems[practiceStepIndex].noteName}
                </div>
              </div>
              <div style={{ borderLeft: '1px solid #27272a', paddingLeft: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#e4e4e7' }}>
                  Posição: {practiceItems[practiceStepIndex].stringDisplay}
                </div>
                {practiceItems[practiceStepIndex].chordName && (
                  <div style={{ fontSize: 11, color: '#10b981', marginTop: 2 }}>
                    Acorde: {practiceItems[practiceStepIndex].chordName}
                  </div>
                )}
              </div>
            </div>
          )}

          <div style={{
            padding: 10,
            borderRadius: 6,
            background: practiceFeedback.pitchStatus === 'MATCH' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255, 209, 102, 0.1)',
            border: `1px solid ${practiceFeedback.pitchStatus === 'MATCH' ? '#10b981' : '#ffd166'}`,
            fontSize: 12,
            color: '#d4d4d8',
          }}>
            {practiceFeedback.message}
          </div>

          <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 11, color: '#a1a1aa', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoAdvance}
                onChange={(e) => setAutoAdvance(e.target.checked)}
              />
              Avançar automaticamente para próxima nota após 4 acertos consecutivos
            </label>
          </div>
        </div>
      )}

      {/* ABA 4: MODO TRAJETÓRIA VOCAL (SECUNDÁRIO) */}
      {activeTabMode === 'vocal_mode' && (
        <div style={{
          background: '#0a0a10',
          borderRadius: 10,
          padding: '16px 20px',
          border: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 18 }}>🎤</span>
            <div style={{ fontWeight: 700, fontSize: 14, color: '#c084fc' }}>
              Trajetória de Pitch Vocal (Frequência Fundamental da Voz)
            </div>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 12px 0' }}>
            Rastreamento de formantes e sustentação vocal em tempo real. Esta ferramenta auxilia na identificação de notas cantadas para conferência melódica, sem tratar voz como substituto de instrumento de corda.
          </p>

          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
            <span style={{ fontSize: 44, fontWeight: 900, color: '#c084fc' }}>
              {detectedNote}{detectedOctave !== null ? detectedOctave : ''}
            </span>
            <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>
              {detectedFreq > 0 ? `${detectedFreq.toFixed(1)} Hz` : 'Cante próximo ao microfone...'}
            </span>
          </div>
        </div>
      )}

      {/* Sessão Gravada para Download */}
      {recordedEvents.length > 0 && (
        <div style={{
          background: 'rgba(16, 185, 129, 0.05)',
          border: '1px solid rgba(16, 185, 129, 0.2)',
          borderRadius: 8,
          padding: '10px 14px',
          marginTop: 14,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
        }}>
          <span style={{ fontSize: 12, color: '#10b981', fontWeight: 600 }}>
            ✓ {recordedEvents.length} notas capturadas no modelo canônico v1
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={handleExportSessionAscii}
              style={{
                background: '#27272a',
                color: '#fff',
                fontWeight: 600,
                fontSize: 11,
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid #3f3f46',
                cursor: 'pointer',
              }}
            >
              Exportar ASCII (.txt)
            </button>
            <button
              onClick={handleExportSessionMidi}
              style={{
                background: '#10b981',
                color: '#000',
                fontWeight: 800,
                fontSize: 11,
                padding: '4px 10px',
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Exportar MIDI (.mid)
            </button>
          </div>
        </div>
      )}

      {/* Privacidade */}
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
        <span>🔒</span>
        <span>{ACTIVE_LISTENER_PRIVACY_DISCLOSURE.description}</span>
      </div>
    </div>
  );
};
