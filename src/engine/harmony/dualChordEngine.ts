// src/engine/harmony/dualChordEngine.ts
// OnTabs Dual Chord Intelligence Engine powered by Tonal.js
// Fornece resolução harmônica em tempo real com visão dual:
// - Nível Completo (Modo Pro / Jazz / Músico Avançado): Cifras com extensões reais, tensões, notas alteradas e baixos invertidos.
// - Nível Simplificado (Modo Didático / Iniciante): Redução harmônica estrutural para tríades essenciais e shapes acessíveis.

import { Chord, Note } from 'tonal';

export interface DualChordResult {
  original: string;
  advanced: {
    symbol: string;
    root: string;
    type: string;
    notes: string[];
    intervals: string[];
    bassNote?: string;
  };
  simplified: {
    symbol: string;
    root: string;
    type: string;
    triadNotes: string[];
    fretboardShape?: string;
  };
  explanation: string;
  confidence: number;
}

/**
 * Simplifica um acorde avançado para sua tríade fundamental correspondente.
 * Ex: C#m7b5 -> C#m | Dmaj7 -> D | G7(b9) -> G7 | Bb/Ab -> Bb
 */
export function simplifyChordSymbol(chordName: string): { symbol: string; type: string } {
  if (!chordName || chordName.trim() === '') {
    return { symbol: 'C', type: 'major' };
  }

  const clean = chordName.trim();
  // Trata slash chords (ex: D/F# -> D com baixo em F#)
  const slashParts = clean.split('/');
  const baseChord = slashParts[0].trim();

  const chordInfo = Chord.get(baseChord);
  if (chordInfo.empty) {
    // Fallback heurístico para cifras não padronizadas
    const rootMatch = baseChord.match(/^([A-G][b#]?)/);
    const root = rootMatch ? rootMatch[1] : 'C';
    const isMinor = baseChord.includes('m') && !baseChord.includes('maj');
    const isDim = baseChord.includes('dim') || baseChord.includes('°');
    const isAug = baseChord.includes('aug') || baseChord.includes('+');

    if (isDim) return { symbol: `${root}dim`, type: 'diminished' };
    if (isAug) return { symbol: `${root}aug`, type: 'augmented' };
    if (isMinor) return { symbol: `${root}m`, type: 'minor' };
    return { symbol: root, type: 'major' };
  }

  const tonic = chordInfo.tonic || 'C';
  const quality = chordInfo.quality;

  if (quality === 'Minor') {
    return { symbol: `${tonic}m`, type: 'minor' };
  } else if (quality === 'Diminished') {
    return { symbol: `${tonic}dim`, type: 'diminished' };
  } else if (quality === 'Augmented') {
    return { symbol: `${tonic}aug`, type: 'augmented' };
  } else {
    // Acordes dominantes (ex: G7, G7#9, G7b9, G13) simplificam para acorde com 7ª dominante básica
    const isDominant7th = (baseChord.includes('7') || chordInfo.intervals.includes('7m')) &&
      !baseChord.includes('maj7') && !baseChord.includes('m7');
    if (isDominant7th) {
      return { symbol: `${tonic}7`, type: 'dominant seventh' };
    }
    return { symbol: tonic, type: 'major' };
  }
}

/**
 * Resolve a representação dual completa e simplificada de qualquer acorde do repertório.
 */
export function resolveDualChord(rawChord: string): DualChordResult {
  const clean = rawChord ? rawChord.trim() : 'C';
  const slashParts = clean.split('/');
  const baseChord = slashParts[0].trim();
  const bassNote = slashParts.length > 1 ? slashParts[1].trim() : undefined;

  const chordData = Chord.get(baseChord);
  const root = chordData.tonic || clean.match(/^([A-G][b#]?)/)?.[1] || 'C';

  // Visão Simplificada
  const simplified = simplifyChordSymbol(clean);
  const simplifiedChordData = Chord.get(simplified.symbol);
  const triadNotes = simplifiedChordData.notes.length > 0 ? simplifiedChordData.notes : [root];

  // Visão Avançada
  let advancedNotes = chordData.notes;
  if (advancedNotes.length === 0) {
    advancedNotes = triadNotes;
  }
  if (bassNote && !advancedNotes.includes(bassNote)) {
    advancedNotes = [bassNote, ...advancedNotes];
  }

  let explanation = `Acorde de ${root} ${chordData.quality || 'Maior'}`;
  if (chordData.type && chordData.type !== 'major') {
    explanation += ` com extensões (${chordData.type})`;
  }
  if (bassNote) {
    explanation += `, invertido com baixo na nota ${bassNote}`;
  }

  return {
    original: clean,
    advanced: {
      symbol: clean,
      root,
      type: chordData.type || 'major',
      notes: advancedNotes,
      intervals: chordData.intervals,
      bassNote,
    },
    simplified: {
      symbol: simplified.symbol,
      root,
      type: simplified.type,
      triadNotes,
    },
    explanation,
    confidence: chordData.empty ? 0.7 : 1.0,
  };
}

/**
 * Detecta o acorde mais provável a partir de um conjunto de notas MIDI ou nomes de notas.
 */
export function detectChordFromNotes(notes: (string | number)[]): DualChordResult {
  if (!notes || notes.length === 0) {
    return resolveDualChord('C');
  }

  const noteNames: string[] = notes.map((n) => {
    if (typeof n === 'number') {
      return Note.fromMidi(n);
    }
    return Note.simplify(n);
  });

  const detected = Chord.detect(noteNames);
  const primaryChord = detected.length > 0 ? detected[0] : noteNames[0];

  return resolveDualChord(primaryChord);
}
