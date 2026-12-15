// src/engine/universalMusicEngine.ts
// OnTabs 2.2 Universal Music Engine
// Motor Universal de Inteligência Musical, Fidelidade Harmônica e Perfil Canônico
//
// Princípios Inegociáveis (Mandato 2.2):
// 1. Zero-Hardcode: Nenhum if(title.includes(...)) para dedução harmônica ou rítmica.
// 2. Extração Universal: Qualquer música da biblioteca (e futuras importações) tem sua
//    harmonia, levada rítmica, afinação e notas normalizadas a partir de dados canônicos.
// 3. Resolução Dinâmica de Acordes: Geração exata de frequências acústicas e alturas MIDI
//    para qualquer cifra do repertório universal (ex: Fmaj7, Gb7(b5), F#m7, E9, Bb/Ab, etc.).
// 4. Integração com Arranjos Multi-Track e Estúdio de Prática.

import { Tab, Song } from '@/types/domain';
import { parseTuningToMidi } from './tunings';
import { identifyChordsFromNotes } from './chordsFromNotes';

export interface UniversalChordDefinition {
  name: string;
  root: string;
  quality: string;
  bassNote?: string;
  timestamp: number;
  frets?: (number | string)[];
  frequencies: number[];
  midiNotes: number[];
}

export interface UniversalRhythmDefinition {
  name: string;
  timeSignature: string;
  bpm: number;
  strumPattern: string[];
  description?: string;
}

export interface UniversalLeadNote {
  timestamp: number;
  midiPitch: number;
  durationSeconds: number;
  lane: number;
  fret?: number;
  stringNumber?: number;
}

export interface UniversalSongProfile {
  songId: string;
  title: string;
  artist: string;
  durationSeconds: number;
  bpm: number;
  songKey: string;
  tuning: string[];
  instrument: string;
  isBass: boolean;
  isBass5: boolean;
  rhythm: UniversalRhythmDefinition;
  chords: UniversalChordDefinition[];
  leadNotes: UniversalLeadNote[];
}

// Mapeamento de classes de notas cromáticas (0 = C a 11 = B)
const PITCH_CLASS_MAP: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1,
  D: 2, 'D#': 3, Eb: 3,
  E: 4,
  F: 5, 'F#': 6, Gb: 6,
  G: 7, 'G#': 8, Ab: 8,
  A: 9, 'A#': 10, Bb: 10,
  B: 11,
};

// Intervalos em semitons para cada qualidade harmônica
const CHORD_QUALITY_INTERVALS: Record<string, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  m7: [0, 3, 7, 10],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  '7(b5)': [0, 4, 6, 10],
  '7b5': [0, 4, 6, 10],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '7sus4': [0, 5, 7, 10],
  '5': [0, 7],
  '6': [0, 4, 7, 9],
  min6: [0, 3, 7, 9],
  m6: [0, 3, 7, 9],
  '9': [0, 4, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  min9: [0, 3, 7, 10, 14],
  m9: [0, 3, 7, 10, 14],
  add9: [0, 4, 7, 14],
};

// Progressões diatônicas por tonalidade para fallback elegante (Zero-Hardcode)
const DIATONIC_MAJOR_PROGRESSIONS: Record<string, string[]> = {
  C: ['C', 'Am', 'F', 'G'],
  D: ['D', 'A', 'Bm', 'G'],
  E: ['E', 'B', 'C#m', 'A'],
  F: ['F', 'C', 'Dm', 'Bb'],
  G: ['G', 'Em', 'C', 'D'],
  A: ['A', 'E', 'F#m', 'D'],
  B: ['B', 'F#', 'G#m', 'E'],
  Bb: ['Bb', 'F', 'Gm', 'Eb'],
  Eb: ['Eb', 'Bb', 'Cm', 'Ab'],
  Ab: ['Ab', 'Eb', 'Fm', 'Db'],
  Db: ['Db', 'Ab', 'Bbm', 'Gb'],
  Gb: ['Gb', 'Db', 'Ebm', 'B'],
};

const DIATONIC_MINOR_PROGRESSIONS: Record<string, string[]> = {
  Am: ['Am', 'F', 'C', 'G'],
  Bm: ['Bm', 'G', 'D', 'A'],
  Cm: ['Cm', 'Ab', 'Eb', 'Bb'],
  Dm: ['Dm', 'Bb', 'F', 'C'],
  Em: ['Em', 'C', 'G', 'D'],
  Fm: ['Fm', 'Db', 'Ab', 'Eb'],
  Gm: ['Gm', 'Eb', 'Bb', 'F'],
  'F#m': ['F#m', 'D', 'A', 'E'],
  'C#m': ['C#m', 'A', 'E', 'B'],
  'G#m': ['G#m', 'E', 'B', 'F#'],
  Ebm: ['Ebm', 'B', 'Gb', 'Db'],
  Bbm: ['Bbm', 'Gb', 'Db', 'Ab'],
};

export class UniversalMusicEngine {
  private static instance: UniversalMusicEngine | null = null;

  private constructor() {}

  static getInstance(): UniversalMusicEngine {
    if (!UniversalMusicEngine.instance) {
      UniversalMusicEngine.instance = new UniversalMusicEngine();
    }
    return UniversalMusicEngine.instance;
  }

  /**
   * Converte altura MIDI (0-127) em frequência acústica Hertz.
   */
  midiToFrequency(midi: number): number {
    return Number((440 * Math.pow(2, (midi - 69) / 12)).toFixed(2));
  }

  /**
   * Decompõe qualquer nome de acorde (ex: 'Fmaj7', 'Bb/Ab', 'Gb7(b5)', 'F#m7', 'C#dim')
   * em nota fundamental, baixo alternativo (slash) e qualidade harmônica.
   */
  parseChordName(chordName: string): { root: string; quality: string; bassNote?: string } {
    const raw = (chordName || 'C').trim();

    // Separa baixo alternativo se existir barra (ex: Bb/Ab -> root Bb, bass Ab)
    let mainPart = raw;
    let bassNote: string | undefined;
    if (raw.includes('/')) {
      const parts = raw.split('/');
      mainPart = parts[0];
      bassNote = parts[1];
    }

    // Extrai fundamental (ex: F#, Gb, Bb, C, etc.)
    const rootMatch = mainPart.match(/^([A-G][#b]?)(.*)$/);
    if (!rootMatch) {
      return { root: 'C', quality: 'maj' };
    }

    const root = rootMatch[1];
    let quality = rootMatch[2] || 'maj';

    // Normaliza variações comuns de grafia
    if (quality === '' || quality === 'M') quality = 'maj';
    else if (quality === '-' || quality === 'min') quality = 'min';
    else if (quality === '7M' || quality === 'Δ') quality = 'maj7';
    else if (quality === 'm7+' || quality === 'min7') quality = 'min7';
    else if (quality === '°' || quality === 'o') quality = 'dim';
    else if (quality === 'ø') quality = 'm7b5';

    return { root, quality, bassNote };
  }

  /**
   * Resolve as frequências e alturas MIDI canônicas para qualquer acorde.
   * Totalmente dinâmico e universal — sem listas restritas de acordes.
   */
  resolveChordPitches(chordName: string): { frequencies: number[]; midiNotes: number[] } {
    const parsed = this.parseChordName(chordName);
    const rootPitchClass = PITCH_CLASS_MAP[parsed.root] ?? 0;

    // Base de oitava harmônica de violão/guitarra (C3 = 48 a B3 = 59)
    const baseOctaveMidi = 48 + rootPitchClass; // Registro confortável para acordes

    // Encontra intervalos da qualidade
    let intervals = CHORD_QUALITY_INTERVALS[parsed.quality];
    if (!intervals) {
      // Busca parcial aproximada inteligente
      if (parsed.quality.includes('maj7')) intervals = CHORD_QUALITY_INTERVALS.maj7;
      else if (parsed.quality.includes('m7b5') || parsed.quality.includes('7(b5)')) intervals = CHORD_QUALITY_INTERVALS.m7b5;
      else if (parsed.quality.includes('m7') || parsed.quality.includes('min7')) intervals = CHORD_QUALITY_INTERVALS.min7;
      else if (parsed.quality.includes('7')) intervals = CHORD_QUALITY_INTERVALS['7'];
      else if (parsed.quality.startsWith('m') || parsed.quality.includes('min')) intervals = CHORD_QUALITY_INTERVALS.min;
      else if (parsed.quality.includes('sus4')) intervals = CHORD_QUALITY_INTERVALS.sus4;
      else if (parsed.quality.includes('dim')) intervals = CHORD_QUALITY_INTERVALS.dim;
      else intervals = CHORD_QUALITY_INTERVALS.maj;
    }

    const midiNotes: number[] = [];

    // Se houver baixo alternativo na barra, adiciona na oitava grave (24 a 47)
    if (parsed.bassNote && PITCH_CLASS_MAP[parsed.bassNote] !== undefined) {
      const bassPc = PITCH_CLASS_MAP[parsed.bassNote];
      const bassMidi = 36 + bassPc; // Oitava de baixo (ex: Ab2, G2, etc.)
      midiNotes.push(bassMidi);
    }

    // Adiciona as notas do voicing do acorde
    for (const semitone of intervals) {
      let noteMidi = baseOctaveMidi + semitone;
      // Garante tessitura musical equilibrada (não passar de MIDI 76 = E5)
      while (noteMidi > 76) noteMidi -= 12;
      midiNotes.push(noteMidi);
    }

    // Ordena alturas
    midiNotes.sort((a, b) => a - b);

    // Converte para frequências Hz
    const frequencies = midiNotes.map(m => this.midiToFrequency(m));

    return { frequencies, midiNotes };
  }

  /**
   * Resolve a progressão harmônica de qualquer música a partir de seus dados canônicos.
   * Se a música já tiver acordes anotados na tab, utiliza-os com precisão de timestamp.
   * Se não tiver acordes (ex: faixas demo), deriva progressão diatônica de sua tonalidade.
   */
  resolveHarmonicProgressionForSong(
    songKey: string,
    tabChords?: Array<{ name: string; timestamp: number; frets?: (number | string)[] }>
  ): UniversalChordDefinition[] {
    // 1. Se houver acordes canônicos na tablatura
    if (tabChords && tabChords.length > 0) {
      return tabChords.map((c) => {
        const parsed = this.parseChordName(c.name);
        const resolved = this.resolveChordPitches(c.name);
        return {
          name: c.name,
          root: parsed.root,
          quality: parsed.quality,
          bassNote: parsed.bassNote,
          timestamp: c.timestamp,
          frets: c.frets,
          frequencies: resolved.frequencies,
          midiNotes: resolved.midiNotes,
        };
      });
    }

    // 2. Fallback harmônico diatônico pela tonalidade (Zero Hardcode de título!)
    const cleanKey = (songKey || 'C').trim();
    let chordsInKey: string[] | undefined;

    if (cleanKey.endsWith('m')) {
      chordsInKey = DIATONIC_MINOR_PROGRESSIONS[cleanKey] || DIATONIC_MINOR_PROGRESSIONS['Am'];
    } else {
      chordsInKey = DIATONIC_MAJOR_PROGRESSIONS[cleanKey] || DIATONIC_MAJOR_PROGRESSIONS['C'];
    }

    return chordsInKey.map((chordName, idx) => {
      const parsed = this.parseChordName(chordName);
      const resolved = this.resolveChordPitches(chordName);
      return {
        name: chordName,
        root: parsed.root,
        quality: parsed.quality,
        bassNote: parsed.bassNote,
        timestamp: idx * 4, // 1 compasso por acorde
        frequencies: resolved.frequencies,
        midiNotes: resolved.midiNotes,
      };
    });
  }

  /**
   * Extrai e normaliza o perfil canônico completo de qualquer música e tablatura.
   */
  extractSongProfile(song: Song, tab?: Tab | null): UniversalSongProfile {
    const inst = (song.instrument || tab?.instrument || 'guitar').toLowerCase();
    const isBass = inst.includes('bass') || inst.includes('baixo');
    const isBass5 = inst.includes('5');

    const durationSeconds = song.durationSeconds || tab?.durationSeconds || 120;
    const bpm = tab?.bpm || song.bpm || 120;
    const songKey = song.songKey || tab?.key || 'C';

    // Afinação
    let tuning = tab?.tuning || song.tuning;
    if (!tuning || tuning.length === 0) {
      if (isBass5) tuning = ['B0', 'E1', 'A1', 'D2', 'G2'];
      else if (isBass) tuning = ['E1', 'A1', 'D2', 'G2'];
      else tuning = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];
    }

    // Ritmo
    const rhythmDef: UniversalRhythmDefinition = {
      name: tab?.rhythm?.name || 'Levada não identificada', // D011: antes um nome inventado ('Levada Rítmica Canônica')
      timeSignature: tab?.rhythm?.timeSignature || '4/4',
      bpm: tab?.rhythm?.bpm || bpm,
      strumPattern: tab?.rhythm?.strumPattern || ['↓', '·', '↑', '·', '↓', '·', '↑', '·'],
      description: tab?.rhythm?.description,
    };

    // Harmonia Universal
    // D011: sem acordes na tab, antes entrava uma progressão diatônica INVENTADA pela tonalidade (um acorde a cada
    // 4 s), mostrada no Play como "Acorde: Em". Agora só acordes da tab ou lidos das notas dela; senão, nenhum.
    let sourceChords = tab?.chords && tab.chords.length > 0 ? tab.chords : undefined;
    if (!sourceChords && tab?.notes && tab.notes.length > 0) {
      const midi = parseTuningToMidi(tuning);
      if (midi.every((m) => Number.isFinite(m))) {
        const found = identifyChordsFromNotes(tab.notes, midi, { bpm });
        if (found.length) sourceChords = found as unknown as NonNullable<typeof tab.chords>;
      }
    }
    const chords = sourceChords ? this.resolveHarmonicProgressionForSong(songKey, sourceChords) : [];

    // Notas Melódicas / Lead
    const leadNotes: UniversalLeadNote[] = [];
    if (tab?.notes && tab.notes.length > 0) {
      for (const n of tab.notes) {
        const fret = n.fret ?? 0;
        const stringNumber = n.stringNumber ?? (n.strings?.[0] ?? 1);
        const midiPitch = this.calculateMidiFromFret(stringNumber, fret, isBass, isBass5);
        const durationSec = n.sustainMs ? n.sustainMs / 1000 : (n.duration || 0.4);
        const lane = ((stringNumber - 1) % 5 + 5) % 5;

        leadNotes.push({
          timestamp: n.timestamp,
          midiPitch,
          durationSeconds: durationSec,
          lane,
          fret,
          stringNumber,
        });
      }
    }

    return {
      songId: song.id,
      title: song.title,
      artist: song.artist,
      durationSeconds,
      bpm,
      songKey,
      tuning,
      instrument: inst,
      isBass,
      isBass5,
      rhythm: rhythmDef,
      chords,
      leadNotes,
    };
  }

  /**
   * Calcula a altura MIDI real a partir do número da corda e casa no traste.
   */
  calculateMidiFromFret(stringNumber: number, fret: number, isBass = false, isBass5 = false): number {
    if (isBass5) {
      const bass5Bases = [43, 38, 33, 28, 23]; // G2, D2, A1, E1, B0 (30.87 Hz)
      const base = bass5Bases[stringNumber - 1] ?? 28;
      return base + fret;
    }
    if (isBass) {
      const bassBases = [43, 38, 33, 28]; // G2, D2, A1, E1
      const base = bassBases[stringNumber - 1] ?? 28;
      return base + fret;
    }
    const guitarBases = [64, 59, 55, 50, 45, 40]; // E4, B3, G3, D3, A2, E2
    const base = guitarBases[stringNumber - 1] ?? 50;
    return base + fret;
  }
}
