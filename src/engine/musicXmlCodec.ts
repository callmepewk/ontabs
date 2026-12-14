// src/engine/musicXmlCodec.ts
// Diretiva 006 — MusicXML (partwise 3.1) com contrato semântico de ida e volta.
//
// Exportação: grade de 12 divisões por semínima (cobre semicolcheias e tercinas de colcheia);
// ataques simultâneos viram <chord/>; lacunas viram pausas; notas que cruzam a barra de compasso
// são divididas com ligadura (<tie>); técnicas mapeadas para <technical>/<ornaments>.
// Importação: lê divisões, compasso, andamento (inclusive mudanças), afinação (staff-tuning), capo,
// <chord/>, <backup>/<forward>, ligaduras, <string>/<fret> e técnicas. Sem <string>/<fret>, a posição
// é derivada da altura e isso é declarado como aviso. O que não é suportado é contado e reportado.
//
// Perdas conhecidas e inevitáveis estão em mission-assurance-2027/FORMAT_LOSS_MATRIX.md.

import { Tab, TabNoteEvent, TabNoteTechnique, Instrument } from '@/types/domain';
import { INSTRUMENT_CONFIGS, parseTuningToMidi } from './tunings';
import { midiToScientific } from './notes';

export const MUSICXML_DIVISIONS = 12;
const STEPS = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];
const ALTERS = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
const STEP_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// ───────────────────────────── utilidades ─────────────────────────────

function escapeXml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function tuningMidiOf(tab: Pick<Tab, 'tuning' | 'instrument'>): { midi: number[]; name: string } {
  const config = INSTRUMENT_CONFIGS[tab.instrument || 'guitar'] || INSTRUMENT_CONFIGS['guitar']!;
  const t = tab.tuning;
  if (Array.isArray(t) && t.length === config.stringsCount) {
    try { return { midi: parseTuningToMidi(t), name: config.name }; } catch { /* usa padrão */ }
  }
  return { midi: config.defaultTuningMidi, name: config.name };
}

function parseTimeSignature(ts: string | undefined): { beats: number; beatType: number } {
  const m = typeof ts === 'string' ? ts.match(/^(\d{1,2})\/(1|2|4|8|16)$/) : null;
  return m ? { beats: Number(m[1]), beatType: Number(m[2]) } : { beats: 4, beatType: 4 };
}

/** Nome do <type> e pontos para uma duração em divisões (12 por semínima); null se não-padrão. */
function noteTypeFor(div: number): { type: string; dots: number; tuplet?: boolean } | null {
  const table: [number, string, number, boolean?][] = [
    [72, 'whole', 1], [48, 'whole', 0], [36, 'half', 1], [24, 'half', 0], [18, 'quarter', 1], [12, 'quarter', 0],
    [9, 'eighth', 1], [8, 'quarter', 0, true], [6, 'eighth', 0], [4, 'eighth', 0, true], [3, '16th', 0], [2, '16th', 0, true],
  ];
  const hit = table.find(([d]) => d === div);
  return hit ? { type: hit[1], dots: hit[2], tuplet: hit[3] } : null;
}

// ───────────────────────────── exportação ─────────────────────────────

interface ExportEvent { startDiv: number; endDiv: number; notes: TabNoteEvent[] }

export function exportTabToMusicXml(tab: Tab): string {
  const bpm = tab.bpm > 0 ? tab.bpm : 120;
  const { midi: tuning, name: instrumentName } = tuningMidiOf(tab);
  const stringCount = tuning.length;
  const { beats, beatType } = parseTimeSignature(tab.rhythm?.timeSignature);
  const secPerQuarter = 60 / bpm;
  const secPerDiv = secPerQuarter / MUSICXML_DIVISIONS;
  const measureDivs = Math.round((beats * 4 / beatType) * MUSICXML_DIVISIONS);

  const sounding = [...(tab.notes || [])]
    .filter((n) => !n.isRest)
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

  // 1. Agrupa ataques na mesma divisão (acorde)
  const events: ExportEvent[] = [];
  for (const n of sounding) {
    const start = Math.max(0, Math.round((n.timestamp || 0) / secPerDiv));
    const last = events[events.length - 1];
    if (last && last.startDiv === start) last.notes.push(n);
    else events.push({ startDiv: start, endDiv: start, notes: [n] });
  }
  // 2. Fim de cada evento: a duração declarada (máx. das notas), limitada ao próximo ataque (voz única)
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const next = events[i + 1]?.startDiv;
    const declared = Math.max(...e.notes.map((n) => (n.duration ?? (n.sustainMs ? n.sustainMs / 1000 : 0))));
    let len = declared > 0 ? Math.max(1, Math.round(declared / secPerDiv)) : (next !== undefined ? next - e.startDiv : MUSICXML_DIVISIONS);
    if (next !== undefined) len = Math.min(len, next - e.startDiv);
    e.endDiv = e.startDiv + Math.max(1, len);
  }

  // No modelo OnTabs, hammer/pull/slide ficam na nota de DESTINO (como no ASCII "5h7": a técnica é do 7).
  // Em MusicXML a ligadura técnica tem início na nota de origem (type="start") e fim no destino ("stop").
  const LEGATO: TabNoteTechnique[] = ['hammer', 'pull', 'slide'];
  const legatoStarts = new Map<TabNoteEvent, Set<TabNoteTechnique>>();
  for (let i = 0; i < sounding.length; i++) {
    const n = sounding[i];
    if (!n.technique || !LEGATO.includes(n.technique)) continue;
    const str = n.stringNumber ?? n.strings?.[0];
    for (let j = i - 1; j >= 0; j--) {
      const p = sounding[j];
      if ((p.stringNumber ?? p.strings?.[0]) === str && (p.timestamp || 0) < (n.timestamp || 0)) {
        if (!legatoStarts.has(p)) legatoStarts.set(p, new Set());
        legatoStarts.get(p)!.add(n.technique);
        break;
      }
    }
  }

  const lastEnd = events.length ? events[events.length - 1].endDiv : 0;
  const durationDivs = Math.max(lastEnd, Math.round((tab.durationSeconds || 0) / secPerDiv));
  const totalMeasures = Math.max(1, Math.ceil(durationDivs / measureDivs));

  const out: string[] = [];
  const pitchXml = (n: TabNoteEvent) => {
    const str = n.stringNumber ?? n.strings?.[0] ?? 1;
    const fret = n.fret ?? 0;
    const midi = (tuning[stringCount - str] ?? tuning[0]) + fret;
    const alter = ALTERS[midi % 12];
    return { str, fret, xml: `<pitch><step>${STEPS[midi % 12]}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${Math.floor(midi / 12) - 1}</octave></pitch>` };
  };
  const durationXml = (div: number) => {
    const t = noteTypeFor(div);
    if (!t) return `<duration>${div}</duration><voice>1</voice>`;
    return `<duration>${div}</duration><voice>1</voice><type>${t.type}</type>${'<dot/>'.repeat(t.dots)}${t.tuplet ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : ''}`;
  };
  const techniqueXml = (n: TabNoteEvent, str: number, fret: number, tieStart: boolean, tieStop: boolean, isFirstSegment: boolean) => {
    const tech: string[] = [`<string>${str}</string>`, `<fret>${fret}</fret>`];
    const orn: string[] = [];
    const other: string[] = [];
    if (isFirstSegment) {
      switch (n.technique as TabNoteTechnique | undefined) {
        case 'hammer': tech.push('<hammer-on type="stop"/>'); break;
        case 'pull': tech.push('<pull-off type="stop"/>'); break;
        case 'bend': tech.push(`<bend><bend-alter>${((n.bendValue ?? 1) * 2).toFixed(2).replace(/\.?0+$/, '')}</bend-alter></bend>`); break;
        case 'harmonic': tech.push('<harmonic><natural/></harmonic>'); break;
        case 'palm_mute': tech.push('<other-technical>palm mute</other-technical>'); break;
        case 'vibrato': orn.push('<wavy-line type="start"/>'); break;
        case 'slide': other.push('<slide type="stop" line-type="solid"/>'); break;
        default: break;
      }
    }
    // Esta nota é a ORIGEM de um legato da próxima nota na mesma corda (só no último segmento)
    const starts = !tieStart ? legatoStarts.get(n) : undefined;
    if (starts?.has('hammer')) tech.push('<hammer-on type="start">H</hammer-on>');
    if (starts?.has('pull')) tech.push('<pull-off type="start">P</pull-off>');
    if (starts?.has('slide')) other.push('<slide type="start" line-type="solid"/>');
    const ties = `${tieStop ? '<tied type="stop"/>' : ''}${tieStart ? '<tied type="start"/>' : ''}`;
    return `<notations>${ties}${other.join('')}<technical>${tech.join('')}</technical>${orn.length ? `<ornaments>${orn.join('')}</ornaments>` : ''}</notations>`;
  };

  let evIdx = 0;
  let carry: { ev: ExportEvent; from: number } | null = null; // evento que continua do compasso anterior
  for (let m = 0; m < totalMeasures; m++) {
    const mStart = m * measureDivs;
    const mEnd = mStart + measureDivs;
    out.push(`    <measure number="${m + 1}">`);
    if (m === 0) {
      out.push('      <attributes>');
      out.push(`        <divisions>${MUSICXML_DIVISIONS}</divisions>`);
      out.push('        <key><fifths>0</fifths></key>');
      out.push(`        <time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time>`);
      out.push('        <clef><sign>TAB</sign><line>5</line></clef>');
      out.push('        <staff-details>');
      out.push(`          <staff-lines>${stringCount}</staff-lines>`);
      // MusicXML: staff-tuning line="1" é a linha de BAIXO = corda mais grave
      for (let s = 1; s <= stringCount; s++) {
        const midi = tuning[s - 1];
        const tAlter = ALTERS[midi % 12];
        out.push(`          <staff-tuning line="${s}"><tuning-step>${STEPS[midi % 12]}</tuning-step>${tAlter ? `<tuning-alter>${tAlter}</tuning-alter>` : ''}<tuning-octave>${Math.floor(midi / 12) - 1}</tuning-octave></staff-tuning>`);
      }
      out.push('        </staff-details>');
      out.push('      </attributes>');
      out.push('      <direction placement="above">');
      out.push(`        <direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type>`);
      out.push(`        <sound tempo="${bpm}"/>`);
      out.push('      </direction>');
    }

    let cursor = mStart;
    const emitSegment = (ev: ExportEvent, segStart: number, segEnd: number) => {
      if (segStart > cursor) {
        out.push(`      <note><rest/>${durationXml(segStart - cursor)}</note>`);
      }
      const tieStop = segStart > ev.startDiv;
      const tieStart = segEnd < ev.endDiv;
      ev.notes.forEach((n, k) => {
        const p = pitchXml(n);
        const dyn = n.velocity !== undefined ? ` dynamics="${Math.round((Math.max(1, Math.min(127, n.velocity)) / 90) * 10000) / 100}"` : '';
        const ties = `${tieStop ? '<tie type="stop"/>' : ''}${tieStart ? '<tie type="start"/>' : ''}`;
        out.push(`      <note${dyn}>${k > 0 ? '<chord/>' : ''}${p.xml}${durationXml(segEnd - segStart).replace('<voice>', `${ties}<voice>`)}${techniqueXml(n, p.str, p.fret, tieStart, tieStop, !tieStop)}</note>`);
      });
      cursor = segEnd;
    };

    if (carry) {
      const segEnd = Math.min(carry.ev.endDiv, mEnd);
      emitSegment(carry.ev, mStart, segEnd);
      carry = carry.ev.endDiv > mEnd ? { ev: carry.ev, from: mEnd } : null;
    }
    while (!carry && evIdx < events.length && events[evIdx].startDiv < mEnd) {
      const ev = events[evIdx++];
      const segEnd = Math.min(ev.endDiv, mEnd);
      emitSegment(ev, ev.startDiv, segEnd);
      if (ev.endDiv > mEnd) carry = { ev, from: mEnd };
    }
    if (cursor < mEnd) out.push(`      <note><rest/>${durationXml(mEnd - cursor)}</note>`);
    out.push('    </measure>');
  }

  const provenance = (tab as Tab & { provenance?: { kind?: string } }).provenance?.kind;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work>
    <work-title>${escapeXml(tab.title || 'OnTabs Score')}</work-title>
  </work>
  <identification>
    <creator type="composer">${escapeXml(tab.artist || 'Desconhecido')}</creator>
    <encoding>
      <software>OnTabs Music Intelligence Engine</software>
      <encoding-date>${new Date().toISOString().slice(0, 10)}</encoding-date>
    </encoding>
    <miscellaneous>
      <miscellaneous-field name="ontabs-instrument">${escapeXml(tab.instrument || 'guitar')}</miscellaneous-field>
      <miscellaneous-field name="ontabs-source-tab-id">${escapeXml(tab.id || '')}</miscellaneous-field>${provenance ? `
      <miscellaneous-field name="ontabs-provenance">${escapeXml(provenance)}</miscellaneous-field>` : ''}
    </miscellaneous>
  </identification>
  <part-list>
    <score-part id="P1">
      <part-name>${escapeXml(instrumentName)}</part-name>
    </score-part>
  </part-list>
  <part id="P1">
${out.join('\n')}
  </part>
</score-partwise>`;
}

// ───────────────────────────── parser XML mínimo ─────────────────────────────

export class MusicXmlParseError extends Error {}

export interface XmlNode { name: string; attrs: Record<string, string>; children: XmlNode[]; text: string }

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITY[e]);
}

/**
 * Parser XML deliberadamente restrito: sem DTD, sem entidades externas (rejeita <!ENTITY>), sem
 * namespaces. Suficiente para MusicXML partwise; protege contra XXE e "billion laughs" por construção.
 */
export function parseXml(text: string): XmlNode {
  if (/<!ENTITY/i.test(text)) throw new MusicXmlParseError('Declarações <!ENTITY> não são aceitas.');
  const src = text
    .replace(/^\uFEFF/, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/i, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c: string) => c.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
  const root: XmlNode = { name: '#root', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  const re = /<(\/?)([A-Za-z_][\w.\-:]*)((?:\s+[\w.\-:]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  let consumed = 0;
  while ((m = re.exec(src))) {
    if (m.index !== consumed) throw new MusicXmlParseError(`XML malformado perto da posição ${consumed}.`);
    consumed = re.lastIndex;
    if (m[5] !== undefined) {
      stack[stack.length - 1].text += decodeEntities(m[5]);
      continue;
    }
    const [, closing, name, rawAttrs, selfClose] = m;
    if (closing) {
      const top = stack.pop();
      if (!top || top.name !== name) throw new MusicXmlParseError(`Tag de fechamento inesperada </${name}>.`);
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of rawAttrs.matchAll(/([\w.\-:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decodeEntities(a[2] ?? a[3] ?? '');
    const node: XmlNode = { name, attrs, children: [], text: '' };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
    if (stack.length > 64) throw new MusicXmlParseError('Aninhamento XML profundo demais.');
  }
  if (consumed !== src.length) throw new MusicXmlParseError('XML malformado (conteúdo final inválido).');
  if (stack.length !== 1) throw new MusicXmlParseError(`Tag <${stack[stack.length - 1].name}> não fechada.`);
  return root;
}

const child = (n: XmlNode | undefined, name: string) => n?.children.find((c) => c.name === name);
const kids = (n: XmlNode | undefined, name: string) => n?.children.filter((c) => c.name === name) ?? [];
const txt = (n: XmlNode | undefined, name: string) => child(n, name)?.text.trim();
const num = (n: XmlNode | undefined, name: string) => {
  const v = txt(n, name);
  return v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);
};

// ───────────────────────────── importação ─────────────────────────────

export interface MusicXmlImportResult {
  tab: Tab;
  warnings: string[];
  stats: {
    measures: number;
    notes: number;
    chords: number;
    tiesMerged: number;
    derivedPositions: number;
    skippedGrace: number;
    skippedUnpitched: number;
    tempoChanges: number;
    partsIgnored: number;
  };
}

export interface MusicXmlImportOptions {
  id: string;
  instrument?: Instrument;
  maxBytes?: number;
}

export function parseMusicXml(text: string, opts: MusicXmlImportOptions): MusicXmlImportResult {
  const maxBytes = opts.maxBytes ?? 5 * 1024 * 1024;
  if (text.length > maxBytes) throw new MusicXmlParseError('Arquivo MusicXML maior que o limite.');
  if (text.startsWith('PK')) throw new MusicXmlParseError('MusicXML compactado (.mxl) ainda não é suportado; exporte como .musicxml/.xml não compactado.');
  const root = parseXml(text);
  const score = child(root, 'score-partwise');
  if (!score) {
    if (child(root, 'score-timewise')) throw new MusicXmlParseError('score-timewise não é suportado; use score-partwise.');
    throw new MusicXmlParseError('Documento não é MusicXML (falta <score-partwise>).');
  }
  const warnings: string[] = [];
  const stats: MusicXmlImportResult['stats'] = { measures: 0, notes: 0, chords: 0, tiesMerged: 0, derivedPositions: 0, skippedGrace: 0, skippedUnpitched: 0, tempoChanges: 0, partsIgnored: 0 };

  const parts = kids(score, 'part');
  if (parts.length === 0) throw new MusicXmlParseError('MusicXML sem <part>.');
  // Prefere a parte com pauta de tablatura (TAB / staff-details); senão a primeira
  const isTabPart = (p: XmlNode) => kids(p, 'measure').some((m) => kids(m, 'attributes').some((a) => child(a, 'staff-details') || kids(a, 'clef').some((c) => txt(c, 'sign') === 'TAB')));
  const part = parts.find(isTabPart) ?? parts[0];
  stats.partsIgnored = parts.length - 1;
  if (stats.partsIgnored > 0) warnings.push(`${stats.partsIgnored} parte(s) adicional(is) ignorada(s); importada a parte "${part.attrs.id ?? '?'}".`);

  const instrument: Instrument = opts.instrument
    ?? (Object.keys(INSTRUMENT_CONFIGS).includes(miscField(score, 'ontabs-instrument') ?? '') ? miscField(score, 'ontabs-instrument') as Instrument : 'guitar');
  const config = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS['guitar']!;

  let divisions = 1;
  let tuning: number[] | null = null;
  let capo = 0;
  let timeSig = '4/4';
  // Mapa de andamento em divisões absolutas → bpm (suporta mudanças no meio da obra)
  const tempoMap: { atQ: number; bpm: number }[] = [];
  let measureStartQ = 0; // em semínimas (independe de mudanças de <divisions>)
  let cursorQ = 0;
  let lastOnsetQ = 0;

  interface Raw { onsetQ: number; durQ: number; midi: number; str?: number; fret?: number; technique?: TabNoteTechnique; bendValue?: number; velocity?: number; tieStart: boolean; tieStop: boolean }
  const raws: Raw[] = [];

  for (const measure of kids(part, 'measure')) {
    stats.measures++;
    cursorQ = measureStartQ;
    let measureLenQ = 0;
    let maxCursorQ = measureStartQ;
    for (const el of measure.children) {
      if (el.name === 'attributes') {
        const d = num(el, 'divisions');
        if (d && d > 0) divisions = d;
        const time = child(el, 'time');
        if (time && num(time, 'beats') && num(time, 'beat-type')) timeSig = `${num(time, 'beats')}/${num(time, 'beat-type')}`;
        const sd = child(el, 'staff-details');
        if (sd) {
          const lines = kids(sd, 'staff-tuning');
          if (lines.length) {
            const t: number[] = [];
            for (const l of lines) {
              const step = txt(l, 'tuning-step') ?? 'E';
              const midi = (num(l, 'tuning-octave') ?? 2) * 12 + 12 + (STEP_PC[step] ?? 4) + (num(l, 'tuning-alter') ?? 0);
              t[(Number(l.attrs.line) || t.length + 1) - 1] = midi;
            }
            tuning = t.filter((x) => x !== undefined);
          }
          const c = num(sd, 'capo');
          if (c !== undefined) capo = c;
        }
      } else if (el.name === 'direction' || el.name === 'sound') {
        const sound = el.name === 'sound' ? el : child(el, 'sound');
        const tempo = sound ? Number(sound.attrs.tempo) : NaN;
        const metronome = child(child(el, 'direction-type'), 'metronome');
        const bpm = Number.isFinite(tempo) && tempo > 0 ? tempo : (metronome && txt(metronome, 'beat-unit') === 'quarter' ? num(metronome, 'per-minute') : undefined);
        if (bpm && bpm >= 10 && bpm <= 1000) {
          if (!tempoMap.length || tempoMap[tempoMap.length - 1].bpm !== bpm) {
            if (tempoMap.length) stats.tempoChanges++;
            if (tempoMap.length && tempoMap[tempoMap.length - 1].atQ === cursorQ) tempoMap[tempoMap.length - 1].bpm = bpm;
            else tempoMap.push({ atQ: cursorQ, bpm });
          }
        }
      } else if (el.name === 'backup') {
        cursorQ -= (num(el, 'duration') ?? 0) / divisions;
      } else if (el.name === 'forward') {
        cursorQ += (num(el, 'duration') ?? 0) / divisions;
      } else if (el.name === 'note') {
        const durQ = (num(el, 'duration') ?? 0) / divisions;
        if (child(el, 'grace')) { stats.skippedGrace++; continue; }
        const isChord = Boolean(child(el, 'chord'));
        const onsetQ = isChord ? lastOnsetQ : cursorQ;
        if (!isChord) { lastOnsetQ = cursorQ; cursorQ += durQ; }
        else stats.chords++;
        if (child(el, 'rest')) continue;
        if (child(el, 'unpitched')) { stats.skippedUnpitched++; continue; }
        const pitch = child(el, 'pitch');
        if (!pitch) continue;
        const midi = ((num(pitch, 'octave') ?? 4) + 1) * 12 + (STEP_PC[txt(pitch, 'step') ?? 'C'] ?? 0) + Math.round(num(pitch, 'alter') ?? 0);
        const notations = kids(el, 'notations');
        const technical = notations.map((n) => child(n, 'technical')).find(Boolean);
        const ornaments = notations.map((n) => child(n, 'ornaments')).find(Boolean);
        const str = num(technical, 'string');
        const fret = num(technical, 'fret');
        let technique: TabNoteTechnique | undefined;
        let bendValue: number | undefined;
        // hammer/pull/slide pertencem à nota de DESTINO (type="stop"), como no modelo OnTabs/ASCII
        const isStop = (els: XmlNode[]) => els.some((e) => e.attrs.type === 'stop');
        if (isStop(kids(technical, 'hammer-on'))) technique = 'hammer';
        else if (isStop(kids(technical, 'pull-off'))) technique = 'pull';
        else if (child(technical, 'bend')) { technique = 'bend'; bendValue = (num(child(technical, 'bend'), 'bend-alter') ?? 2) / 2; }
        else if (child(technical, 'harmonic')) technique = 'harmonic';
        else if (/palm\s*mute/i.test(txt(technical, 'other-technical') ?? '') || child(technical, 'palm-mute')) technique = 'palm_mute';
        else if (notations.some((n) => isStop(kids(n, 'slide').concat(kids(n, 'glissando'))))) technique = 'slide';
        else if (child(ornaments, 'wavy-line')?.attrs.type === 'start' || child(ornaments, 'vibrato')) technique = 'vibrato';
        const ties = kids(el, 'tie');
        const dyn = Number(el.attrs.dynamics);
        raws.push({
          onsetQ, durQ, midi,
          str, fret, technique, bendValue,
          velocity: Number.isFinite(dyn) && dyn > 0 ? Math.max(1, Math.min(127, Math.round((dyn / 100) * 90))) : undefined,
          tieStart: ties.some((t) => t.attrs.type === 'start'),
          tieStop: ties.some((t) => t.attrs.type === 'stop'),
        });
        stats.notes++;
      }
      maxCursorQ = Math.max(maxCursorQ, cursorQ);
    }
    const [b, bt] = timeSig.split('/').map(Number);
    measureLenQ = (b * 4) / bt;
    // compasso incompleto (anacruse) ou com conteúdo maior que a fórmula: usa o conteúdo real
    const contentQ = maxCursorQ - measureStartQ;
    if (measure.attrs.implicit === 'yes' && contentQ > 0) measureLenQ = contentQ;
    measureStartQ += Math.max(measureLenQ, contentQ);
  }

  if (!tempoMap.length) { tempoMap.push({ atQ: 0, bpm: 120 }); warnings.push('MusicXML sem andamento; assumido 120 BPM.'); }
  if (tempoMap[0].atQ > 0) tempoMap.unshift({ atQ: 0, bpm: tempoMap[0].bpm });
  const toSec = (q: number) => {
    let sec = 0;
    for (let i = 0; i < tempoMap.length; i++) {
      const seg = tempoMap[i];
      const end = i + 1 < tempoMap.length ? Math.min(q, tempoMap[i + 1].atQ) : q;
      if (end <= seg.atQ) break;
      sec += (end - seg.atQ) * (60 / seg.bpm);
    }
    return sec;
  };

  // Afinação: a do arquivo quando o número de cordas casa com o instrumento
  let tuningMidi = config.defaultTuningMidi;
  if (tuning && tuning.length === config.stringsCount) tuningMidi = tuning;
  else if (tuning) warnings.push(`Afinação do arquivo tem ${tuning.length} cordas; instrumento "${instrument}" tem ${config.stringsCount}. Usada a afinação padrão do instrumento.`);
  else warnings.push('MusicXML sem <staff-tuning>; usada a afinação padrão do instrumento.');
  if (capo) warnings.push(`Capo na casa ${capo}: trastes importados relativos ao capo, como no arquivo.`);
  const stringCount = tuningMidi.length;

  // Junta ligaduras: nota com tie-stop prolonga a nota aberta de mesma altura
  const open = new Map<number, Raw>();
  const merged: Raw[] = [];
  for (const r of raws.sort((a, b) => a.onsetQ - b.onsetQ)) {
    const prev = r.tieStop ? open.get(r.midi) : undefined;
    if (prev) {
      prev.durQ = r.onsetQ + r.durQ - prev.onsetQ;
      stats.tiesMerged++;
      if (!r.tieStart) open.delete(r.midi);
      continue;
    }
    merged.push(r);
    if (r.tieStart) open.set(r.midi, r);
  }

  const notes: TabNoteEvent[] = [];
  for (const r of merged) {
    let str = r.str;
    let fret = r.fret;
    const valid = str !== undefined && fret !== undefined && str >= 1 && str <= stringCount && fret >= 0 && fret <= 36
      && tuningMidi[stringCount - str] + capo + fret === r.midi;
    if (!valid) {
      if (str !== undefined && fret !== undefined) warnings.push(`Posição corda ${str}/casa ${fret} não confere com a altura ${midiToScientific(r.midi)}; posição recalculada.`);
      // Deriva: corda que dá a menor casa possível (≤ maxFret)
      let best: { s: number; f: number } | null = null;
      for (let s = 1; s <= stringCount; s++) {
        const f = r.midi - (tuningMidi[stringCount - s] + capo);
        if (f >= 0 && f <= config.maxFret && (!best || f < best.f)) best = { s, f };
      }
      if (!best) { warnings.push(`Nota ${midiToScientific(r.midi)} fora da extensão do instrumento; ignorada.`); continue; }
      str = best.s; fret = best.f;
      stats.derivedPositions++;
    }
    const n: TabNoteEvent = {
      timestamp: Math.round(toSec(r.onsetQ) * 1e6) / 1e6,
      stringNumber: str,
      fret,
      duration: Math.round((toSec(r.onsetQ + r.durQ) - toSec(r.onsetQ)) * 1e6) / 1e6,
    };
    if (r.technique) n.technique = r.technique;
    if (r.bendValue !== undefined) n.bendValue = r.bendValue;
    if (r.velocity !== undefined) n.velocity = r.velocity;
    notes.push(n);
  }
  if (stats.derivedPositions) warnings.push(`${stats.derivedPositions} nota(s) sem <string>/<fret> válidos: posição derivada da altura (menor casa).`);
  if (stats.skippedGrace) warnings.push(`${stats.skippedGrace} apojatura(s) ignorada(s).`);
  if (stats.skippedUnpitched) warnings.push(`${stats.skippedUnpitched} nota(s) sem altura (percussão) ignorada(s).`);
  if (tempoMap.length > 1) warnings.push(`${tempoMap.length - 1} mudança(s) de andamento aplicadas aos tempos; o campo BPM da tab guarda só o andamento inicial.`);

  const now = new Date().toISOString();
  const durationSeconds = Math.max(toSec(measureStartQ), ...notes.map((n) => n.timestamp + (n.duration ?? 0)), 0);
  const tab: Tab = {
    id: opts.id,
    title: txt(child(score, 'work'), 'work-title') || txt(score, 'movement-title') || 'MusicXML importado',
    artist: kids(child(score, 'identification'), 'creator').find((c) => c.attrs.type === 'composer')?.text.trim() || 'Desconhecido',
    instrument,
    tuning: tuningMidi.map((m) => midiToScientific(m)),
    bpm: tempoMap[0].bpm,
    durationSeconds: Math.round(durationSeconds * 1000) / 1000,
    difficulty: 'intermediate',
    sections: [],
    notes,
    rhythm: { name: 'Importado de MusicXML', timeSignature: timeSig, bpm: tempoMap[0].bpm, strumPattern: [], description: 'Fórmula de compasso lida do arquivo.' },
    createdAt: now,
    updatedAt: now,
    source: 'manual',
  };
  return { tab, warnings, stats };
}

function miscField(score: XmlNode, name: string): string | undefined {
  return kids(child(child(score, 'identification'), 'miscellaneous'), 'miscellaneous-field').find((f) => f.attrs.name === name)?.text.trim();
}
