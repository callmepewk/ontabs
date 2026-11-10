// src/engine/notation/alphaTexAdapter.ts
// Industrial-grade AlphaTex Adapter for AlphaTab (@coderline/alphatab)
// Converts OnTabs Canonical Tab domain models to standardized AlphaTex format

import { Tab, TabNoteEvent, TabChordEvent } from '@/types/domain';

export interface AlphaTexOptions {
  includeChords?: boolean;
  defaultBeatsPerBar?: number;
  subdivisions?: number;
}

/**
 * Mapeia técnicas expressivas do OnTabs para anotações do AlphaTex
 */
function formatTechnique(technique?: string, bendValue?: number): string {
  switch (technique) {
    case 'hammer':
    case 'pull':
      return '{h}';
    case 'slide':
      return '{sl}';
    case 'bend': {
      // No AlphaTab, unidades de bend são em 1/4 tons (2 = meio tom, 4 = tom inteiro):
      const quarterTones = bendValue ? Math.max(1, Math.round(bendValue * 4)) : 4;
      return `{b (0 ${quarterTones})}`;
    }
    case 'vibrato':
      return '{v}';
    case 'palm_mute':
      return '{pm}';
    case 'harmonic':
      return '{nh}';
    default:
      return '';
  }
}

/**
 * Converte duração em segundos para token de tempo do AlphaTex (:1, :2, :4, :8, :16, :32)
 */
function durationToToken(durationSec: number, beatSec: number): string {
  const beats = durationSec / beatSec;
  if (beats >= 3.5) return ':1';
  if (beats >= 1.75) return ':2';
  if (beats >= 0.75) return ':4';
  if (beats >= 0.35) return ':8';
  if (beats >= 0.18) return ':16';
  return ':32';
}

/**
 * Gera string de afinação (tuning) para o AlphaTex
 */
function getTuningDirective(instrument?: string, _tuning?: string[]): string {
  if (instrument === 'bass') {
    return '\\tuning g2 d2 a1 e1';
  }
  // Afinação padrão 6 cordas (Mi agudo a Mi grave em ordem decrescente de corda 1 a 6)
  return '\\tuning e4 b3 g3 d3 a2 e2';
}

/**
 * Converte um TabNoteEvent individual para token do AlphaTex
 */
function formatNoteEvent(note: TabNoteEvent, beatSec: number, associatedChord?: TabChordEvent): string {
  const durToken = durationToToken(note.duration || beatSec, beatSec);
  const tech = formatTechnique(note.technique, note.bendValue);

  if (note.isRest) {
    return `${durToken} r`;
  }

  const chordLabel = associatedChord ? `"${associatedChord.name}" ` : '';

  // Nota em múltiplas cordas simultâneas (acorde / dublagem)
  if (note.strings && note.strings.length > 1) {
    const noteStrings = note.strings.map((str, idx) => {
      const fret = (note as any).frets && (note as any).frets[idx] !== undefined ? (note as any).frets[idx] : (note.fret || 0);
      return `${fret}.${str}${tech}`;
    }).join(' ');
    return `${chordLabel}${durToken} (${noteStrings})`;
  }

  // Nota individual
  const str = note.stringNumber || (note.strings && note.strings[0]) || 1;
  const fret = note.fret !== undefined ? note.fret : 0;
  return `${chordLabel}${durToken} ${fret}.${str}${tech}`;
}

/**
 * Converte um Tab em código AlphaTex integral e renderizável
 */
export function tabToAlphaTex(tab: Tab, options: AlphaTexOptions = {}): string {
  const bpm = Math.max(20, Math.min(300, Math.round(tab.bpm || 120)));
  const beatsPerBar = options.defaultBeatsPerBar || 4;
  const beatSec = 60 / bpm;
  const barSec = beatsPerBar * beatSec;

  const title = (tab.title || 'Untitled').replace(/["\\]/g, '');
  const artist = (tab.artist || 'OnTabs').replace(/["\\]/g, '');
  const tuningDirective = getTuningDirective(tab.instrument, tab.tuning);

  const headerLines = [
    `\\title "${title}"`,
    `\\artist "${artist}"`,
    `\\tempo ${bpm}`,
    `\\ts ${beatsPerBar} 4`,
    tuningDirective,
    '.', // Início da partitura/tablatura
  ];

  if (!tab.notes || tab.notes.length === 0) {
    return `${headerLines.join('\n')}\n:1 r |`;
  }

  // Ordenar notas cronologicamente
  const sortedNotes = [...tab.notes].sort((a, b) => a.timestamp - b.timestamp);

  // Mapeamento de acordes por janela de timestamp
  const chords = tab.chords || [];
  const getChordAt = (timestamp: number): TabChordEvent | undefined => {
    if (!options.includeChords && options.includeChords !== undefined) return undefined;
    return chords.find((c) => Math.abs(c.timestamp - timestamp) < 0.12);
  };

  // Agrupar notas por compasso (bar)
  const maxTimestamp = Math.max(
    tab.durationSeconds || 0,
    sortedNotes[sortedNotes.length - 1].timestamp + (sortedNotes[sortedNotes.length - 1].duration || beatSec)
  );
  const totalBars = Math.max(1, Math.ceil(maxTimestamp / barSec));

  const bars: string[] = [];

  for (let barIdx = 0; barIdx < totalBars; barIdx++) {
    const barStart = barIdx * barSec;
    const barEnd = (barIdx + 1) * barSec;

    const notesInBar = sortedNotes.filter((n) => n.timestamp >= barStart - 0.01 && n.timestamp < barEnd - 0.01);

    if (notesInBar.length === 0) {
      bars.push(':1 r |');
      continue;
    }

    const tokens: string[] = [];
    let currentBeatInBar = 0; // em unidades de batida (0 a beatsPerBar)

    for (let i = 0; i < notesInBar.length; i++) {
      const note = notesInBar[i];
      const noteOffsetSec = Math.max(0, note.timestamp - barStart);
      const noteBeatOffset = noteOffsetSec / beatSec;

      // Se houver uma pausa antes da nota dentro do compasso
      const gapBeats = noteBeatOffset - currentBeatInBar;
      if (gapBeats >= 0.35) {
        const restSec = gapBeats * beatSec;
        const restToken = durationToToken(restSec, beatSec);
        tokens.push(`${restToken} r`);
        currentBeatInBar += gapBeats;
      }

      const associatedChord = getChordAt(note.timestamp);
      tokens.push(formatNoteEvent(note, beatSec, associatedChord));

      const noteDurationBeats = (note.duration || beatSec) / beatSec;
      currentBeatInBar += Math.max(0.25, noteDurationBeats);
    }

    // Se o compasso não estiver completo, preencher com pausa
    if (currentBeatInBar < beatsPerBar - 0.35) {
      const remainingSec = (beatsPerBar - currentBeatInBar) * beatSec;
      const restToken = durationToToken(remainingSec, beatSec);
      tokens.push(`${restToken} r`);
    }

    bars.push(`${tokens.join(' ')} |`);
  }

  return `${headerLines.join('\n')}\n${bars.join('\n')}`;
}
