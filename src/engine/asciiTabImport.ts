// src/engine/asciiTabImport.ts
// Importação de tablatura ASCII → Tab do domínio (Diretiva 005 §5).
//
// Dois dialetos:
//  1. OnTabs (gerado por exportToAsciiTab): blocos "[mm:ss - mm:ss]" com grade de 64 colunas.
//     O tempo é recuperado da coluna, com erro máximo de meia coluna (62,5 ms com blocos de 8 s).
//  2. Genérico (tabs da internet: "e|--0--2--|"): NÃO contém ritmo. As posições vêm da ordem
//     das colunas e o tempo é APROXIMADO (secondsPerColumn). Isso é sinalizado em `rhythm`.
//
// Técnicas: h → hammer, p → pull, / ou \ → slide, b → bend, ~ → vibrato, <n> → harmonic,
// PM → palm_mute. Nota morta (x) não tem representação no contrato atual: é contada em aviso.

import { Tab, TabNoteEvent, TabNoteTechnique, Instrument } from '@/types/domain';
import { INSTRUMENT_CONFIGS, FrettedInstrument, parseTuningToMidi } from './tunings';

export class AsciiTabParseError extends Error {}

export interface AsciiTabImportResult {
  tab: Tab;
  dialect: 'ONTABS' | 'GENERIC';
  rhythm: 'FROM_GRID' | 'APPROXIMATE_FROM_COLUMNS';
  /** Maior erro de tempo possível introduzido pela grade, em segundos. */
  maxTimingErrorSec: number;
  warnings: string[];
}

export interface AsciiTabImportOptions {
  id: string;
  title?: string;
  artist?: string;
  instrument?: Instrument;
  /** Dialeto genérico: segundos por coluna de caracteres (padrão 0,125 s). */
  secondsPerColumn?: number;
}

const MAX_TEXT = 2 * 1024 * 1024;
const NOTE_LABEL = /^\s*([A-Ga-g][#b]?-?\d?)\s*\|/;
const BLOCK_HEADER = /^\[(\d+):(\d{2})(?:\.\d+)?\s*-\s*(\d+):(\d{2})(?:\.\d+)?\]/;

function techniqueFromMarker(c: string): TabNoteTechnique | undefined {
  switch (c) {
    case 'h': return 'hammer';
    case 'p': return 'pull';
    case '/': case '\\': case 's': return 'slide';
    case 'b': return 'bend';
    case '~': return 'vibrato';
    default: return undefined;
  }
}

interface RawStringLine { label: string; body: string }

/** Extrai os sistemas (grupos consecutivos de linhas de corda). */
function collectSystems(lines: string[]): { header?: string; strings: RawStringLine[] }[] {
  const systems: { header?: string; strings: RawStringLine[] }[] = [];
  let pendingHeader: string | undefined;
  let cur: RawStringLine[] = [];
  const flush = () => {
    if (cur.length) systems.push({ header: pendingHeader, strings: cur });
    cur = [];
    pendingHeader = undefined;
  };
  for (const line of lines) {
    const m = line.match(NOTE_LABEL);
    if (m && line.includes('|')) {
      const first = line.indexOf('|');
      const last = line.lastIndexOf('|');
      cur.push({ label: m[1], body: line.slice(first + 1, last > first ? last : undefined) });
      continue;
    }
    flush();
    if (BLOCK_HEADER.test(line.trim())) pendingHeader = line.trim();
  }
  flush();
  return systems;
}

export function parseAsciiTab(text: string, opts: AsciiTabImportOptions): AsciiTabImportResult {
  if (text.length > MAX_TEXT) throw new AsciiTabParseError('Texto maior que 2 MB.');
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const warnings: string[] = [];

  const header = (re: RegExp) => lines.map((l) => l.match(re)).find(Boolean)?.[1]?.trim();
  const title = opts.title ?? header(/^\s*T[íi]tulo:\s*(.+)$/i) ?? 'Tablatura importada';
  const artist = opts.artist ?? header(/^\s*Artista:\s*(.+)$/i) ?? 'Desconhecido';
  const bpmHeader = header(/Andamento:\s*(\d+(?:\.\d+)?)\s*BPM/i);
  const tuningHeader = header(/^\s*Afina[çc][ãa]o:\s*([A-G#b0-9\s-]+)$/i);

  const systems = collectSystems(lines);
  if (systems.length === 0) throw new AsciiTabParseError('Nenhuma linha de tablatura encontrada (formato esperado: "e|--0--|").');

  const stringCount = systems[0].strings.length;
  if (stringCount < 4 || stringCount > 7) throw new AsciiTabParseError(`Sistema com ${stringCount} linhas: esperado entre 4 e 7 cordas.`);
  if (systems.some((s) => s.strings.length !== stringCount)) {
    throw new AsciiTabParseError('Sistemas com números diferentes de cordas: tablatura malformada.');
  }

  const instrument: Instrument = opts.instrument ?? (stringCount === 4 ? 'bass' : 'guitar');
  const config = INSTRUMENT_CONFIGS[instrument as FrettedInstrument] ?? INSTRUMENT_CONFIGS.guitar;
  if (config.stringsCount !== stringCount) {
    throw new AsciiTabParseError(`A tablatura tem ${stringCount} cordas, mas ${config.name} tem ${config.stringsCount}.`);
  }

  // Afinação: cabeçalho (com oitavas) > rótulos com oitava > padrão do instrumento
  let tuning = config.defaultTuningNotes;
  const fromHeader = tuningHeader?.split(/\s+/).filter(Boolean);
  const fromLabels = [...systems[0].strings].reverse().map((s) => s.label);
  const tryTuning = (t?: string[]) => {
    if (!t || t.length !== stringCount) return null;
    try { parseTuningToMidi(t); return t; } catch { return null; }
  };
  tuning = tryTuning(fromHeader) ?? tryTuning(fromLabels) ?? tuning;
  if (tuning === config.defaultTuningNotes && !tryTuning(fromHeader) && !tryTuning(fromLabels)) {
    warnings.push('Afinação não declarada com oitavas: afinação padrão assumida.');
  }

  const isOnTabs = systems.every((s) => s.header && BLOCK_HEADER.test(s.header));
  const dialect: 'ONTABS' | 'GENERIC' = isOnTabs ? 'ONTABS' : 'GENERIC';
  const bpm = bpmHeader ? Number(bpmHeader) : 120;
  const spc = opts.secondsPerColumn ?? 0.125;
  if (dialect === 'GENERIC') warnings.push(`Tablatura sem informação de ritmo: tempos aproximados (${spc} s por coluna).`);

  const notes: TabNoteEvent[] = [];
  let deadNotes = 0;
  let genericOffset = 0;
  let maxErr = 0;

  for (const sys of systems) {
    const width = Math.max(...sys.strings.map((s) => s.body.length));
    let blockStart = 0;
    let colSec = spc;
    if (dialect === 'ONTABS') {
      const m = sys.header!.match(BLOCK_HEADER)!;
      blockStart = Number(m[1]) * 60 + Number(m[2]);
      const blockEnd = Number(m[3]) * 60 + Number(m[4]);
      colSec = (blockEnd - blockStart) / width;
    } else {
      blockStart = genericOffset;
    }
    maxErr = Math.max(maxErr, colSec / 2);

    sys.strings.forEach((line, idx) => {
      const stringNumber = idx + 1; // primeira linha = corda 1 (mais aguda)
      const body = line.body;
      let pendingTech: TabNoteTechnique | undefined; // h/p/slide: pertencem à PRÓXIMA nota
      for (let i = 0; i < body.length; i++) {
        const c = body[i];
        if (c === 'x' || c === 'X') { deadNotes++; pendingTech = undefined; continue; }
        if (!/\d/.test(c)) continue;
        let j = i;
        while (j < body.length && /\d/.test(body[j])) j++;
        const fret = Number(body.slice(i, j));
        if (fret > config.maxFret) {
          warnings.push(`Casa ${fret} na corda ${stringNumber} acima de ${config.maxFret}: ignorada.`);
          pendingTech = undefined;
          i = j - 1;
          continue;
        }
        // ONTABS: centro da coluna do ataque é a melhor estimativa do tempo
        const t = dialect === 'ONTABS' ? blockStart + (i + 0.5) * colSec : blockStart + i * colSec;
        const note: TabNoteEvent = { timestamp: Number(t.toFixed(4)), stringNumber, fret };
        if (body[i - 1] === '<' && body[j] === '>') note.technique = 'harmonic';
        else if (pendingTech) note.technique = pendingTech;
        pendingTech = undefined;
        notes.push(note);

        const marker = body[j];
        if (marker === 'b') {
          // 7b9: bend na nota 7; o número seguinte é o ALVO do bend, não uma nova nota
          note.technique = 'bend';
          let k = j + 1;
          while (k < body.length && /\d/.test(body[k])) k++;
          if (k > j + 1) note.bendValue = (Number(body.slice(j + 1, k)) - fret) / 2;
          i = k - 1;
          continue;
        }
        if (marker === '~') note.technique = 'vibrato';
        else pendingTech = techniqueFromMarker(marker ?? '');
        i = j - 1;
      }
    });
    if (dialect === 'GENERIC') genericOffset += width * spc;
  }

  if (deadNotes) warnings.push(`${deadNotes} nota(s) morta(s) (x) não representáveis no contrato atual de nota: omitidas.`);
  if (notes.length === 0) throw new AsciiTabParseError('Nenhuma nota encontrada na tablatura.');

  notes.sort((a, b) => a.timestamp - b.timestamp || (a.stringNumber ?? 0) - (b.stringNumber ?? 0));
  const end = notes[notes.length - 1].timestamp;
  const now = new Date().toISOString();
  return {
    tab: {
      id: opts.id, title, artist, instrument, tuning, bpm,
      durationSeconds: Math.ceil(end + 1),
      difficulty: 'intermediate', sections: [], notes, createdAt: now, updatedAt: now, source: 'upload',
    } as Tab,
    dialect,
    rhythm: dialect === 'ONTABS' ? 'FROM_GRID' : 'APPROXIMATE_FROM_COLUMNS',
    maxTimingErrorSec: Number(maxErr.toFixed(4)),
    warnings,
  };
}
