// src/engine/metronomeEngine.ts
// OnTabs Autonomous & Auditory Metronome Engine
//
// Fornece geração auditiva de clique para estudo musical rigoroso:
// - Beat 1: Clique agudo acentuado (1600 Hz, 22ms)
// - Beats 2, 3, 4: Cliques graves de referência (900 Hz, 15ms)
// - Controle de volume independente (0.0 a 1.5), direto ao destination do AudioContext.
// - Funciona tanto de modo autônomo (temporizador próprio via Web Audio scheduling)
//   quanto sincronizado com a reprodução da tablatura ou áudio master.
// - Suporta compassos 4/4, 3/4, 2/4 e 6/8 e Tap Tempo integrado.

export type MetronomeTimeSignature = '4/4' | '3/4' | '2/4' | '6/8';
export type MetronomeSubdivision = 'quarter' | 'eighth' | 'sixteenth' | 'triplet';

export interface MetronomeConfig {
  bpm: number;
  timeSignature: MetronomeTimeSignature;
  subdivision?: MetronomeSubdivision;
  volume: number; // 0.0 a 1.5
}

export type BeatCallback = (beat: number, isDownbeat: boolean, audioTime: number) => void;

export class MetronomeEngine {
  private static instance: MetronomeEngine | null = null;

  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bpm: number = 120;
  private timeSignature: MetronomeTimeSignature = '4/4';
  private subdivision: MetronomeSubdivision = 'quarter';
  private volume: number = 0.8;
  private isRunning: boolean = false;
  private currentBeat: number = 1;
  private nextNoteTime: number = 0;
  private timerId: number | null = null;
  private listeners: Set<BeatCallback> = new Set();
  private tapTimestamps: number[] = [];

  private constructor() {}

  static getInstance(): MetronomeEngine {
    if (!MetronomeEngine.instance) {
      MetronomeEngine.instance = new MetronomeEngine();
    }
    return MetronomeEngine.instance;
  }

  /**
   * Conecta o motor a um AudioContext existente ou inicializa um novo sob demanda.
   */
  setAudioContext(ctx: AudioContext): void {
    this.audioCtx = ctx;
    this.setupGain();
  }

  private getAudioContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      const AudioCtxClass =
        typeof window !== 'undefined'
          ? window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
          : null;

      if (AudioCtxClass) {
        this.audioCtx = new AudioCtxClass();
      } else {
        // Fallback seguro para testes unitários em Node.js com relógio monotônico real
        const startPerfMs = performance.now();
        this.audioCtx = {
          get currentTime() {
            return (performance.now() - startPerfMs) / 1000;
          },
          state: 'running',
          destination: {} as any,
          createGain: () =>
            ({
              gain: {
                value: 1,
                setValueAtTime: () => {},
                linearRampToValueAtTime: () => {},
                exponentialRampToValueAtTime: () => {},
              },
              connect: () => {},
              disconnect: () => {},
            } as unknown as GainNode),
          createOscillator: () =>
            ({
              type: 'sine',
              frequency: { value: 440, setValueAtTime: () => {} },
              connect: () => {},
              start: () => {},
              stop: () => {},
            } as unknown as OscillatorNode),
          resume: async () => {},
          close: async () => {},
        } as unknown as AudioContext;
      }
      this.setupGain();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private setupGain(): void {
    if (!this.audioCtx) return;
    if (!this.masterGain) {
      this.masterGain = this.audioCtx.createGain();
      this.masterGain.connect(this.audioCtx.destination);
    }
    this.masterGain.gain.setValueAtTime(this.volume, this.audioCtx.currentTime);
  }

  /**
   * Define o andamento em BPM (Batimentos Por Minuto), limitado entre 30 e 320.
   */
  setBpm(bpm: number): void {
    this.bpm = Math.max(30, Math.min(320, Math.round(bpm)));
  }

  getBpm(): number {
    return this.bpm;
  }

  /**
   * Define a fórmula de compasso.
   */
  setTimeSignature(sig: MetronomeTimeSignature): void {
    this.timeSignature = sig;
    if (this.currentBeat > this.getBeatsPerMeasure()) {
      this.currentBeat = 1;
    }
  }

  getTimeSignature(): MetronomeTimeSignature {
    return this.timeSignature;
  }

  setSubdivision(sub: MetronomeSubdivision): void {
    this.subdivision = sub;
  }

  getSubdivision(): MetronomeSubdivision {
    return this.subdivision;
  }

  getSubdivisionFactor(): number {
    switch (this.subdivision) {
      case 'eighth':
        return 2;
      case 'triplet':
        return 3;
      case 'sixteenth':
        return 4;
      case 'quarter':
      default:
        return 1;
    }
  }

  getBeatsPerMeasure(): number {
    switch (this.timeSignature) {
      case '3/4':
        return 3;
      case '2/4':
        return 2;
      case '6/8':
        return 6;
      case '4/4':
      default:
        return 4;
    }
  }

  /**
   * Ajusta o volume independente do metrônomo (0.0 = mudo, 1.0 = padrão, até 1.5).
   */
  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1.5, vol));
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setValueAtTime(this.volume, this.audioCtx.currentTime);
    }
  }

  getVolume(): number {
    return this.volume;
  }

  /**
   * Inscreve um callback para ser notificado a cada pulso (ex: indicador visual).
   */
  subscribe(callback: BeatCallback): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  /**
   * Dispara um clique isolado na posição temporal indicada.
   * Utilizado para acionamento programado (scheduling) ou acionamento externo pelo player.
   */
  playClick(beatNumber: number, when?: number): void {
    const ctx = this.getAudioContext();
    const time = when !== undefined ? Math.max(ctx.currentTime, when) : ctx.currentTime;
    const isDownbeat = beatNumber === 1;

    // Frequência: 1600 Hz no tempo 1 (acento), 900 Hz nos demais
    const freq = isDownbeat ? 1600 : 900;
    const durationSec = isDownbeat ? 0.022 : 0.015;
    const peakGain = (isDownbeat ? 0.55 : 0.35) * this.volume;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);

      // Envelope percussivo ultra-rápido: ataque de 1ms e decaimento exponencial
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(peakGain, time + 0.001);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + durationSec);

      osc.connect(gain);
      if (this.masterGain) {
        gain.connect(this.masterGain);
      } else {
        gain.connect(ctx.destination);
      }

      osc.start(time);
      osc.stop(time + durationSec + 0.01);

      // Notifica ouvintes visuais
      const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
      if (delayMs < 10) {
        this.notifyListeners(beatNumber, isDownbeat, time);
      } else {
        setTimeout(() => {
          this.notifyListeners(beatNumber, isDownbeat, time);
        }, delayMs);
      }
    } catch {
      // AudioContext fechado ou suspenso
    }
  }

  private notifyListeners(beat: number, isDownbeat: boolean, time: number): void {
    this.listeners.forEach((cb) => {
      try {
        cb(beat, isDownbeat, time);
      } catch {
        // Listener error ignored
      }
    });
  }

  /**
   * Inicia o metrônomo no modo autônomo.
   */
  start(): void {
    if (this.isRunning) return;

    const ctx = this.getAudioContext();
    this.isRunning = true;
    this.currentBeat = 1;
    this.nextNoteTime = ctx.currentTime + 0.05;

    this.scheduleTicks();
  }

  /**
   * Interrompe o metrônomo autônomo.
   */
  stop(): void {
    this.isRunning = false;
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.currentBeat = 1;
  }

  getIsRunning(): boolean {
    return this.isRunning;
  }

  /**
   * Sincroniza o pulso do metrônomo com um cursor temporal de reprodução musical.
   * Dispara o clique correspondente se cruzou a fronteira de um novo beat.
   */
  syncTick(currentTimeSeconds: number, lastBeatRef: { current: number }): number {
    const secondsPerBeat = 60 / this.bpm;
    const currentBeatIndex = Math.floor(currentTimeSeconds / secondsPerBeat);

    if (currentBeatIndex !== lastBeatRef.current && currentBeatIndex >= 0) {
      lastBeatRef.current = currentBeatIndex;
      const beatsPerMeasure = this.getBeatsPerMeasure();
      const beatInBar = (currentBeatIndex % beatsPerMeasure) + 1;
      this.currentBeat = beatInBar;
      this.playClick(beatInBar);
      return beatInBar;
    }
    return this.currentBeat;
  }

  /**
   * Algoritmo de scheduling preciso por lookahead do Web Audio.
   */
  private scheduleTicks = (): void => {
    if (!this.isRunning) return;

    const ctx = this.getAudioContext();
    const lookaheadSec = 0.1; // janela de 100ms
    const scheduleIntervalMs = 25; // verifica a cada 25ms
    const secondsPerBeat = 60 / this.bpm;
    const beatsPerMeasure = this.getBeatsPerMeasure();

    while (this.nextNoteTime < ctx.currentTime + lookaheadSec) {
      this.playClick(this.currentBeat, this.nextNoteTime);

      this.nextNoteTime += secondsPerBeat;
      this.currentBeat = this.currentBeat >= beatsPerMeasure ? 1 : this.currentBeat + 1;
    }

    this.timerId = globalThis.setTimeout(this.scheduleTicks, scheduleIntervalMs) as unknown as number;
  };

  /**
   * Função utilitária de Tap Tempo: calcula o BPM a partir dos intervalos entre toques.
   */
  tap(): number | null {
    const now = Date.now();
    this.tapTimestamps.push(now);

    // Mantém apenas os últimos 5 toques
    if (this.tapTimestamps.length > 5) {
      this.tapTimestamps.shift();
    }

    if (this.tapTimestamps.length < 2) return null;

    const deltas: number[] = [];
    for (let i = 1; i < this.tapTimestamps.length; i++) {
      const delta = this.tapTimestamps[i] - this.tapTimestamps[i - 1];
      if (delta > 2000) {
        // Mais de 2 segundos de pausa: reseta o histórico de tap
        this.tapTimestamps = [now];
        return null;
      }
      deltas.push(delta);
    }

    if (deltas.length === 0) return null;

    const avgDeltaMs = deltas.reduce((a, b) => a + b, 0) / deltas.length;
    const calculatedBpm = Math.round(60000 / avgDeltaMs);

    if (calculatedBpm >= 30 && calculatedBpm <= 320) {
      this.setBpm(calculatedBpm);
      return calculatedBpm;
    }

    return null;
  }

  resetTap(): void {
    this.tapTimestamps = [];
  }
}
