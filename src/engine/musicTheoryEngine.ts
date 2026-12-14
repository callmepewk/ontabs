// src/engine/musicTheoryEngine.ts
// Motor Completo de Teoria Musical, Campo Harmônico, Frequências e Voicings

import {
  CHROMATIC_SHARPS,
  CHROMATIC_FLATS,
  pitchClassToChromaticIndex,
  midiToFrequency,
  midiToScientific,
} from './notes';
import { CHORD_TEMPLATES, ChordQuality } from './chords';

export type ScaleModeId =
  | 'major'
  | 'natural_minor'
  | 'harmonic_minor'
  | 'melodic_minor'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'locrian'
  | 'pentatonic_major'
  | 'pentatonic_minor'
  | 'blues';

export const SCALE_INTERVALS: Record<ScaleModeId, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  natural_minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
  melodic_minor: [0, 2, 3, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  pentatonic_major: [0, 2, 4, 7, 9],
  pentatonic_minor: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
};

export interface HarmonicFieldDegree {
  degree: string;
  degreeIndex: number;
  root: string;
  triadSymbol: string;
  seventhSymbol: string;
  triadNotes: string[];
  seventhNotes: string[];
  harmonicFunction: 'Tonic' | 'Subdominant' | 'Dominant';
  availableTensions: string[];
}

export interface HarmonicFieldResult {
  key: string;
  mode: ScaleModeId;
  scaleNotes: string[];
  degrees: HarmonicFieldDegree[];
  commonCadences: Array<{ name: string; degrees: string[]; chords: string[] }>;
}

export interface VoicingNoteFrequency {
  noteName: string;
  scientific: string;
  midi: number;
  fundamentalHz: number;
  harmonicsHz: number[];
  intervalFromRootSemitones: number;
  centsFromRoot: number;
}

export interface ChordFrequencyAnalysis {
  symbol: string;
  root: string;
  quality: string;
  inversion: number;
  a4ReferenceHz: number;
  notes: VoicingNoteFrequency[];
  pianoMidiNotes: number[];
}

const ROMAN_DEGREES = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

export function generateScaleNotes(root: string, mode: ScaleModeId, preferFlats = false): string[] {
  const rootIdx = pitchClassToChromaticIndex(root);
  if (rootIdx < 0) return [];
  const table = preferFlats ? CHROMATIC_FLATS : CHROMATIC_SHARPS;
  return SCALE_INTERVALS[mode].map((interval) => table[(rootIdx + interval) % 12]);
}

function classifyTriadAndSeventh(intervals: number[]): {
  triadSuffix: string;
  seventhSuffix: string;
} {
  const third = intervals[1];
  const fifth = intervals[2];
  const seventh = intervals[3];

  let triadSuffix = '';
  if (third === 3 && fifth === 6) triadSuffix = 'dim';
  else if (third === 3 && fifth === 7) triadSuffix = 'm';
  else if (third === 4 && fifth === 8) triadSuffix = 'aug';

  let seventhSuffix = '7';
  if (triadSuffix === '' && seventh === 11) seventhSuffix = 'maj7';
  else if (triadSuffix === '' && seventh === 10) seventhSuffix = '7';
  else if (triadSuffix === 'm' && seventh === 10) seventhSuffix = 'm7';
  else if (triadSuffix === 'm' && seventh === 11) seventhSuffix = 'm(maj7)';
  else if (triadSuffix === 'dim' && seventh === 10) seventhSuffix = 'm7b5';
  else if (triadSuffix === 'dim' && seventh === 9) seventhSuffix = 'dim7';
  else if (triadSuffix === 'aug' && seventh === 11) seventhSuffix = 'maj7#5';

  return { triadSuffix, seventhSuffix };
}

export function buildHarmonicField(
  root: string,
  mode: ScaleModeId = 'major',
  preferFlats = false
): HarmonicFieldResult {
  const intervals = SCALE_INTERVALS[mode];
  const scaleNotes = generateScaleNotes(root, mode, preferFlats);
  if (intervals.length < 7 || scaleNotes.length < 7) {
    return {
      key: root,
      mode,
      scaleNotes,
      degrees: [],
      commonCadences: [],
    };
  }

  const rootIdx = pitchClassToChromaticIndex(root);
  const degrees: HarmonicFieldDegree[] = [];

  for (let i = 0; i < 7; i++) {
    const degRoot = scaleNotes[i];
    const degRootSemitone = intervals[i];
    const chordStepIndices = [0, 2, 4, 6].map((offset) => (i + offset) % 7);
    const chordIntervals = chordStepIndices.map((idx) => (intervals[idx] - degRootSemitone + 12) % 12);
    const { triadSuffix, seventhSuffix } = classifyTriadAndSeventh(chordIntervals);

    const triadNotes = chordStepIndices.slice(0, 3).map((idx) => scaleNotes[idx]);
    const seventhNotes = chordStepIndices.map((idx) => scaleNotes[idx]);

    const harmonicFunction: HarmonicFieldDegree['harmonicFunction'] =
      i === 0 || i === 2 || i === 5
        ? 'Tonic'
        : i === 1 || i === 3
          ? 'Subdominant'
          : 'Dominant';

    const romanBase = triadSuffix.startsWith('m') || triadSuffix === 'dim'
      ? ROMAN_DEGREES[i].toLowerCase()
      : ROMAN_DEGREES[i];
    const degreeLabel = triadSuffix === 'dim' ? `${romanBase}°` : romanBase;

    const ninthIdx = (i + 1) % 7;
    const eleventhIdx = (i + 3) % 7;
    const thirteenthIdx = (i + 5) % 7;
    const table = preferFlats ? CHROMATIC_FLATS : CHROMATIC_SHARPS;
    const availableTensions = [
      `9 (${table[(rootIdx + intervals[ninthIdx]) % 12]})`,
      `11 (${table[(rootIdx + intervals[eleventhIdx]) % 12]})`,
      `13 (${table[(rootIdx + intervals[thirteenthIdx]) % 12]})`,
    ];

    degrees.push({
      degree: degreeLabel,
      degreeIndex: i + 1,
      root: degRoot,
      triadSymbol: `${degRoot}${triadSuffix}`,
      seventhSymbol: `${degRoot}${seventhSuffix}`,
      triadNotes,
      seventhNotes,
      harmonicFunction,
      availableTensions,
    });
  }

  const commonCadences = [
    {
      name: 'Authentic Cadence (V - I)',
      degrees: [degrees[4].degree, degrees[0].degree],
      chords: [degrees[4].seventhSymbol, degrees[0].seventhSymbol],
    },
    {
      name: 'II - V - I Progression',
      degrees: [degrees[1].degree, degrees[4].degree, degrees[0].degree],
      chords: [degrees[1].seventhSymbol, degrees[4].seventhSymbol, degrees[0].seventhSymbol],
    },
    {
      name: 'Plagal Cadence (IV - I)',
      degrees: [degrees[3].degree, degrees[0].degree],
      chords: [degrees[3].seventhSymbol, degrees[0].seventhSymbol],
    },
  ];

  return {
    key: root,
    mode,
    scaleNotes,
    degrees,
    commonCadences,
  };
}

export function constructChordFromIntervals(
  root: string,
  quality: ChordQuality | string,
  customIntervals?: number[],
  inversion = 0,
  octave = 4,
  a4ReferenceHz = 440,
  preferFlats = false
): ChordFrequencyAnalysis {
  const rootIdx = pitchClassToChromaticIndex(root);
  const template = (CHORD_TEMPLATES as Record<string, { suffix: string; intervals: number[] }>)[quality];
  const baseIntervals = customIntervals && customIntervals.length > 0
    ? [...customIntervals]
    : template
      ? [...template.intervals]
      : [0, 4, 7];

  const suffix = template ? template.suffix : quality;
  const clampedInv = Math.max(0, Math.min(inversion, Math.max(0, baseIntervals.length - 1)));
  const voicedIntervals = baseIntervals.map((iv, idx) => (idx < clampedInv ? iv + 12 : iv));
  voicedIntervals.sort((a, b) => a - b);

  const baseMidi = (octave + 1) * 12 + (rootIdx >= 0 ? rootIdx : 0);
  const table = preferFlats ? CHROMATIC_FLATS : CHROMATIC_SHARPS;
  const rootMidi = baseMidi + voicedIntervals[0];

  const notes: VoicingNoteFrequency[] = voicedIntervals.map((iv) => {
    const midi = baseMidi + iv;
    const fundamentalHz = Number(midiToFrequency(midi, a4ReferenceHz).toFixed(3));
    const harmonicsHz = [1, 2, 3, 4, 5].map((h) => Number((fundamentalHz * h).toFixed(3)));
    const intervalFromRoot = midi - rootMidi;
    return {
      noteName: table[midi % 12],
      scientific: midiToScientific(midi),
      midi,
      fundamentalHz,
      harmonicsHz,
      intervalFromRootSemitones: intervalFromRoot,
      centsFromRoot: intervalFromRoot * 100,
    };
  });

  const bassNote = notes[0]?.noteName || root;
  const symbol = clampedInv > 0 ? `${root}${suffix}/${bassNote}` : `${root}${suffix}`;

  return {
    symbol,
    root,
    quality: String(quality),
    inversion: clampedInv,
    a4ReferenceHz,
    notes,
    pianoMidiNotes: notes.map((n) => n.midi),
  };
}
