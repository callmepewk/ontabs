// src/engine/soundfontBank.ts
// OnTabs 2.0 Studio SoundFont Sample Engine (FluidR3 GM Open Sound Bank)
//
// Carregamento e decodificação em tempo real de amostras gravadas em estúdio de
// instrumentos acústicos e elétricos legítimos (violão, guitarra, baixo e contrabaixo).
//
// Características:
// - Gravações reais de notas de corda soltas e presas.
// - Amostragem PCM em 44.1 kHz / 16-bit com resposta dinâmica natural.
// - Interpolação de afinação de alta precisão (pitch shift) para notas intermediárias.
// - Respeita o princípio "Music is Not MIDI": substitui osciladores sintéticos por áudio instrumental real.

export type SoundFontInstrumentName =
  | 'acoustic_guitar_nylon'
  | 'acoustic_guitar_steel'
  | 'electric_guitar_clean'
  | 'distortion_guitar'
  | 'overdriven_guitar'
  | 'electric_bass_finger'
  | 'acoustic_bass';

export interface SoundFontNoteSample {
  note: string; // Ex: "E2", "A2", "D3"
  midi: number;
  buffer: AudioBuffer;
}

const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export function midiToNoteName(midi: number): string {
  const noteIndex = midi % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[noteIndex]}${octave}`;
}

export function noteNameToMidi(name: string): number {
  const match = name.match(/^([A-G][b#]?)(-?[0-9])$/);
  if (!match) return 60; // C4 default
  const note = match[1];
  const octave = parseInt(match[2], 10);
  let noteIndex = NOTE_NAMES.indexOf(note);
  if (noteIndex === -1) {
    if (note === 'C#') noteIndex = 1;
    else if (note === 'D#') noteIndex = 3;
    else if (note === 'F#') noteIndex = 6;
    else if (note === 'G#') noteIndex = 8;
    else if (note === 'A#') noteIndex = 10;
  }
  return (octave + 1) * 12 + noteIndex;
}

export class SoundFontBank {
  private static instance: SoundFontBank | null = null;
  private ctx: AudioContext | null = null;
  private loadedInstruments: Map<string, Map<number, AudioBuffer>> = new Map();
  private loadingPromises: Map<string, Promise<boolean>> = new Map();

  private constructor() {}

  static getInstance(): SoundFontBank {
    if (!SoundFontBank.instance) {
      SoundFontBank.instance = new SoundFontBank();
    }
    return SoundFontBank.instance;
  }

  setAudioContext(ctx: AudioContext): void {
    this.ctx = ctx;
  }

  getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  isInstrumentLoaded(name: SoundFontInstrumentName): boolean {
    return this.loadedInstruments.has(name) && (this.loadedInstruments.get(name)?.size || 0) > 0;
  }

  /**
   * Carrega e decodifica as amostras PCM reais do SoundFont local (/soundfonts/*.js).
   */
  async loadInstrument(name: SoundFontInstrumentName): Promise<boolean> {
    if (this.isInstrumentLoaded(name)) return true;
    if (this.loadingPromises.has(name)) return this.loadingPromises.get(name)!;

    const promise = (async () => {
      try {
        if (!this.ctx) {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            this.ctx = new AudioCtx();
          }
        }
        if (!this.ctx) return false;

        let text = '';
        if (typeof window === 'undefined') {
          // Ambiente Node.js / Vitest: lê direto do disco soberano
          const fs = await import('fs');
          const path = await import('path');
          const filePath = path.join(process.cwd(), 'public', 'soundfonts', `${name}.js`);
          if (fs.existsSync(filePath)) {
            text = fs.readFileSync(filePath, 'utf8');
          } else {
            return false;
          }
        } else {
          // Ambiente Navegador: busca no diretório público local
          const url = `/soundfonts/${name}.js`;
          const res = await fetch(url);
          if (!res.ok) {
            console.warn(`[SoundFontBank] Não foi possível carregar ${url}: ${res.status}`);
            return false;
          }
          text = await res.text();
        }

        // Extrai o dicionário base64 de amostras ("Note": "data:audio/mp3;base64,...")
        const regex = /"([A-G][b#]?[0-9])":\s*"data:audio\/mp3;base64,([^"]+)"/g;
        const noteMap = new Map<number, AudioBuffer>();

        const matches: Array<{ note: string; base64: string }> = [];
        let match;
        while ((match = regex.exec(text)) !== null) {
          matches.push({ note: match[1], base64: match[2] });
        }

        if (matches.length === 0) {
          console.warn(`[SoundFontBank] Nenhuma nota localizada em ${name}.js`);
          return false;
        }

        // Decodifica as amostras em paralelo com Promise.all para carregamento ultrarrápido (< 200ms)
        const decodePromises = matches.map(async (item) => {
          try {
            const midi = noteNameToMidi(item.note);
            // Foca na tessitura musical útil dos instrumentos de corda (midi 20 a 96)
            if (midi < 20 || midi > 96) return;
            const binary = atob(item.base64);
            const len = binary.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) {
              bytes[i] = binary.charCodeAt(i);
            }
            const audioBuf = await this.ctx!.decodeAudioData(bytes.buffer.slice(0));
            noteMap.set(midi, audioBuf);
          } catch {
            // Ignora amostra corrompida pontual
          }
        });
        await Promise.all(decodePromises);

        this.loadedInstruments.set(name, noteMap);
        return noteMap.size > 0;
      } catch (err) {
        console.error(`[SoundFontBank] Erro no carregamento de ${name}:`, err);
        return false;
      }
    })();

    this.loadingPromises.set(name, promise);
    return promise;
  }

  /**
   * Obtém o AudioBuffer PCM autêntico e o deslocamento de semitons para uma nota.
   */
  getSampleBuffer(
    instrument: SoundFontInstrumentName,
    midiPitch: number
  ): { buffer: AudioBuffer; semitoneShift: number } | null {
    const notes = this.loadedInstruments.get(instrument);
    if (!notes || notes.size === 0) return null;

    let closestMidi = -1;
    let minDiff = 999;
    for (const m of notes.keys()) {
      const diff = Math.abs(m - midiPitch);
      if (diff < minDiff) {
        minDiff = diff;
        closestMidi = m;
      }
    }

    if (closestMidi === -1) return null;
    const buffer = notes.get(closestMidi);
    if (!buffer) return null;

    return {
      buffer,
      semitoneShift: midiPitch - closestMidi,
    };
  }

  /**
   * Dispara a reprodução de uma nota usando a amostra PCM autêntica do instrumento.
   */
  playSample(
    instrument: SoundFontInstrumentName,
    midiPitch: number,
    velocity = 80,
    outputNode?: AudioNode
  ): { source: AudioBufferSourceNode; gain: GainNode } | null {
    if (!this.ctx) return null;
    const notes = this.loadedInstruments.get(instrument);
    if (!notes || notes.size === 0) return null;

    // Localiza a amostra gravada mais próxima para evitar distorção de interpolação
    let closestMidi = -1;
    let minDiff = 999;
    for (const m of notes.keys()) {
      const diff = Math.abs(m - midiPitch);
      if (diff < minDiff) {
        minDiff = diff;
        closestMidi = m;
      }
    }

    if (closestMidi === -1) return null;
    const buffer = notes.get(closestMidi);
    if (!buffer) return null;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    // Pitch shift caso a nota desejada seja diferente da amostra raiz gravada
    const semitoneShift = midiPitch - closestMidi;
    source.playbackRate.value = Math.pow(2, semitoneShift / 12);

    const gain = this.ctx.createGain();
    const velRatio = Math.max(0.1, Math.min(1.0, velocity / 100));
    // Ganho em Primeiro Plano (Guitar Hero Model - Volume 1.0 para destaque instrumental)
    gain.gain.setValueAtTime(1.0 * velRatio, this.ctx.currentTime);

    source.connect(gain);
    gain.connect(outputNode || this.ctx.destination);

    source.start(this.ctx.currentTime);
    return { source, gain };
  }
}
