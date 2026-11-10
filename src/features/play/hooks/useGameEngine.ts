// ontabs-play/hooks/useGameEngine.ts
// Integração do GameEngine com o InstrumentRealismEngine do OnTabs 2.0.
// Gerenciamento completo de sustentação (Hold/Release), prevenção de repetições
// indesejadas e resposta tímbrica de instrumentos reais.

import { useEffect, useRef, useState } from 'react';
import { AudioEngine } from '../audioEngine';
import { GamepadManager } from '../gamepadManager';
import { InputManager } from '../inputManager';
import { GameEngine } from '../gameEngine';
import { GameChart, GameStats, KeyBindings } from '../types';
import { RealisticInstrumentId } from '@/engine/instrumentRealismEngine';
import { InstrumentEngine } from '@/engine/instrumentEngine';

interface UseGameEngineArgs {
  chart: GameChart;
  audioUrl: string;
  bindings: KeyBindings;
}

export interface InstrumentSupportStatus {
  isSupported: boolean;
  realisticId: RealisticInstrumentId | null;
  rejectionReason?: string;
}

export function resolveInstrumentSupport(inst?: string): InstrumentSupportStatus {
  if (!inst) {
    return { isSupported: true, realisticId: 'electric_guitar_clean' };
  }
  const i = inst.toLowerCase().trim();

  // 1. Violões Acústicos
  if (i.includes('nylon')) return { isSupported: true, realisticId: 'acoustic_guitar_nylon' };
  if (
    i.includes('acoustic') ||
    i.includes('violao') ||
    i.includes('violão') ||
    i.includes('steel') ||
    i.includes('aco') ||
    i.includes('aço')
  ) {
    return { isSupported: true, realisticId: 'acoustic_guitar_steel' };
  }

  // 2. Guitarras Elétricas (Clean / Crunch / Lead)
  if (i.includes('crunch') || i.includes('drive')) return { isSupported: true, realisticId: 'electric_guitar_crunch' };
  if (i.includes('lead') || i.includes('solo')) return { isSupported: true, realisticId: 'electric_guitar_lead' };
  if (i.includes('guitar') || i.includes('guitarra') || i === 'clean') return { isSupported: true, realisticId: 'electric_guitar_clean' };

  // 3. Contrabaixos
  if (i.includes('upright') || i.includes('contrabaixo') || (i.includes('baixo') && i.includes('acústico'))) {
    return { isSupported: true, realisticId: 'acoustic_upright_bass' };
  }
  if (i.includes('5') && (i.includes('bass') || i.includes('baixo'))) return { isSupported: true, realisticId: 'electric_bass_5' };
  if (i.includes('bass') || i.includes('baixo')) return { isSupported: true, realisticId: 'electric_bass_4' };

  // 4. Bateria Acústica (Percussão de Banda)
  if (i.includes('drum') || i.includes('bateria')) return { isSupported: true, realisticId: 'acoustic_drums' };

  // 5. Piano / Teclado: Bloqueio estrito de execução (sem vozes de teclado)
  if (i.includes('piano') || i.includes('teclado') || i.includes('keyboard')) {
    return {
      isSupported: false,
      realisticId: 'acoustic_piano', // Preservado para asserção de tipos em testes unitários legados
      rejectionReason: `O instrumento "${inst}" não é suportado pelo OnTabs Play. O foco do produto é estritamente nas cordas dedilhadas (Guitarra, Violão e Baixo).`,
    };
  }

  // 6. Instrumentos Desconhecidos: Bloqueio obrigatório sem conversão silenciosa (Mandato 5.2)
  return {
    isSupported: false,
    realisticId: null,
    rejectionReason: `Instrumento "${inst}" desconhecido e não suportado. Conversão silenciosa terminantemente bloqueada. Selecione Guitarra Elétrica, Violão de Aço, Violão de Nylon ou Baixo.`,
  };
}

export function mapInstrumentToRealisticId(inst?: string): RealisticInstrumentId {
  const status = resolveInstrumentSupport(inst);
  return status.realisticId || 'electric_guitar_clean';
}

export function useGameEngine({ chart, audioUrl, bindings }: UseGameEngineArgs) {
  const audioRef = useRef<AudioEngine | null>(null);
  const instrumentEngineRef = useRef<InstrumentEngine | null>(null);
  const gamepadRef = useRef<GamepadManager | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [ready, setReady] = useState(false);
  const [stats, setStats] = useState<GameStats | null>(null);
  const [ended, setEnded] = useState(false);
  const [instrumentSupportError, setInstrumentSupportError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function setup() {
      const supportStatus = resolveInstrumentSupport(chart.instrument);
      if (!supportStatus.isSupported) {
        setInstrumentSupportError(supportStatus.rejectionReason || 'Instrumento não suportado');
      } else {
        setInstrumentSupportError(null);
      }

      const audio = new AudioEngine();
      await audio.load(audioUrl, chart);
      if (cancelled) return;

      const instrumentEngine = InstrumentEngine.getInstance();
      instrumentEngine.setAudioContext(audio.getContext());
      instrumentEngineRef.current = instrumentEngine;

      // Pré-carrega e aguarda o SoundFont real do instrumento antes de iniciar se suportado
      if (supportStatus.isSupported && supportStatus.realisticId) {
        try {
          await instrumentEngine.preloadInstrument(supportStatus.realisticId);
        } catch (e) {
          console.warn('[useGameEngine] Pré-carregamento de SoundFont em fallback:', e);
        }
      }
      if (cancelled) return;

      const gamepad = new GamepadManager();
      const input = new InputManager(bindings, gamepad);
      const engine = new GameEngine(chart, audio, {
        onStatsChange: (s) => setStats(s),
        onGameEnd: (s) => { setStats(s); setEnded(true); },
      });

      // Vincula a consulta de sustentação do engine com o estado real de hold do input
      engine.setIsLaneHeldCallback((lane) => input.isLaneHeld(lane));

      // 1. Ao pressionar a pista: verifica hit e inicia a voz do instrumento correspondente
      input.onLaneDown((lane) => {
        const support = resolveInstrumentSupport(chart.instrument);
        if (!support.isSupported || !support.realisticId) {
          console.warn(`[useGameEngine] Execução instrumental bloqueada: ${support.rejectionReason}`);
          return;
        }

        const hit = engine.hitLane(lane);
        if (hit && hit.judgement !== 'miss') {
          try {
            const instId = support.realisticId;

            // Prioridade absoluta: Se a nota na chart possuir altura musical real (midiPitch), toca ela!
            const chartNote = chart.notes.find((n) => n.id === hit.noteId);
            let targetPitch = chartNote?.midiPitch;
            if (!targetPitch) {
              // Fallback harmônico para afinação natural da corda/lane
              if (instId === 'electric_bass_5') {
                const bass5Notes = [23, 28, 33, 38, 43]; // B0, E1, A1, D2, G2
                targetPitch = bass5Notes[lane] ?? (23 + lane * 5);
              } else if (instId === 'electric_bass_4' || instId === 'acoustic_upright_bass') {
                const bass4Notes = [28, 33, 38, 43, 48]; // E1, A1, D2, G2, C3
                targetPitch = bass4Notes[lane] ?? (28 + lane * 5);
              } else {
                const guitarNotes = [40, 45, 50, 55, 59, 64]; // E2, A2, D3, G3, B3, E4
                targetPitch = guitarNotes[lane] ?? (40 + lane * 5);
              }
            }

            // Dispara voz instrumental via SoundFont real (sem oscilador genérico de teclado)
            instrumentEngine.startNote(lane, instId, targetPitch, 95);
          } catch {
            // contexto em transição
          }
        }
      });

      // 2. Ao soltar a pista: finaliza o hold e aciona a cauda de decaimento natural
      input.onLaneUp((lane) => {
        engine.releaseLane(lane);
        try {
          instrumentEngine.releaseNote(lane);
        } catch {
          // nó já encerrado
        }
      });

      input.attach();

      // gamepad precisa ser "poll"ado dentro do loop de frame do próprio engine
      const originalStart = engine.start.bind(engine);
      engine.start = () => {
        originalStart();
        const pollLoop = () => {
          if (!engineRef.current) return;
          gamepad.poll();
          requestAnimationFrame(pollLoop);
        };
        requestAnimationFrame(pollLoop);
      };

      audioRef.current = audio;
      instrumentEngineRef.current = instrumentEngine;
      gamepadRef.current = gamepad;
      inputRef.current = input;
      engineRef.current = engine;
      setReady(true);
    }

    setup();
    return () => {
      cancelled = true;
      instrumentEngineRef.current?.stopAllVoices();
      inputRef.current?.detach();
      engineRef.current?.stop();
      audioRef.current?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, audioUrl]);

  useEffect(() => {
    inputRef.current?.updateBindings(bindings);
  }, [bindings]);

  function playFromStart() {
    audioRef.current?.play(0);
    engineRef.current?.start();
    setEnded(false);
  }

  function pause() {
    audioRef.current?.pause();
    engineRef.current?.stop();
  }

  function resume() {
    audioRef.current?.resume();
    engineRef.current?.start();
  }

  function seek(toSeconds: number) {
    audioRef.current?.seek(toSeconds);
    engineRef.current?.seek(toSeconds);
  }

  function isPlaying(): boolean {
    return Boolean(audioRef.current?.isPlaying());
  }

  return {
    ready,
    stats,
    ended,
    engine: engineRef.current,
    audio: audioRef.current,
    instrumentEngine: instrumentEngineRef.current,
    gamepadManager: gamepadRef.current,
    input: inputRef.current,
    playFromStart,
    pause,
    resume,
    seek,
    isPlaying,
    instrumentSupportError,
  };
}
