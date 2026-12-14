// src/engine/midiImport.ts
// Importação de Standard MIDI File (SMF formato 0 e 1) → notas com tempo real → Tab com corda/casa.
//
// Diretiva 004, Jornada G: o OnTabs exportava MIDI/MusicXML/ASCII mas não importava nenhum
// formato simbólico, então a ida e volta (exportar → reimportar → comparar) era impossível.
//
// Determinístico, local, sem dependências. MIDI aqui é formato de INTERCÂMBIO: o resultado
// é uma Tab do domínio (corda + casa + afinação), não uma experiência de teclado.

import { Tab, TabNoteEvent, Instrument } from '@/types/domain';
import { INSTRUMENT_CONFIGS, FrettedInstrument, findPositionsForMidi, parseTuningToMidi } from './tunings';
import { optimizeFretSequenceGlobal } from './fretOptimization';

export interface ParsedMidiNote {
  midi: number;
  startSec: number;
  durationSec: number;
  velocity: number; // 1..127
  channel: number;  // 0..15
  track: number;
}

export interface ParsedMidi {
  format: 0 | 1 | 2;
  ppq: number;
  tempoChanges: { tick: number; microsecondsPerBeat: number }[];
  timeSignature?: { numerator: number; denominator: number };
  notes: ParsedMidiNote[];
  /** Notas sem Note-Off correspondente (fechadas no fim da trilha). */
  danglingNotes: number;
}

export class MidiParseError extends Error {}

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_NOTES = 200_000;

function readVlq(d: Uint8Array, pos: number): [number, number] {
  let value = 0;
  for (let i = 0; i < 4; i++) {
    if (pos >= d.length) throw new MidiParseError('VLQ truncado.');
    const b = d[pos++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) return [value, pos];
  }
  throw new MidiParseError('VLQ com mais de 4 bytes (arquivo corrompido).');
}

const u32 = (d: Uint8Array, p: number) => ((d[p] << 24) | (d[p + 1] << 16) | (d[p + 2] << 8) | d[p + 3]) >>> 0;
const u16 = (d: Uint8Array, p: number) => (d[p] << 8) | d[p + 1];
const tag = (d: Uint8Array, p: number) => String.fromCharCode(d[p], d[p + 1], d[p + 2], d[p + 3]);

/** Converte ticks em segundos respeitando todas as mudanças de andamento. */
function ticksToSeconds(tick: number, ppq: number, tempos: { tick: number; microsecondsPerBeat: number }[]): number {
  let sec = 0;
  let lastTick = 0;
  let mpb = 500000; // 120 BPM padrão do SMF
  for (const t of tempos) {
    if (t.tick >= tick) break;
    sec += ((t.tick - lastTick) * mpb) / (ppq * 1e6);
    lastTick = t.tick;
    mpb = t.microsecondsPerBeat;
  }
  return sec + ((tick - lastTick) * mpb) / (ppq * 1e6);
}

export function parseMidi(bytes: Uint8Array): ParsedMidi {
  if (bytes.length > MAX_FILE_BYTES) throw new MidiParseError('Arquivo MIDI maior que 8 MB.');
  if (bytes.length < 4 || tag(bytes, 0) !== 'MThd') throw new MidiParseError('Não é um arquivo MIDI (cabeçalho MThd ausente).');
  if (bytes.length < 14) throw new MidiParseError('Arquivo MIDI truncado (cabeçalho incompleto).');
  const headerLen = u32(bytes, 4);
  const format = u16(bytes, 8);
  const nTracks = u16(bytes, 10);
  const division = u16(bytes, 12);
  if (format > 2) throw new MidiParseError(`Formato SMF ${format} desconhecido.`);
  if (division & 0x8000) throw new MidiParseError('Divisão de tempo SMPTE não suportada (apenas PPQ).');
  const ppq = division;
  if (ppq === 0) throw new MidiParseError('PPQ inválido (0).');

  type RawNote = { midi: number; startTick: number; endTick: number; velocity: number; channel: number; track: number };
  const raw: RawNote[] = [];
  const tempos: { tick: number; microsecondsPerBeat: number }[] = [];
  let timeSignature: ParsedMidi['timeSignature'];
  let dangling = 0;

  let pos = 8 + headerLen;
  for (let t = 0; t < nTracks; t++) {
    if (pos + 8 > bytes.length) throw new MidiParseError(`Trilha ${t + 1} ausente ou truncada.`);
    if (tag(bytes, pos) !== 'MTrk') throw new MidiParseError(`Bloco MTrk esperado na trilha ${t + 1}.`);
    const len = u32(bytes, pos + 4);
    let p = pos + 8;
    const end = p + len;
    if (end > bytes.length) throw new MidiParseError(`Trilha ${t + 1} declara ${len} bytes além do fim do arquivo.`);
    let tick = 0;
    let running = 0;
    const open = new Map<string, { startTick: number; velocity: number }[]>();

    while (p < end) {
      let delta: number;
      [delta, p] = readVlq(bytes, p);
      tick += delta;
      let status = bytes[p];
      if (status < 0x80) {
        if (!running) throw new MidiParseError('Running status sem status anterior.');
        status = running;
      } else {
        p++;
        if (status < 0xf0) running = status;
      }

      if (status === 0xff) {
        const type = bytes[p++];
        let mlen: number;
        [mlen, p] = readVlq(bytes, p);
        if (type === 0x51 && mlen === 3) tempos.push({ tick, microsecondsPerBeat: (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2] });
        if (type === 0x58 && mlen >= 2 && !timeSignature) timeSignature = { numerator: bytes[p], denominator: Math.pow(2, bytes[p + 1]) };
        p += mlen;
        if (type === 0x2f) break;
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        let slen: number;
        [slen, p] = readVlq(bytes, p);
        p += slen;
        continue;
      }

      const kind = status & 0xf0;
      const ch = status & 0x0f;
      const dataLen = kind === 0xc0 || kind === 0xd0 ? 1 : 2;
      if (p + dataLen > end) throw new MidiParseError('Evento de canal truncado.');
      const d1 = bytes[p];
      const d2 = dataLen === 2 ? bytes[p + 1] : 0;
      p += dataLen;

      if (kind === 0x90 && d2 > 0) {
        const key = `${ch}:${d1}`;
        const list = open.get(key) ?? [];
        list.push({ startTick: tick, velocity: d2 });
        open.set(key, list);
      } else if (kind === 0x80 || (kind === 0x90 && d2 === 0)) {
        const key = `${ch}:${d1}`;
        const list = open.get(key);
        const on = list?.shift(); // FIFO: o Note-Off fecha a nota aberta mais antiga
        if (on) raw.push({ midi: d1, startTick: on.startTick, endTick: tick, velocity: on.velocity, channel: ch, track: t });
      }
      if (raw.length > MAX_NOTES) throw new MidiParseError('Arquivo com notas demais (limite de segurança).');
    }
    for (const [key, list] of open) {
      for (const on of list) {
        const [ch, m] = key.split(':').map(Number);
        raw.push({ midi: m, startTick: on.startTick, endTick: tick, velocity: on.velocity, channel: ch, track: t });
        dangling++;
      }
    }
    pos = end;
  }

  tempos.sort((a, b) => a.tick - b.tick);
  const notes = raw
    .map((n) => {
      const s = ticksToSeconds(n.startTick, ppq, tempos);
      return {
        midi: n.midi,
        startSec: s,
        durationSec: Math.max(0, ticksToSeconds(n.endTick, ppq, tempos) - s),
        velocity: n.velocity,
        channel: n.channel,
        track: n.track,
      };
    })
    .sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);

  return { format: format as 0 | 1 | 2, ppq, tempoChanges: tempos, timeSignature, notes, danglingNotes: dangling };
}

export interface MidiToTabOptions {
  id: string;
  title: string;
  artist?: string;
  instrument?: Instrument;
  /** Afinação em notação científica, da corda mais grave para a mais aguda. Padrão: do instrumento. */
  tuning?: string[];
  /** Canal de percussão (GM = 9) é ignorado por padrão. */
  includeDrumChannel?: boolean;
}

export interface MidiToTabResult {
  tab: Tab;
  /** Avisos honestos: notas fora da extensão, colisões de corda, notas sem Note-Off. */
  warnings: string[];
  droppedNotes: number;
}

/**
 * Converte o MIDI importado numa Tab: corda/casa pelo otimizador de digitação (respeitando a
 * afinação); notas simultâneas são resolvidas para cordas distintas quando fisicamente possível.
 */
export function midiToTab(parsed: ParsedMidi, opts: MidiToTabOptions): MidiToTabResult {
  const instrument: Instrument = opts.instrument ?? 'guitar';
  const config = INSTRUMENT_CONFIGS[instrument as FrettedInstrument] ?? INSTRUMENT_CONFIGS.guitar;
  const tuningNotes = opts.tuning && opts.tuning.length === config.stringsCount ? opts.tuning : config.defaultTuningNotes;
  const tuningMidi = parseTuningToMidi(tuningNotes);
  const warnings: string[] = [];
  if (parsed.danglingNotes) warnings.push(`${parsed.danglingNotes} nota(s) sem Note-Off foram encerradas no fim da trilha.`);

  const source = parsed.notes.filter((n) => opts.includeDrumChannel || n.channel !== 9);
  if (source.length < parsed.notes.length) warnings.push(`${parsed.notes.length - source.length} nota(s) do canal de percussão (10) ignoradas.`);

  const inRange = source.filter((n) => findPositionsForMidi(n.midi, tuningMidi, config.maxFret).length > 0);
  const dropped = source.length - inRange.length;
  if (dropped) warnings.push(`${dropped} nota(s) fora da extensão de ${config.name} (${tuningNotes.join(' ')}) não foram convertidas.`);

  const { path } = optimizeFretSequenceGlobal(
    inRange.map((n) => ({ timestamp: n.startSec, midi: n.midi, duration: n.durationSec })),
    instrument,
    tuningNotes,
  );

  // Resolve colisões em acordes: duas notas no mesmo instante não podem usar a mesma corda.
  const notes: TabNoteEvent[] = [];
  const byTime = new Map<string, Set<number>>();
  let collisions = 0;
  path.forEach((p, i) => {
    const key = p.timestamp.toFixed(4);
    const used = byTime.get(key) ?? new Set<number>();
    let stringNumber = p.stringNumber;
    let fret = p.fret;
    if (used.has(stringNumber)) {
      const alt = findPositionsForMidi(p.midi, tuningMidi, config.maxFret)
        .filter((c) => !used.has(c.stringNumber))
        .sort((a, b) => Math.abs(a.fret - p.fret) - Math.abs(b.fret - p.fret))[0];
      if (!alt) { collisions++; return; }
      stringNumber = alt.stringNumber;
      fret = alt.fret;
    }
    used.add(stringNumber);
    byTime.set(key, used);
    const src = inRange[i];
    notes.push({
      timestamp: Number(p.timestamp.toFixed(4)),
      stringNumber,
      fret,
      duration: Number((p.duration ?? src.durationSec).toFixed(4)),
      sustainMs: Math.round((p.duration ?? src.durationSec) * 1000),
      velocity: src.velocity,
    });
  });
  if (collisions) warnings.push(`${collisions} nota(s) de acorde sem corda livre (mais notas simultâneas que cordas possíveis).`);

  const firstTempo = parsed.tempoChanges[0]?.microsecondsPerBeat ?? 500000;
  if (parsed.tempoChanges.length > 1) warnings.push(`MIDI com ${parsed.tempoChanges.length} mudanças de andamento: tempos em segundos preservados; BPM da tab = andamento inicial.`);
  const end = notes.reduce((m, n) => Math.max(m, n.timestamp + (n.duration ?? 0)), 0);
  const now = new Date().toISOString();

  return {
    tab: {
      id: opts.id,
      title: opts.title,
      artist: opts.artist ?? 'Importado de MIDI',
      instrument,
      tuning: tuningNotes,
      bpm: Math.round(60_000_000 / firstTempo),
      durationSeconds: Math.ceil(end),
      difficulty: 'intermediate',
      sections: [],
      notes,
      createdAt: now,
      updatedAt: now,
      source: 'upload',
    } as Tab,
    warnings,
    droppedNotes: dropped + collisions,
  };
}
