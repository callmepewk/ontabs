// ontabs-play/audioEngine.ts
// Wrapper de Web Audio API do OnTabs 2.1 (Camada B — Acompanhamento Instrumental e Fidelidade Sonora).
//
// Recursos:
// - Fonte canônica de tempo via ctx.currentTime para o GameEngine e Highway.
// - Renderização multi-track legítima via InstrumentArrangementEngine (sem loops matemáticos senoidais).
// - Modos de prática autênticos (Full, Minus Guitar, Minus Bass, Backing Only) com comutação
//   de faixas isoladas em tempo real (sem filtros falsos de equalização de -18dB).
// - Equalizador Paramétrico de 3 Bandas (Grave 100Hz, Médio 2.2kHz, Agudo 5kHz).
// - Presets de Equalização Automática para Violão Nylon, Violão Aço, Guitarra Clean/Crunch, Baixo e Contrabaixo.
// - Compressor e Limiter de Proteção contra Clipping (DynamicsCompressorNode).

import { GameChart } from './types';
import { InstrumentArrangementEngine, RenderedArrangementBuffers, ArrangementTrackConfig } from '@/engine/instrumentArrangementEngine';
import { mapInstrumentToRealisticId } from './hooks/useGameEngine';
import { authService } from '@/services/authService';

/**
 * Diretiva 007: classifica a URL do áudio de fundo do Play. Uploads do usuário vêm em
 * /api/media/audio/song_<id> e eram confundidos com as antigas ondas sintéticas (/audio/song_*).
 */
export function classifyBackgroundAudioUrl(url: string | null | undefined): 'USER_UPLOAD' | 'REMOTE_FILE' | 'SYNTHETIC_OR_LEGACY' {
  if (!url || url === 'synthetic' || url.startsWith('demo://')) return 'SYNTHETIC_OR_LEGACY';
  if (url.startsWith('/api/media/audio/')) return 'USER_UPLOAD';
  if (url.includes('/audio/song_')) return 'SYNTHETIC_OR_LEGACY';
  return 'REMOTE_FILE';
}

/** Cabeçalhos de identidade do dono para mídia privada (mesma regra do restante da API). */
function ownerAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'X-Visitor-Id': authService.getVisitorId() };
  // RT-06: o cookie HttpOnly da sessão acompanha a requisição à própria origem
  return headers;
}

export interface LoopRegion {
  start: number; // segundos
  end: number;   // segundos
}

export type AudioPracticeMode = 'full' | 'minus_guitar' | 'minus_bass' | 'backing_only';

export interface EqualizerSettings {
  lowGain: number;   // dB (-12 a +12)
  midGain: number;   // dB (-12 a +12)
  highGain: number;  // dB (-12 a +12)
  masterGain: number;// 0.0 a 1.5
}

export class AudioEngine {
  private ctx: AudioContext;
  private buffer: AudioBuffer | null = null;
  private arrangementBuffers: RenderedArrangementBuffers | null = null;
  private source: AudioBufferSourceNode | null = null;
  private stemSources: AudioBufferSourceNode[] = [];
  private stemGainNodes: Map<string, GainNode> = new Map();
  private stemGains: Record<string, number> = {
    drums: 1,
    bass: 1,
    other: 1,
    guitar: 1,
    vocals: 1,
    mix: 1,
  };

  // Cadeia de Áudio de Masterização e Equalização (Zero-Clipping)
  private lowShelfNode: BiquadFilterNode;
  private midPeakNode: BiquadFilterNode;
  private highShelfNode: BiquadFilterNode;
  private compressorNode: DynamicsCompressorNode;
  private masterGainNode: GainNode;

  private ctxStartTime = 0;   // ctx.currentTime no momento em que a source começou
  private startOffset = 0;    // posição (s) dentro do buffer em que a source começou
  private rate = 1;
  private playing = false;
  private loop: LoopRegion | null = null;
  private practiceMode: AudioPracticeMode = 'full';
  private currentChart: GameChart | null = null;
  public isStudyMode = false;
  /**
   * Diretiva 007 §7: origem REAL do som de fundo, para a interface não chamar síntese de "gravação".
   * RECORDING = arquivo de áudio decodificado; SYNTHESIZED_ACCOMPANIMENT = acompanhamento gerado pelo
   * OnTabs a partir da tab (não é o arranjo nem a gravação da música); SILENT_STUDY = sem fundo.
   */
  public audioSourceKind: 'RECORDING' | 'SYNTHESIZED_ACCOMPANIMENT' | 'SILENT_STUDY' = 'SILENT_STUDY';
  public accompanimentProvenance: RenderedArrangementBuffers['provenance'] | null = null;

  onEnded: (() => void) | null = null;

  constructor(existingCtx?: AudioContext) {
    if (existingCtx) {
      this.ctx = existingCtx;
    } else if (typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    } else {
      // Mock robusto para execução isomórfica em Node.js / Vitest
      const makeParam = (defaultVal = 0) => ({
        value: defaultVal,
        setValueAtTime: function (v: number) { this.value = v; },
      });
      this.ctx = {
        currentTime: 0,
        sampleRate: 44100,
        state: 'running',
        destination: {} as any,
        createBiquadFilter: () => ({
          type: 'allpass',
          frequency: makeParam(1000),
          Q: makeParam(1),
          gain: makeParam(0),
          connect: () => {},
        } as unknown as BiquadFilterNode),
        createDynamicsCompressor: () => ({
          threshold: makeParam(-6),
          knee: makeParam(12),
          ratio: makeParam(8),
          attack: makeParam(0.003),
          release: makeParam(0.25),
          connect: () => {},
        } as unknown as DynamicsCompressorNode),
        createGain: () => ({
          gain: makeParam(1),
          connect: () => {},
        } as unknown as GainNode),
        createBuffer: () => ({} as any),
        createBufferSource: () => ({} as any),
        decodeAudioData: async () => ({} as any),
        close: async () => {},
        resume: async () => {},
      } as unknown as AudioContext;
    }

    // 1. Equalizador: Graves (Low Shelf @ 100 Hz)
    this.lowShelfNode = this.ctx.createBiquadFilter();
    this.lowShelfNode.type = 'lowshelf';
    this.lowShelfNode.frequency.value = 100;
    this.lowShelfNode.gain.value = 0;

    // 2. Equalizador: Médios (Peaking @ 2200 Hz)
    this.midPeakNode = this.ctx.createBiquadFilter();
    this.midPeakNode.type = 'peaking';
    this.midPeakNode.frequency.value = 2200;
    this.midPeakNode.Q.value = 1.0;
    this.midPeakNode.gain.value = 0;

    // 3. Equalizador: Agudos (High Shelf @ 5000 Hz)
    this.highShelfNode = this.ctx.createBiquadFilter();
    this.highShelfNode.type = 'highshelf';
    this.highShelfNode.frequency.value = 5000;
    this.highShelfNode.gain.value = 0;

    // 4. Compressor / Limiter de Proteção contra Clipping e Normalização de Dinâmica
    this.compressorNode = this.ctx.createDynamicsCompressor();
    this.compressorNode.threshold.value = -6; // -6 dB threshold
    this.compressorNode.knee.value = 12;
    this.compressorNode.ratio.value = 8;     // compressão firme para prevenir estalos
    this.compressorNode.attack.value = 0.003; // 3 ms ataque rápido
    this.compressorNode.release.value = 0.25;// 250 ms decaimento suave

    // 5. Ganho Master de Acompanhamento (Guitar Hero Model: 0.65 em segundo plano)
    this.masterGainNode = this.ctx.createGain();
    this.masterGainNode.gain.value = 0.65;

    // Conecta a cadeia de áudio em série:
    // Source -> LowShelf -> MidPeak -> HighShelf -> Compressor -> MasterGain -> Destination
    this.lowShelfNode.connect(this.midPeakNode);
    this.midPeakNode.connect(this.highShelfNode);
    this.highShelfNode.connect(this.compressorNode);
    this.compressorNode.connect(this.masterGainNode);
    this.masterGainNode.connect(this.ctx.destination);
  }

  getContext(): AudioContext {
    return this.ctx;
  }

  /**
   * Aplica perfil de equalização automática específico para o instrumento selecionado.
   */
  applyInstrumentEqProfile(instrumentId: string): void {
    const inst = instrumentId.toLowerCase();
    const now = this.ctx.currentTime;

    if (inst.includes('nylon')) {
      // Violão de Nylon: atenua graves retumbantes, dá presença aveludada e ar
      this.lowShelfNode.gain.setValueAtTime(-2, now);
      this.midPeakNode.gain.setValueAtTime(1.5, now);
      this.highShelfNode.gain.setValueAtTime(2.0, now);
    } else if (inst.includes('steel') || inst.includes('violao') || inst.includes('violão') || inst.includes('aco') || inst.includes('aço')) {
      // Violão de Aço: brilho nas cordas de aço e controle de ressonância
      this.lowShelfNode.gain.setValueAtTime(-1, now);
      this.midPeakNode.gain.setValueAtTime(-0.5, now);
      this.highShelfNode.gain.setValueAtTime(3.0, now);
    } else if (inst.includes('clean') || inst.includes('guitar')) {
      // Guitarra Elétrica Clean: single-coil chime com médios nítidos
      this.lowShelfNode.gain.setValueAtTime(0, now);
      this.midPeakNode.gain.setValueAtTime(2.5, now);
      this.highShelfNode.gain.setValueAtTime(1.0, now);
    } else if (inst.includes('crunch') || inst.includes('drive') || inst.includes('lead')) {
      // Guitarra Crunch/Lead: presença no solo e controle de altas ásperas
      this.lowShelfNode.gain.setValueAtTime(1.0, now);
      this.midPeakNode.gain.setValueAtTime(3.5, now);
      this.highShelfNode.gain.setValueAtTime(-1.0, now);
    } else if (inst.includes('5') && (inst.includes('bass') || inst.includes('baixo'))) {
      // Baixo 5 Cordas: extensão no Low B (30-60 Hz), corte de embolamento e punch
      this.lowShelfNode.gain.setValueAtTime(4.5, now);
      this.midPeakNode.gain.setValueAtTime(-2.0, now);
      this.highShelfNode.gain.setValueAtTime(-3.0, now);
    } else if (inst.includes('bass') || inst.includes('baixo')) {
      // Baixo Elétrico 4 Cordas: peso em 80-150 Hz
      this.lowShelfNode.gain.setValueAtTime(3.5, now);
      this.midPeakNode.gain.setValueAtTime(-1.5, now);
      this.highShelfNode.gain.setValueAtTime(-2.5, now);
    } else if (inst.includes('upright') || inst.includes('contrabaixo')) {
      // Contrabaixo Acústico: ressonância orgânica de madeira
      this.lowShelfNode.gain.setValueAtTime(3.0, now);
      this.midPeakNode.gain.setValueAtTime(1.0, now);
      this.highShelfNode.gain.setValueAtTime(-4.0, now);
    } else {
      // Plano
      this.lowShelfNode.gain.setValueAtTime(0, now);
      this.midPeakNode.gain.setValueAtTime(0, now);
      this.highShelfNode.gain.setValueAtTime(0, now);
    }
  }

  /**
   * Permite ajuste manual dos parâmetros do Equalizador de 3 bandas.
   */
  setEqualizer(settings: Partial<EqualizerSettings>): void {
    const now = this.ctx.currentTime;
    if (settings.lowGain !== undefined) {
      this.lowShelfNode.gain.setValueAtTime(Math.max(-15, Math.min(15, settings.lowGain)), now);
    }
    if (settings.midGain !== undefined) {
      this.midPeakNode.gain.setValueAtTime(Math.max(-15, Math.min(15, settings.midGain)), now);
    }
    if (settings.highGain !== undefined) {
      this.highShelfNode.gain.setValueAtTime(Math.max(-15, Math.min(15, settings.highGain)), now);
    }
    if (settings.masterGain !== undefined) {
      this.masterGainNode.gain.setValueAtTime(Math.max(0, Math.min(1.5, settings.masterGain)), now);
    }
  }

  /**
   * Ajusta os ganhos independentes por stem em tempo real (drums, bass, other/guitar, vocals).
   */
  setStemGains(gains: Record<string, number>): void {
    const now = this.ctx.currentTime;
    for (const [stemId, rawVal] of Object.entries(gains)) {
      const clamped = Math.max(0, Math.min(1.5, rawVal));
      this.stemGains[stemId] = clamped;
      let node = this.stemGainNodes.get(stemId);
      if (!node && this.ctx.createGain) {
        node = this.ctx.createGain();
        node.connect(this.lowShelfNode);
        this.stemGainNodes.set(stemId, node);
      }
      if (node) {
        node.gain.setValueAtTime(clamped, now);
      }
    }
    const guitarGain = gains.other ?? gains.guitar ?? this.stemGains.other ?? 1;
    const bassGain = gains.bass ?? this.stemGains.bass ?? 1;
    if (guitarGain === 0 && bassGain > 0) {
      this.setPracticeMode('minus_guitar');
    } else if (bassGain === 0 && guitarGain > 0) {
      this.setPracticeMode('minus_bass');
    } else if (guitarGain === 0 && bassGain === 0) {
      this.setPracticeMode('backing_only');
    } else {
      this.setPracticeMode('full');
    }
  }

  getStemGains(): Record<string, number> {
    return { ...this.stemGains };
  }

  getEqualizerSettings(): EqualizerSettings {
    return {
      lowGain: this.lowShelfNode.gain.value,
      midGain: this.midPeakNode.gain.value,
      highGain: this.highShelfNode.gain.value,
      masterGain: this.masterGainNode.gain.value,
    };
  }

  /**
   * Altera o modo de prática comutando imediatamente o buffer da faixa correspondente
   * (Zero-Mock: sem filtros de equalização simulados).
   */
  setPracticeMode(mode: AudioPracticeMode): void {
    this.practiceMode = mode;
    if (!this.arrangementBuffers) return;

    let targetBuffer: AudioBuffer;
    switch (mode) {
      case 'minus_guitar':
        targetBuffer = this.arrangementBuffers.minusGuitar;
        break;
      case 'minus_bass':
        targetBuffer = this.arrangementBuffers.minusBass;
        break;
      case 'backing_only':
        targetBuffer = this.arrangementBuffers.backingOnly;
        break;
      case 'full':
      default:
        targetBuffer = this.arrangementBuffers.full;
        break;
    }

    this.buffer = targetBuffer;

    // Se estiver tocando, comuta a fonte suavemente mantendo a sincronização de tempo
    if (this.playing) {
      const currentPos = this.getCurrentTime();
      this.source?.stop();
      this.source?.disconnect();
      this.source = this.buildSource();
      this.ctxStartTime = this.ctx.currentTime;
      this.startOffset = currentPos;
      this.source.start(0, currentPos);
    }
  }

  getPracticeMode(): AudioPracticeMode {
    return this.practiceMode;
  }

  /**
   * Carrega áudio oficial ou inicializa Modo Estudo Instrumental (silêncio de fundo para execução do usuário)
   * em estrito cumprimento ao Mandato 5.2 (sem inventar loops procedurais ou teclados sintéticos).
   */
  async load(url: string, chart?: GameChart): Promise<void> {
    this.currentChart = chart || null;

    if (chart?.instrument) {
      this.applyInstrumentEqProfile(chart.instrument);
    }

    // Diretiva 007: o upload do usuário é servido em /api/media/audio/song_<id> e era confundido com as
    // antigas ondas sintéticas (/audio/song_*), nunca tocando no Play. Além disso, o áudio é privado:
    // o pedido precisa levar a identidade (token ou visitante) do dono.
    const kind = classifyBackgroundAudioUrl(url);
    const isUserUpload = kind === 'USER_UPLOAD';
    const isSyntheticOrOldWave = kind === 'SYNTHETIC_OR_LEGACY';

    if (!isSyntheticOrOldWave) {
      try {
        const res = await fetch(url, isUserUpload ? { headers: ownerAuthHeaders() } : undefined);
        if (res.ok) {
          const arrayBuffer = await res.arrayBuffer();
          this.buffer = await this.ctx.decodeAudioData(arrayBuffer);
          this.isStudyMode = false;
          this.audioSourceKind = 'RECORDING';
          // Gravação autêntica em segundo plano (volume 0.65 - modelo Guitar Hero)
          this.masterGainNode.gain.setValueAtTime(0.65, this.ctx.currentTime);
          return;
        }
      } catch {
        // Fallback para modo estudo
      }
    }

    // Se não houver arquivo de áudio carregado mas houver chart com notas/acordes,
    // sintetiza acompanhamento instrumental autêntico multi-track via SoundFontBank e Karplus-Strong:
    if (chart && ((chart.notes && chart.notes.length > 0) || (chart.chords && chart.chords.length > 0))) {
      try {
        await this.generateArrangementTrack(chart);
        this.isStudyMode = false;
        this.audioSourceKind = 'SYNTHESIZED_ACCOMPANIMENT';
        this.accompanimentProvenance = this.arrangementBuffers?.provenance ?? null;
        return;
      } catch (err) {
        console.warn('[AudioEngine] Falha ao sintetizar acompanhamento SoundFont, ativando modo estudo:', err);
      }
    }

    // Modo Estudo Instrumental (Buffer silencioso quando explicitamente sem notas/arranjo):
    this.isStudyMode = true;
    this.audioSourceKind = 'SILENT_STUDY';
    const duration = Math.max(16, chart?.durationSeconds || 60);
    const sampleRate = this.ctx.sampleRate || 44100;
    const totalSamples = Math.floor(sampleRate * duration);
    if (this.ctx.createBuffer) {
      this.buffer = this.ctx.createBuffer(2, totalSamples, sampleRate);
    }
  }

  /**
   * Constrói arranjo multi-track sem voz via InstrumentArrangementEngine.
   */
  async generateArrangementTrack(chart?: GameChart): Promise<void> {
    const arrangementEngine = InstrumentArrangementEngine.getInstance();
    const instId = mapInstrumentToRealisticId(chart?.instrument);

    const config: ArrangementTrackConfig = {
      leadInstrument: instId.includes('bass') ? 'electric_bass_finger' : 'electric_guitar_clean',
      rhythmInstrument: instId.includes('nylon') ? 'acoustic_guitar_nylon' : 'acoustic_guitar_steel',
      bassInstrument: instId.includes('upright') ? 'acoustic_bass' : 'electric_bass_finger',
      bpm: chart?.bpm || 120,
      durationSeconds: Math.max(16, chart?.durationSeconds || 60),
      strummingPatternId: chart?.title?.toLowerCase() || 'default',
      chords: chart?.chords?.map(c => ({
        time: c.timestamp,
        chord: c.name,
        frequencies: c.frequencies || [],
      })),
      songKey: chart?.songKey,
      leadNotes: chart?.notes?.map(n => ({
        timestamp: n.timestamp,
        midiPitch: n.midiPitch || 60,
        durationSeconds: (n.duration || 400) / 1000,
      })),
    };

    const buffers = await arrangementEngine.renderArrangement(this.ctx, config);
    this.arrangementBuffers = buffers;

    // Aplica o buffer correspondente ao modo de prática selecionado
    switch (this.practiceMode) {
      case 'minus_guitar':
        this.buffer = buffers.minusGuitar;
        break;
      case 'minus_bass':
        this.buffer = buffers.minusBass;
        break;
      case 'backing_only':
        this.buffer = buffers.backingOnly;
        break;
      case 'full':
      default:
        this.buffer = buffers.full;
        break;
    }
  }

  get durationSeconds(): number {
    return this.buffer?.duration ?? 0;
  }

  private buildSource(): AudioBufferSourceNode {
    if (!this.buffer) throw new Error('AudioEngine: buffer não carregado');
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = this.rate;
    if (this.loop) {
      src.loop = true;
      src.loopStart = this.loop.start;
      src.loopEnd = this.loop.end;
    }
    src.connect(this.lowShelfNode);
    src.onended = () => {
      if (this.playing && !this.loop) {
        this.playing = false;
        this.onEnded?.();
      }
    };
    return src;
  }

  private getOrCreateStemGainNode(stemId: string): GainNode | null {
    let node = this.stemGainNodes.get(stemId);
    if (!node && this.ctx.createGain) {
      node = this.ctx.createGain();
      node.gain.setValueAtTime(this.stemGains[stemId] ?? 1, this.ctx.currentTime);
      node.connect(this.lowShelfNode);
      this.stemGainNodes.set(stemId, node);
    }
    return node ?? null;
  }

  private clearStemSources(): void {
    for (const s of this.stemSources) {
      try {
        s.stop?.();
        s.disconnect?.();
      } catch {
        // ignore
      }
    }
    this.stemSources = [];
  }

  play(fromSeconds = 0): void {
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    if (this.playing) this.stop();
    this.startOffset = Math.max(0, Math.min(fromSeconds, this.durationSeconds));
    this.ctxStartTime = this.ctx.currentTime;

    const stems = this.arrangementBuffers?.stems;
    if (stems) {
      const mapping: Array<[string, AudioBuffer]> = [
        ['drums', stems.drums],
        ['bass', stems.bass],
        ['other', stems.rhythm],
        ['other', stems.lead],
      ];
      for (const [stemKey, buf] of mapping) {
        const s = this.ctx.createBufferSource();
        s.buffer = buf;
        s.playbackRate.value = this.rate;
        if (this.loop) {
          s.loop = true;
          s.loopStart = this.loop.start;
          s.loopEnd = this.loop.end;
        }
        const gNode = this.getOrCreateStemGainNode(stemKey);
        s.connect(gNode || this.lowShelfNode);
        s.start(0, this.startOffset);
        this.stemSources.push(s);
      }
      this.playing = true;
      return;
    }

    this.source = this.buildSource();
    this.source.start(0, this.startOffset);
    this.playing = true;
  }

  pause(): void {
    if (!this.playing) return;
    this.startOffset = this.getCurrentTime();
    this.source?.stop();
    this.source?.disconnect();
    this.source = null;
    this.clearStemSources();
    this.playing = false;
  }

  resume(): void {
    if (this.playing) return;
    this.play(this.startOffset);
  }

  stop(): void {
    if (!this.playing) return;
    try {
      this.source?.stop();
      this.source?.disconnect();
    } catch {
      // Audio source stop/disconnect error ignored
    }
    this.source = null;
    this.clearStemSources();
    this.playing = false;
    this.startOffset = 0;
  }

  seek(toSeconds: number): void {
    const wasPlaying = this.playing;
    if (wasPlaying) this.stop();
    this.startOffset = Math.max(0, Math.min(toSeconds, this.durationSeconds));
    if (wasPlaying) this.play(this.startOffset);
  }

  getCurrentTime(): number {
    if (!this.playing) return this.startOffset;
    const elapsed = (this.ctx.currentTime - this.ctxStartTime) * this.rate;
    const pos = this.startOffset + elapsed;
    if (this.loop && this.loop.end > this.loop.start) {
      const loopLen = this.loop.end - this.loop.start;
      if (pos >= this.loop.end) {
        return this.loop.start + ((pos - this.loop.start) % loopLen);
      }
    }
    return Math.min(pos, this.durationSeconds);
  }

  setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.5, Math.min(2, rate));
    if (this.playing) {
      this.startOffset = this.getCurrentTime();
      this.ctxStartTime = this.ctx.currentTime;
      if (this.source) this.source.playbackRate.value = clamped;
    }
    this.rate = clamped;
  }

  getPlaybackRate(): number {
    return this.rate;
  }

  setLoop(start: number, end: number): void {
    if (end <= start) {
      this.clearLoop();
      return;
    }
    this.loop = { start, end };
    if (this.source) {
      this.source.loop = true;
      this.source.loopStart = start;
      this.source.loopEnd = end;
    }
  }

  setLoopRegion(start: number, end: number): void {
    this.setLoop(start, end);
  }

  clearLoop(): void {
    this.loop = null;
    if (this.source) {
      this.source.loop = false;
    }
  }

  clearLoopRegion(): void {
    this.clearLoop();
  }

  getCurrentChart(): GameChart | null {
    return this.currentChart;
  }

  getLoop(): LoopRegion | null {
    return this.loop;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  destroy(): void {
    this.stop();
    try {
      this.ctx.close();
    } catch {
      // AudioContext close error ignored
    }
  }
}

/**
 * Selo da origem do som no Play (Diretiva Mestre). Antes, qualquer modo que não fosse "estudo" mostrava
 * "Gravação Autêntica", inclusive o acompanhamento SINTETIZADO. O texto agora segue a origem real.
 */
export function describeAudioSourcePill(
  kind: 'RECORDING' | 'SYNTHESIZED_ACCOMPANIMENT' | 'SILENT_STUDY',
  chartNotes: number,
  tabNotes: number | null,
): { text: string; tone: 'recording' | 'synth' | 'silent' } {
  const notes = tabNotes != null && tabNotes !== chartNotes
    ? `${chartNotes} notas neste nível, de ${tabNotes} na tab`
    : `${chartNotes} notas neste nível`;
  if (kind === 'RECORDING') return { text: `🎵 Gravação enviada (${notes})`, tone: 'recording' };
  if (kind === 'SYNTHESIZED_ACCOMPANIMENT') return { text: `🎹 Acompanhamento sintetizado, não é a gravação original (${notes})`, tone: 'synth' };
  return { text: `🛡️ Modo Estudo Instrumental — sem áudio (${notes})`, tone: 'silent' };
}
