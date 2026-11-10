// src/engine/sessionClock.ts
// OnTabs Mandato CTO 3.1 — Relógio de Sessão Musical Unificado (Fonte Única de Tempo)
//
// Elimina completamente a fragmentação de relógios e o jitter de setInterval(100ms).
// Todos os componentes (Highway, TabViewer, Cursor, Letras, HUD e Afinador)
// derivam seu tempo rigorosamente do AudioContext.currentTime oficial.

export type ClockListener = (currentTimeSeconds: number) => void;

export interface SessionClockOptions {
  audioContext: AudioContext;
  durationSeconds: number;
  initialPlaybackRate?: number;
}

export class SessionClock {
  private static activeInstance: SessionClock | null = null;

  private ctx: AudioContext;
  private durationSeconds: number;
  private rate: number;
  private isPlaying = false;

  private ctxStartTime = 0;
  private startOffset = 0;
  private loopStart: number | null = null;
  private loopEnd: number | null = null;

  private listeners: Set<ClockListener> = new Set();
  private rafId: number | null = null;

  constructor(options: SessionClockOptions) {
    this.ctx = options.audioContext;
    this.durationSeconds = Math.max(1, options.durationSeconds);
    this.rate = options.initialPlaybackRate || 1.0;
  }

  static setActiveClock(clock: SessionClock | null): void {
    if (SessionClock.activeInstance && SessionClock.activeInstance !== clock) {
      SessionClock.activeInstance.destroy();
    }
    SessionClock.activeInstance = clock;
  }

  static getActiveClock(): SessionClock | null {
    return SessionClock.activeInstance;
  }

  getAudioContext(): AudioContext {
    return this.ctx;
  }

  getDuration(): number {
    return this.durationSeconds;
  }

  setDuration(sec: number): void {
    this.durationSeconds = Math.max(1, sec);
  }

  getRunningState(): boolean {
    return this.isPlaying;
  }

  getPlaybackRate(): number {
    return this.rate;
  }

  setPlaybackRate(newRate: number): void {
    const clamped = Math.max(0.25, Math.min(2.0, newRate));
    if (this.isPlaying) {
      // Re-ancora o tempo no momento da troca de velocidade para evitar saltos
      this.startOffset = this.getCurrentTime();
      this.ctxStartTime = this.ctx.currentTime;
    }
    this.rate = clamped;
  }

  setLoop(start: number, end: number): void {
    if (end > start && start >= 0) {
      this.loopStart = start;
      this.loopEnd = Math.min(end, this.durationSeconds);
    } else {
      this.loopStart = null;
      this.loopEnd = null;
    }
  }

  clearLoop(): void {
    this.loopStart = null;
    this.loopEnd = null;
  }

  start(offset = 0): void {
    this.startOffset = Math.max(0, Math.min(offset, this.durationSeconds));
    this.ctxStartTime = this.ctx.currentTime;
    this.isPlaying = true;
    this.startTicker();
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.startOffset = this.getCurrentTime();
    this.isPlaying = false;
    this.stopTicker();
  }

  resume(): void {
    if (this.isPlaying) return;
    this.start(this.startOffset);
  }

  stop(): void {
    this.isPlaying = false;
    this.startOffset = 0;
    this.stopTicker();
    this.notify(0);
  }

  seek(toSeconds: number): void {
    const clamped = Math.max(0, Math.min(toSeconds, this.durationSeconds));
    this.startOffset = clamped;
    this.ctxStartTime = this.ctx.currentTime;
    this.notify(clamped);
  }

  /**
   * Retorna o tempo canônico exato em segundos com precisão de submilissegundos.
   */
  getCurrentTime(): number {
    if (!this.isPlaying) {
      return this.startOffset;
    }

    const elapsedCtx = (this.ctx.currentTime - this.ctxStartTime) * this.rate;
    let pos = this.startOffset + elapsedCtx;

    // Respeita loop de treino A/B se ativo
    if (this.loopStart !== null && this.loopEnd !== null && this.loopEnd > this.loopStart) {
      const loopLen = this.loopEnd - this.loopStart;
      if (pos >= this.loopEnd) {
        pos = this.loopStart + ((pos - this.loopStart) % loopLen);
      }
    }

    if (pos >= this.durationSeconds) {
      return this.durationSeconds;
    }

    return Math.max(0, pos);
  }

  subscribe(listener: ClockListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(time: number): void {
    for (const fn of this.listeners) {
      try {
        fn(time);
      } catch {
        // Ignora erro em listener individual
      }
    }
  }

  private startTicker(): void {
    if (typeof window === 'undefined') return;
    const tick = () => {
      if (!this.isPlaying) return;
      const t = this.getCurrentTime();
      this.notify(t);

      if (t >= this.durationSeconds && (!this.loopStart || !this.loopEnd)) {
        this.stop();
        return;
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopTicker(): void {
    if (this.rafId !== null && typeof window !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  destroy(): void {
    this.stop();
    this.listeners.clear();
  }
}
