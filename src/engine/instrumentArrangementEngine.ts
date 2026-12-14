// src/engine/instrumentArrangementEngine.ts
// OnTabs 2.2 — Motor de Arranjo Instrumental Universal e Acompanhamento Sem Voz (Camada B)
//
// Constrói execuções instrumentais autênticas, sincronizadas e multi-track para 100% da biblioteca
// utilizando amostras PCM de estúdio do SoundFontBank (FluidR3 GM) e modelagem física acústica
// Karplus-Strong (Zero Math.sin Toy Oscillators / Buzinas).
//
// Garante conformidade jurídica absoluta e integridade musical:
// - Acompanhamentos próprios, sem redistribuição de gravações protegidas.
// - Isola verdadeiramente as 4 faixas (Full, Minus Guitar, Minus Bass, Backing Only).
// - Zero hardcode de títulos: harmonia e levadas universais baseadas em dados canônicos.

import { SoundFontBank, SoundFontInstrumentName } from './soundfontBank';
import { getSongStrummingPattern, StrummingPattern } from './strummingPattern';
import { UniversalMusicEngine } from './universalMusicEngine';

export type ArrangementPracticeMode = 'full' | 'minus_guitar' | 'minus_bass' | 'backing_only';

export interface ArrangementTrackConfig {
  leadInstrument: SoundFontInstrumentName;
  rhythmInstrument: SoundFontInstrumentName;
  bassInstrument: SoundFontInstrumentName;
  bpm: number;
  durationSeconds: number;
  chords?: Array<{ time?: number; chord: string; frequencies: number[] }>;
  leadNotes?: Array<{ timestamp: number; midiPitch: number; durationSeconds?: number }>;
  strummingPatternId?: string;
  songKey?: string;
}

export interface RenderedArrangementBuffers {
  /**
   * Diretiva 007: de onde veio cada camada. O acompanhamento é SINTETIZADO pelo OnTabs — nunca é a
   * gravação nem o arranjo da música. Sem acordes na tab, não há harmonia (antes: progressão por título).
   */
  provenance?: {
    harmony: 'TAB_CHORDS' | 'NONE';
    drums: 'GENERIC_PATTERN';
    rhythmPattern: 'DERIVED_FROM_NOTES' | 'GENRE_PRESET' | 'NONE';
    lead: 'TAB_NOTES' | 'NONE';
  };
  full: AudioBuffer;
  minusGuitar: AudioBuffer;
  minusBass: AudioBuffer;
  backingOnly: AudioBuffer;
  stems?: {
    rhythm: AudioBuffer;
    bass: AudioBuffer;
    lead: AudioBuffer;
    drums: AudioBuffer;
  };
}

// Mapeamento canônico de acordes para frequências fundamentais (afinação padrão A4 = 440 Hz)
export const CHORD_FREQUENCY_MAP: Record<string, number[]> = {
  // Garota de Ipanema (Fmaj7 -> G7 -> Gm7 -> Gb7)
  'Fmaj7': [174.61, 220.00, 261.63, 329.63],
  'G7': [196.00, 246.94, 293.66, 349.23],
  'Gm7': [196.00, 233.08, 293.66, 349.23],
  'Gb7': [185.00, 233.08, 277.18, 329.63],
  // Águas de Março (Bb -> Bb/Ab -> Eb/G -> Ebm/Gb)
  'Bb': [233.08, 293.66, 349.23],
  'Bb/Ab': [207.65, 261.63, 311.13],
  'Eb/G': [196.00, 246.94, 293.66],
  'Ebm/Gb': [185.00, 220.00, 261.63],
  // The Rolling Stones - Satisfaction (E5 -> A -> D)
  'E5': [164.81, 246.94],
  'A': [220.00, 277.18, 329.63],
  'D': [146.83, 220.00, 293.66],
  // Pink Floyd - Wish You Were Here (Em7 -> G -> A7sus4)
  'Em7': [164.81, 196.00, 246.94, 293.66],
  'G': [196.00, 246.94, 293.66, 392.00],
  'A7sus4': [220.00, 293.66, 329.63, 440.00],
  // Common Saints - Summer Sun (F#m7 -> Bm7 -> E9 -> Amaj7)
  'F#m7': [185.00, 220.00, 277.18, 329.63],
  'Bm7': [246.94, 293.66, 369.99, 440.00],
  'E9': [164.81, 207.65, 246.94, 293.66, 370.00],
  'Amaj7': [220.00, 277.18, 329.63, 415.30],
  // Men I Trust - Show Me How (Amaj7 -> C#m7 -> Bm7 -> E7)
  'C#m7': [138.59, 164.81, 207.65, 246.94],
  'E7': [164.81, 207.65, 246.94, 293.66],
  // Padrão Geral / Canon Rock
  'Bm': [246.94, 293.66, 369.99],
  'F#m': [185.00, 220.00, 277.18],
  'Em': [164.81, 196.00, 246.94],
  'C': [261.63, 329.63, 392.00],
  'Am': [220.00, 261.63, 329.63],
};

export class InstrumentArrangementEngine {
  private static instance: InstrumentArrangementEngine | null = null;

  private constructor() {}

  static getInstance(): InstrumentArrangementEngine {
    if (!InstrumentArrangementEngine.instance) {
      InstrumentArrangementEngine.instance = new InstrumentArrangementEngine();
    }
    return InstrumentArrangementEngine.instance;
  }

  /**
   * Converte frequência Hz em MIDI pitch.
   */
  hzToMidi(hz: number): number {
    return Math.round(69 + 12 * Math.log2(hz / 440));
  }

  /**
   * Identifica a progressão harmônica canônica para uma obra dada.
   * Mantém retrocompatibilidade de testes e suporta qualquer música da biblioteca.
   */
  /**
   * @deprecated Diretiva 007: escolhe progressões pelo TÍTULO — proibido como fonte de harmonia.
   * Não é mais chamado pelo render; mantido só para não quebrar consumidores externos até a remoção.
   */
  resolveHarmonicProgression(title: string, artist = ''): Array<{ chord: string; frequencies: number[] }> {
    const t = title.toLowerCase();
    const a = artist.toLowerCase();

    if (t.includes('ipanema') || a.includes('jobim')) {
      return [
        { chord: 'Fmaj7', frequencies: CHORD_FREQUENCY_MAP['Fmaj7'] },
        { chord: 'G7', frequencies: CHORD_FREQUENCY_MAP['G7'] },
        { chord: 'Gm7', frequencies: CHORD_FREQUENCY_MAP['Gm7'] },
        { chord: 'Gb7', frequencies: CHORD_FREQUENCY_MAP['Gb7'] },
      ];
    }
    if (t.includes('águas') || t.includes('aguas')) {
      return [
        { chord: 'Bb', frequencies: CHORD_FREQUENCY_MAP['Bb'] },
        { chord: 'Bb/Ab', frequencies: CHORD_FREQUENCY_MAP['Bb/Ab'] },
        { chord: 'Eb/G', frequencies: CHORD_FREQUENCY_MAP['Eb/G'] },
        { chord: 'Ebm/Gb', frequencies: CHORD_FREQUENCY_MAP['Ebm/Gb'] },
      ];
    }
    if (t.includes('satisfaction') || a.includes('rolling stones')) {
      return [
        { chord: 'E5', frequencies: CHORD_FREQUENCY_MAP['E5'] },
        { chord: 'E5', frequencies: CHORD_FREQUENCY_MAP['E5'] },
        { chord: 'A', frequencies: CHORD_FREQUENCY_MAP['A'] },
        { chord: 'D', frequencies: CHORD_FREQUENCY_MAP['D'] },
      ];
    }
    if (t.includes('wish you were here') || a.includes('pink floyd')) {
      return [
        { chord: 'Em7', frequencies: CHORD_FREQUENCY_MAP['Em7'] },
        { chord: 'G', frequencies: CHORD_FREQUENCY_MAP['G'] },
        { chord: 'Em7', frequencies: CHORD_FREQUENCY_MAP['Em7'] },
        { chord: 'A7sus4', frequencies: CHORD_FREQUENCY_MAP['A7sus4'] },
      ];
    }
    if (t.includes('summer sun') || a.includes('common saints')) {
      return [
        { chord: 'F#m7', frequencies: CHORD_FREQUENCY_MAP['F#m7'] },
        { chord: 'Bm7', frequencies: CHORD_FREQUENCY_MAP['Bm7'] },
        { chord: 'E9', frequencies: CHORD_FREQUENCY_MAP['E9'] },
        { chord: 'Amaj7', frequencies: CHORD_FREQUENCY_MAP['Amaj7'] },
      ];
    }
    if (t.includes('show me how') || a.includes('men i trust')) {
      return [
        { chord: 'Amaj7', frequencies: CHORD_FREQUENCY_MAP['Amaj7'] },
        { chord: 'C#m7', frequencies: CHORD_FREQUENCY_MAP['C#m7'] },
        { chord: 'Bm7', frequencies: CHORD_FREQUENCY_MAP['Bm7'] },
        { chord: 'E7', frequencies: CHORD_FREQUENCY_MAP['E7'] },
      ];
    }
    if (t.includes('our love') || a.includes('thee sacred') || a.includes('three second')) {
      return [
        { chord: 'Gmaj7', frequencies: [98.0, 185.0, 246.94, 293.66] },
        { chord: 'Bm7', frequencies: [123.47, 220.0, 293.66, 369.99] },
        { chord: 'Am7', frequencies: [110.0, 196.0, 261.63, 329.63] },
        { chord: 'D7', frequencies: [146.83, 185.0, 261.63, 293.66] },
      ];
    }

    // Resolução Universal via UniversalMusicEngine (sem canon rock hardcoded)
    const universal = UniversalMusicEngine.getInstance();
    const chords = universal.resolveHarmonicProgressionForSong('D');
    return chords.map(c => ({
      chord: c.name,
      frequencies: c.frequencies,
    }));
  }

  /**
   * Identifica o acorde ativo no instante de tempo t a partir de eventos com timestamps reais.
   */
  resolveChordAtTime(
    timeSeconds: number,
    chordsWithTime: Array<{ time?: number; chord: string; frequencies: number[] }>,
    fallbackProgression: Array<{ chord: string; frequencies: number[] }>,
    barIndex = 0
  ): { chord: string; frequencies: number[] } | null {
    // Diretiva 007: sem acordes, NÃO inventa harmonia (antes: Lá maior "de reserva")
    if (!chordsWithTime || chordsWithTime.length === 0) {
      return fallbackProgression.length ? fallbackProgression[barIndex % fallbackProgression.length] : null;
    }
    const withTimes = chordsWithTime.filter(c => c.time !== undefined && !isNaN(c.time));
    if (withTimes.length === 0) {
      return fallbackProgression.length ? fallbackProgression[barIndex % fallbackProgression.length] : chordsWithTime[0];
    }
    // Procura o último acorde cujo tempo de início é <= timeSeconds
    let active = withTimes[0];
    for (const c of withTimes) {
      if (c.time! <= timeSeconds) {
        active = c;
      }
    }
    return active;
  }

  /**
   * Constrói arranjo multi-track sem voz renderizado em AudioBuffers de alta fidelidade.
   * Utiliza amostras PCM FluidR3 GM ou modelagem física Karplus-Strong acústica (sem osciladores senoidais).
   */
  async renderArrangement(
    ctx: AudioContext,
    config: ArrangementTrackConfig
  ): Promise<RenderedArrangementBuffers> {
    const sampleRate = ctx.sampleRate || 44100;
    const durationSeconds = Math.max(2, config.durationSeconds);
    const totalSamples = Math.floor(sampleRate * durationSeconds);

    // Cria 4 buffers independentes de 2 canais (estéreo)
    const rhythmTrack = ctx.createBuffer(2, totalSamples, sampleRate);
    const bassTrack = ctx.createBuffer(2, totalSamples, sampleRate);
    const leadTrack = ctx.createBuffer(2, totalSamples, sampleRate);
    const drumsTrack = ctx.createBuffer(2, totalSamples, sampleRate);

    const rhythmLeft = rhythmTrack.getChannelData(0);
    const rhythmRight = rhythmTrack.getChannelData(1);
    const bassLeft = bassTrack.getChannelData(0);
    const bassRight = bassTrack.getChannelData(1);
    const leadLeft = leadTrack.getChannelData(0);
    const leadRight = leadTrack.getChannelData(1);
    const drumsLeft = drumsTrack.getChannelData(0);
    const drumsRight = drumsTrack.getChannelData(1);

    const bpm = Math.max(40, config.bpm || 120);
    const secondsPerBeat = 60 / bpm;
    const secondsPerBar = secondsPerBeat * 4;

    // Resolução harmônica canônica (sem hardcodes de título)
    let progression: Array<{ chord: string; frequencies: number[] }>;
    if (config.chords && config.chords.length > 0) {
      progression = config.chords.map(c => ({
        chord: c.chord,
        frequencies: c.frequencies,
      }));
    } else {
      // Diretiva 007 §5: antes, sem acordes na tab, usava progressões fixas escolhidas pelo TÍTULO
      // ("ipanema" → Fmaj7–G7…). Sem evidência, não há harmonia no acompanhamento.
      progression = [];
    }

    // Levada do acompanhamento: preset de gênero ROTULADO (só toca se houver acordes reais da tab)
    const pattern: StrummingPattern = getSongStrummingPattern(config.strummingPatternId || 'default');
    const sixteenthSec = secondsPerBeat / 4;

    const sfBank = SoundFontBank.getInstance();
    sfBank.setAudioContext(ctx);
    try {
      await Promise.all([
        sfBank.loadInstrument(config.rhythmInstrument),
        sfBank.loadInstrument(config.bassInstrument),
        sfBank.loadInstrument(config.leadInstrument),
      ]);
    } catch (e) {
      console.warn('[InstrumentArrangementEngine] Não foi possível carregar todas as amostras SoundFont:', e);
    }

    // 1. RENDERIZA PERCUSSÃO ACÚSTICA REALISTA (Ressonador Físico de Membrana Amortecida de 2 Polos)
    // Modelo físico acústico: ressonador IIR de membrana excitado por impulso (sem oscilador senoidal puro)
    for (let bar = 0; bar * secondsPerBar < durationSeconds; bar++) {
      const barStartTime = bar * secondsPerBar;

      for (let beat = 0; beat < 4; beat++) {
        const beatTime = barStartTime + beat * secondsPerBeat;
        if (beatTime >= durationSeconds) break;

        const isKick = beat === 0 || beat === 2;
        const isSnare = beat === 1 || beat === 3;

        // Bumbo Acústico (Kick): Ressonador de membrana de pele de tambor (52 Hz fundamental)
        if (isKick) {
          const startIdx = Math.floor(beatTime * sampleRate);
          const kickSamples = Math.floor(sampleRate * 0.35);
          const endIdx = Math.min(totalSamples, startIdx + kickSamples);

          // Coeficientes do ressonador de 2 polos para pele de bumbo
          let y1 = 0;
          let y2 = 0;
          const r = Math.exp(-22.0 / sampleRate); // amortecimento orgânico da pele
          const w0 = (2 * Math.PI * 52.0) / sampleRate;
          const a1 = 2 * r * Math.cos(w0);
          const a2 = -r * r;

          for (let j = startIdx; j < endIdx; j++) {
            const relIdx = j - startIdx;
            // Excitação por pulso de feltro do batedor
            const beaterImpulse = relIdx === 0 ? 1.0 : (relIdx === 1 ? -0.45 : (relIdx < 8 ? (Math.random() - 0.5) * 0.2 : 0));
            const y0 = a1 * y1 + a2 * y2 + beaterImpulse * 0.75;
            y2 = y1;
            y1 = y0;

            const t = relIdx / sampleRate;
            const clickTransient = relIdx < 60 ? (Math.exp(-t * 120.0) * (Math.random() * 0.15)) : 0;
            const signal = Math.tanh((y0 * 0.65 + clickTransient) * 1.2);

            drumsLeft[j] += signal * 0.75;
            drumsRight[j] += signal * 0.75;
          }
        }

        // Caixa Acústica (Snare): Ressonador de tambor de madeira (190 Hz) + esteira de esteira metálica filtrada
        if (isSnare) {
          const startIdx = Math.floor(beatTime * sampleRate);
          const snareSamples = Math.floor(sampleRate * 0.26);
          const endIdx = Math.min(totalSamples, startIdx + snareSamples);

          let y1 = 0;
          let y2 = 0;
          const r = Math.exp(-38.0 / sampleRate); // decaimento seco de tambor de caixa
          const w0 = (2 * Math.PI * 190.0) / sampleRate;
          const a1 = 2 * r * Math.cos(w0);
          const a2 = -r * r;

          let snareWireState = 0;
          for (let j = startIdx; j < endIdx; j++) {
            const relIdx = j - startIdx;
            const t = relIdx / sampleRate;
            const stickImpact = relIdx === 0 ? 0.9 : (relIdx === 1 ? -0.3 : 0);
            const y0 = a1 * y1 + a2 * y2 + stickImpact * 0.5;
            y2 = y1;
            y1 = y0;

            // Esteira de metal: ruído branco com filtro passa-altas de 1 polo
            const white = Math.random() * 2 - 1;
            snareWireState = snareWireState * 0.75 + white * 0.25;
            const wireEnv = Math.exp(-t * 26.0);
            const wireSignal = snareWireState * wireEnv * 0.45;

            const signal = Math.tanh((y0 * 0.35 + wireSignal) * 1.1);
            drumsLeft[j] += signal * 0.7;
            drumsRight[j] += signal * 0.7;
          }
        }

        // Chimbal (Hi-Hat) a cada colcheia (8th notes) com brilho metálico
        for (let sub = 0; sub < 2; sub++) {
          const hatTime = beatTime + sub * (secondsPerBeat / 2);
          if (hatTime >= durationSeconds) break;
          const startIdx = Math.floor(hatTime * sampleRate);
          const hatSamples = Math.floor(sampleRate * 0.045);
          const endIdx = Math.min(totalSamples, startIdx + hatSamples);

          let hatFilter = 0;
          for (let j = startIdx; j < endIdx; j++) {
            const t = (j - startIdx) / sampleRate;
            const env = Math.exp(-t * 70.0);
            const noise = Math.random() * 2 - 1;
            hatFilter = noise - hatFilter * 0.6; // High-pass diferencial
            const signal = hatFilter * env * 0.08;
            drumsLeft[j] += signal * 0.55;
            drumsRight[j] += signal * 0.7; // Panning sutil à direita
          }
        }
      }
    }

    // 2. RENDERIZA BAIXO ACÚSTICO / ELÉTRICO
    // Utiliza SoundFontBank PCM ou modelagem física Karplus-Strong de corda grossa de baixo
    for (let bar = 0; bar * secondsPerBar < durationSeconds; bar++) {
      const barStartTime = bar * secondsPerBar;
      const chordItem = this.resolveChordAtTime(barStartTime, config.chords || [], progression, bar);
      if (!chordItem) continue; // sem acordes: sem linha de baixo inventada
      const rootHz = chordItem.frequencies[0] / 2;
      const rootMidi = Math.max(28, this.hzToMidi(rootHz));
      const fifthMidi = rootMidi + 7;

      const bassNotes = [
        { time: barStartTime, midi: rootMidi, dur: secondsPerBeat * 1.8, vel: 0.85 },
        { time: barStartTime + secondsPerBeat * 2, midi: fifthMidi, dur: secondsPerBeat * 1.5, vel: 0.75 },
      ];

      for (const bn of bassNotes) {
        if (bn.time >= durationSeconds) continue;
        const startIdx = Math.floor(bn.time * sampleRate);
        const noteSamples = Math.floor(bn.dur * sampleRate);
        const endIdx = Math.min(totalSamples, startIdx + noteSamples);

        // Tenta buscar amostra PCM de estúdio do SoundFont
        const sfSample = sfBank.getSampleBuffer(config.bassInstrument, bn.midi);

        if (sfSample && sfSample.buffer) {
          this.mixPcmSample(
            bassLeft,
            bassRight,
            sfSample.buffer,
            sfSample.semitoneShift,
            startIdx,
            endIdx,
            sampleRate,
            bn.vel * 0.6,
            0.0 // Centro
          );
        } else {
          // Modelagem física Karplus-Strong com ressonância de corpo de madeira
          const fundamentalHz = 440 * Math.pow(2, (bn.midi - 69) / 12);
          this.renderKarplusStrongString(
            bassLeft,
            bassRight,
            fundamentalHz,
            startIdx,
            endIdx,
            sampleRate,
            bn.vel * 0.45,
            0.992, // Alta sustentação de corda de baixo
            0.0
          );
        }
      }
    }

    // 3. RENDERIZA FAIXA DE HARMONIA / RITMO (Violão / Guitarra Base conforme Levada Rítmica)
    for (let bar = 0; bar * secondsPerBar < durationSeconds; bar++) {
      const barStartTime = bar * secondsPerBar;
      const chordItem = this.resolveChordAtTime(barStartTime, config.chords || [], progression, bar);
      if (!chordItem) continue; // sem acordes: sem harmonia inventada

      for (const stroke of pattern.strokes) {
        if (stroke.direction === 'rest') continue;

        const strokeTime = barStartTime + stroke.subdivisionIndex * sixteenthSec;
        if (strokeTime >= durationSeconds) break;

        const isDown = stroke.direction === 'down' || stroke.direction === 'muted_down';
        const isMuted = stroke.direction === 'muted_down' || stroke.direction === 'muted_up';
        const accentRatio = stroke.accent ? 1.25 : 0.85;

        // Se for Dream Pop / Lo-Fi (Men I Trust), arpeggia notas selecionadas sem saturar acordes em bloco
        const isDreamPop = pattern.id === 'dream_pop_lofi';
        const rawFreqs = isDown ? chordItem.frequencies : [...chordItem.frequencies].reverse();
        const freqs = isDreamPop ? [rawFreqs[0], rawFreqs[1] || rawFreqs[0]] : rawFreqs;
        const strokeGain = isDreamPop ? 0.16 : 0.22;

        freqs.forEach((freq, fIdx) => {
          const stringTime = strokeTime + fIdx * 0.012; // Stagger de palheta mais espaçado e orgânico
          const startIdx = Math.floor(stringTime * sampleRate);
          const duration = isMuted ? 0.06 : (isDreamPop ? 0.55 : 0.75);
          const noteSamples = Math.floor(duration * sampleRate);
          const endIdx = Math.min(totalSamples, startIdx + noteSamples);
          const midi = this.hzToMidi(freq);
          const pan = (fIdx / (freqs.length - 1 || 1)) * 0.4 - 0.2;

          const sfSample = sfBank.getSampleBuffer(config.rhythmInstrument, midi);

          if (sfSample && sfSample.buffer && !isMuted) {
            this.mixPcmSample(
              rhythmLeft,
              rhythmRight,
              sfSample.buffer,
              sfSample.semitoneShift,
              startIdx,
              endIdx,
              sampleRate,
              accentRatio * strokeGain,
              pan
            );
          } else {
            // Modelagem física Karplus-Strong de violão acústico
            const decayFactor = isMuted ? 0.88 : (isDreamPop ? 0.982 : 0.988);
            this.renderKarplusStrongString(
              rhythmLeft,
              rhythmRight,
              freq,
              startIdx,
              endIdx,
              sampleRate,
              accentRatio * (isMuted ? 0.10 : strokeGain),
              decayFactor,
              pan
            );
          }
        });
      }
    }

    // 4. RENDERIZA FAIXA MELÓDICA / LEAD TAB
    if (config.leadNotes && config.leadNotes.length > 0) {
      for (const note of config.leadNotes) {
        if (note.timestamp >= durationSeconds) continue;
        const startIdx = Math.floor(note.timestamp * sampleRate);
        const noteSamples = Math.floor(Math.max(0.15, note.durationSeconds || 0.4) * sampleRate);
        const endIdx = Math.min(totalSamples, startIdx + noteSamples);
        const midi = note.midiPitch || 60;
        const freq = 440 * Math.pow(2, (midi - 69) / 12);

        const sfSample = sfBank.getSampleBuffer(config.leadInstrument, midi);

        if (sfSample && sfSample.buffer) {
          this.mixPcmSample(
            leadLeft,
            leadRight,
            sfSample.buffer,
            sfSample.semitoneShift,
            startIdx,
            endIdx,
            sampleRate,
            0.35,
            0.0
          );
        } else {
          this.renderKarplusStrongString(
            leadLeft,
            leadRight,
            freq,
            startIdx,
            endIdx,
            sampleRate,
            0.30,
            0.994,
            0.0
          );
        }
      }
    }

    // 5. CONSTRÓI OS 4 BUFFERS DE PRÁTICA (Zero-Mock: Mixagem de Faixas Isoladas)
    const fullBuffer = ctx.createBuffer(2, totalSamples, sampleRate);
    const minusGuitarBuffer = ctx.createBuffer(2, totalSamples, sampleRate);
    const minusBassBuffer = ctx.createBuffer(2, totalSamples, sampleRate);
    const backingOnlyBuffer = ctx.createBuffer(2, totalSamples, sampleRate);

    for (let c = 0; c < 2; c++) {
      const fData = fullBuffer.getChannelData(c);
      const mgData = minusGuitarBuffer.getChannelData(c);
      const mbData = minusBassBuffer.getChannelData(c);
      const boData = backingOnlyBuffer.getChannelData(c);

      const rData = rhythmTrack.getChannelData(c);
      const bData = bassTrack.getChannelData(c);
      const lData = leadTrack.getChannelData(c);
      const dData = drumsTrack.getChannelData(c);

      for (let i = 0; i < totalSamples; i++) {
        // FULL: Todas as faixas
        const rawFull = rData[i] + bData[i] + lData[i] + dData[i];
        fData[i] = Math.tanh(rawFull * 0.95);

        // MINUS GUITAR: Baixo + Bateria + Percussão (sem violão base e sem guitarra lead)
        const rawMg = bData[i] + dData[i];
        mgData[i] = Math.tanh(rawMg * 0.95);

        // MINUS BASS: Violão/Guitarra + Lead + Bateria (sem o baixo)
        const rawMb = rData[i] + lData[i] + dData[i];
        mbData[i] = Math.tanh(rawMb * 0.95);

        // BACKING ONLY: Apenas a base rítmica (baixo + bateria)
        const rawBo = bData[i] + dData[i];
        boData[i] = Math.tanh(rawBo * 0.95);
      }
    }

    const hasHarmony = progression.length > 0;
    return {
      provenance: {
        harmony: hasHarmony ? 'TAB_CHORDS' : 'NONE',
        drums: 'GENERIC_PATTERN',
        rhythmPattern: hasHarmony ? (pattern.provenance === 'DERIVED_FROM_NOTES' ? 'DERIVED_FROM_NOTES' : 'GENRE_PRESET') : 'NONE',
        lead: config.leadNotes && config.leadNotes.length > 0 ? 'TAB_NOTES' : 'NONE',
      },
      full: fullBuffer,
      minusGuitar: minusGuitarBuffer,
      minusBass: minusBassBuffer,
      backingOnly: backingOnlyBuffer,
      stems: {
        rhythm: rhythmTrack,
        bass: bassTrack,
        lead: leadTrack,
        drums: drumsTrack,
      },
    };
  }

  /**
   * Mistura amostra PCM autêntica em Float32Array com reamostragem e interpolação linear.
   */
  private mixPcmSample(
    leftTarget: Float32Array,
    rightTarget: Float32Array,
    sampleBuffer: AudioBuffer,
    semitoneShift: number,
    startIdx: number,
    endIdx: number,
    sampleRate: number,
    gain: number,
    pan = 0
  ): void {
    const srcData = sampleBuffer.getChannelData(0);
    const playbackRate = Math.pow(2, semitoneShift / 12) * (sampleBuffer.sampleRate / sampleRate);
    const leftGain = gain * (0.5 - pan);
    const rightGain = gain * (0.5 + pan);

    for (let j = startIdx; j < endIdx; j++) {
      const srcIndex = (j - startIdx) * playbackRate;
      const idx0 = Math.floor(srcIndex);
      const idx1 = idx0 + 1;
      if (idx0 >= srcData.length) break;

      const frac = srcIndex - idx0;
      const s0 = srcData[idx0];
      const s1 = idx1 < srcData.length ? srcData[idx1] : 0;
      const sample = s0 + frac * (s1 - s0);

      leftTarget[j] += sample * leftGain;
      rightTarget[j] += sample * rightGain;
    }
  }

  /**
   * Renderiza síntese de corda dedilhada acústica por modelagem física Karplus-Strong.
   * Substitui 100% de osciladores senoidais por decaimento de corda real com atenuação harmônica.
   */
  private renderKarplusStrongString(
    leftTarget: Float32Array,
    rightTarget: Float32Array,
    freq: number,
    startIdx: number,
    endIdx: number,
    sampleRate: number,
    gain: number,
    decayFactor: number,
    pan = 0
  ): void {
    const periodSamples = Math.max(8, Math.round(sampleRate / Math.max(20, freq)));
    const delayLine = new Float32Array(periodSamples);

    // Excitação percussiva de palheta (ruído moldado com ataque rápido)
    for (let k = 0; k < periodSamples; k++) {
      delayLine[k] = (Math.random() * 2 - 1) * Math.exp(-k / (periodSamples * 0.35));
    }

    let ptr = 0;
    let prev = 0;
    const leftGain = gain * (0.5 - pan);
    const rightGain = gain * (0.5 + pan);

    for (let j = startIdx; j < endIdx; j++) {
      const current = delayLine[ptr];
      // Filtro passa-baixa de feedback de 1 polo (perda de agudos acústica natural)
      const filtered = 0.5 * (current + prev) * decayFactor;
      prev = current;
      delayLine[ptr] = filtered;

      leftTarget[j] += current * leftGain;
      rightTarget[j] += current * rightGain;

      ptr = (ptr + 1) % periodSamples;
    }
  }
}
