// src/types/domain.ts
// Modelos de dados centrais do OnTabs. O módulo Play consome um GameChart
// (ver src/features/play/types.ts) derivado de uma Tab — este é o modelo
// "fonte", que a futura conversão de música vai popular.

export type Instrument =
  | 'guitar'
  | 'rhythm_guitar'
  | 'lead_guitar'
  | 'acoustic_guitar'
  | 'bass'
  | 'drums'
  | 'saxophone'
  | 'alto_sax'
  | 'tenor_sax'
  | 'ukulele'
  | 'piano'
  | 'keyboard'
  | 'vocals';

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert' | 'beginner' | 'intermediate' | 'advanced';

export type MusicalProvenance = 'OBSERVED' | 'INFERRED' | 'USER_CONFIRMED' | 'REFERENCE_DERIVED' | 'UNKNOWN';

export type PartRelationship =
  | 'UNISON'
  | 'OCTAVE_DOUBLING'
  | 'HARMONIZED'
  | 'RHYTHMIC_COMPLEMENT'
  | 'INDEPENDENT_LINES'
  | 'HARMONIC_SUPPORT'
  | 'TEXTURAL_LAYER'
  | 'POSSIBLE_DOUBLING'
  | 'UNKNOWN_RELATION';

export type FunctionalRole =
  | 'lead'
  | 'rhythm'
  | 'riff'
  | 'harmonic_support'
  | 'textural'
  | 'sustained'
  | 'arpeggio'
  | 'vocal_response'
  | 'groove'
  | 'percussive'
  | 'unassigned';

export interface TabChordEvent {
  name: string;
  timestamp: number;
  duration?: number;
  frets?: (number | 'x')[]; // cordas 6 a 1 (E A D G B E)
  baseFret?: number;
  fingers?: (number | 0)[];
}

export interface TabRhythmInfo {
  name: string;           // ex: "Batida Bossa Nova Sincopada", "Rock Riff 4/4", "Neo-Soul Groove"
  timeSignature: string;  // "4/4", "2/4", etc.
  bpm: number;
  strumPattern: string[]; // ["↓", "·", "↑", "·", "↓", "↑", "↓", "·"]
  description: string;    // Instrução pedagógica de execução da levada
}

export interface TabSection {
  id: string;
  name: 'intro' | 'verse' | 'chorus' | 'solo' | 'bridge' | 'outro' | string;
  startTime: number; // segundos
  endTime: number;
}

export type TabNoteTechnique =
  | 'normal'
  | 'hammer'
  | 'pull'
  | 'slide'
  | 'bend'
  | 'palm_mute'
  | 'vibrato'
  | 'harmonic';

export interface TabNoteEvent {
  timestamp: number;
  strings?: number[]; // cordas tocadas simultaneamente
  sustainMs?: number;
  stringNumber?: number; // corda individual (1-6)
  fret?: number; // traste/casa
  duration?: number; // duracao em segundos
  technique?: TabNoteTechnique; // técnica expressiva
  bendValue?: number; // ex: 0.5 (meio tom), 1.0 (tom inteiro)
  isRest?: boolean; // pausa musical
  velocity?: number; // 0-127
}

export interface Tab {
  id: string;
  songId?: string;
  title: string;
  artist: string;
  instrument: Instrument;
  tuning: string[]; // ex: ['E','A','D','G','B','E']
  key?: string; // ex: 'G', 'Em', 'A'
  bpm: number;
  durationSeconds: number;
  difficulty: Difficulty;
  sections: TabSection[];
  notes: TabNoteEvent[];
  chords?: TabChordEvent[];
  /** D011: como a tab convertida foi obtida (limites da transcrição) */
  analysis?: { method: string; polyphonicSegments: number; chordsFromAudio: number; bpmEstimated: boolean; keyEstimated: boolean };
  rhythm?: TabRhythmInfo;
  createdAt: string;
  updatedAt: string;
  source: 'upload' | 'youtube' | 'spotify' | 'manual';
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  album?: string;
  releaseYear?: number;
  isrc?: string;
  durationSeconds: number;
  audioUrl?: string;       // presente quando já processado
  coverUrl?: string;
  status: 'pending' | 'processing' | 'ready' | 'error';
  tabId?: string;           // referência à Tab gerada, quando existir
  bpm?: number;
  key?: string;
  songKey?: string;
  tuning?: string[];
  instrument?: Instrument;
  officialReferenceUrl?: string;
  officialPlaybackUrl?: string;
  canonicalArrangementId?: string;
  difficulty?: Difficulty;
}

export interface UserSettings {
  keyBindings: string[];   // teclas por lane
  audioVolume: number;     // 0-1
  reducedMotion: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role?: 'user' | 'admin' | 'owner';
  settings: UserSettings;
}
