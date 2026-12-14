// src/engine/tabExport.ts
// OnTabs Universal Tablature Exporter
// Suporte soberano para exportação de Tablatura em ASCII Text, MusicXML 3.1 e Standard MIDI File (SMF Type 0).
// Pure TypeScript - Zero dependências externas de terceiros.

import { Tab } from '@/types/domain';
import { INSTRUMENT_CONFIGS, parseTuningToMidi } from './tunings';
import { resolveStrummingPattern, formatStrummingAscii } from './strummingPattern';
import { exportTabToMusicXml } from './musicXmlCodec';

// -----------------------------------------------------------------------------
// 1. EXPORTADOR ASCII TABLATURE (Com Seção de Levada / Strumming e Acordes)
// -----------------------------------------------------------------------------

export interface TabExportOptions {
  simplified?: boolean;
  includeStrumming?: boolean;
  includeRhythm?: boolean;
}


/**
 * Simplificação rítmica para estudo (Diretiva 006). Agrupa ataques simultâneos (±20 ms) em eventos;
 * mantém todo evento que cai num tempo (semínima, tolerância de 12% do tempo) e, em cada tempo sem
 * ataque exatamente no tempo, o primeiro ataque daquele tempo — assim nenhum tempo com música fica
 * vazio. Acordes nunca são desmontados (o evento inteiro é mantido ou descartado).
 */
export function simplifyNotesForStudy<T extends { timestamp: number }>(notes: T[], bpm: number): T[] {
  const sorted = [...notes].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  const beat = 60 / (bpm > 0 ? bpm : 120);
  const tol = beat * 0.12;
  const events: T[][] = [];
  for (const n of sorted) {
    const last = events[events.length - 1];
    if (last && Math.abs(n.timestamp - last[0].timestamp) <= 0.02) last.push(n);
    else events.push([n]);
  }
  const keep = new Set<T[]>();
  const byBeat = new Map<number, T[][]>();
  for (const ev of events) {
    const t = ev[0].timestamp;
    const nearest = Math.round(t / beat);
    if (Math.abs(t - nearest * beat) <= tol) keep.add(ev);
    const idx = Math.floor((t + tol) / beat);
    if (!byBeat.has(idx)) byBeat.set(idx, []);
    byBeat.get(idx)!.push(ev);
  }
  for (const evs of byBeat.values()) {
    if (!evs.some((e) => keep.has(e))) keep.add(evs[0]);
  }
  return events.filter((e) => keep.has(e)).flat();
}

export function exportToAsciiTab(tab: Tab, options?: TabExportOptions): string {
  const isSimplified = options?.simplified ?? false;
  const instrument = tab.instrument || 'guitar';
  const config = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS['guitar']!;
  const stringCount = config.stringsCount;
  // Afinação da própria tab (antes: sempre a padrão — Drop D/Eb exportavam rótulos errados)
  const effectiveTuning = resolveTabTuningNotes(tab, config.defaultTuningNotes);
  const tuningNotes = [...effectiveTuning].reverse(); // Do mais agudo (1) ao mais grave

  const lines: string[] = [];
  lines.push(`=============================================================================`);
  lines.push(` ON TABS — TABLATURA MUSICAL PROFISSIONAL ${isSimplified ? '(VERSÃO SIMPLIFICADA)' : '(VERSÃO COMPLETA)'}`);
  lines.push(` Título: ${tab.title || 'Sem título'}`);
  lines.push(` Artista: ${tab.artist || 'Desconhecido'}`);
  if (isSimplified) {
    lines.push(` Nota: Versão simplificada para estudo e prática`);
  }
  lines.push(` Instrumento: ${config.name} (${stringCount} cordas)`);
  lines.push(` Afinação: ${effectiveTuning.join(' ')}`);
  lines.push(` Andamento: ${tab.bpm || 120} BPM | Duração: ${tab.durationSeconds || 60}s`);
  lines.push(` Gerado por: OnTabs 2.0 (Inteligência Musical & Tablaturas)`);
  lines.push(`=============================================================================\n`);

  // Seção Rítmica Dedicada de Levada (Ultimate Guitar Style)
  // Só entra no arquivo a levada MEDIDA nas notas; sem evidência, nada é inventado (Diretiva 007)
  const strumming = resolveStrummingPattern(tab.songId || tab.id, tab.title, tab.notes, tab.bpm || 120);
  if (strumming) {
    lines.push(formatStrummingAscii(strumming));
    lines.push('');
  }

  // Lista de Acordes
  if (tab.chords && tab.chords.length > 0) {
    const uniqueChords = Array.from(new Set(tab.chords.map((c) => c.name)));
    lines.push(`Acordes Utilizados: ${uniqueChords.join('   ·   ')}`);
    lines.push('-----------------------------------------------------------------------------\n');
  }

  let notes = [...(tab.notes || [])].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

  if (isSimplified) {
    // Diretiva 006: antes descartava uma nota sim, outra não (idx % 2), sem relação com o ritmo —
    // podia remover a nota do tempo 1 e manter uma semicolcheia. Agora a regra é rítmica e determinística.
    const total = notes.length;
    notes = simplifyNotesForStudy(notes, tab.bpm || 120);
    lines.push(`Simplificação: ${notes.length} de ${total} notas mantidas (regra: ataques nos tempos + 1º ataque de cada tempo; acordes inteiros).`);
    lines.push('');
  }

  if (notes.length === 0) {
    lines.push(`(Nenhuma nota registrada nesta tablatura)`);
    return lines.join('\n');
  }

  // Agrupa notas em blocos de 4 compassos ou ~8 a 16 segundos por linha
  const duration = tab.durationSeconds || Math.max(60, notes[notes.length - 1].timestamp + 4);
  const blockDuration = 8.0; // 8 segundos por bloco visual
  const numBlocks = Math.ceil(duration / blockDuration);

  let collisions = 0;
  for (let b = 0; b < numBlocks; b++) {
    const blockStart = b * blockDuration;
    const blockEnd = blockStart + blockDuration;
    const blockNotes = notes.filter((n) => n.timestamp >= blockStart && n.timestamp < blockEnd);

    if (blockNotes.length === 0 && b > 0 && b === numBlocks - 1) continue;

    lines.push(`[${formatTime(blockStart)} - ${formatTime(blockEnd)}]`);

    // Grade de caracteres: 64 colunas de tempo
    const columns = 64;
    const grid: string[][] = Array.from({ length: stringCount }, () => new Array(columns).fill('-'));

    for (const n of blockNotes) {
      const stringIdx = (n.stringNumber !== undefined ? n.stringNumber : (n.strings ? n.strings[0] : 1)) - 1;
      if (stringIdx >= 0 && stringIdx < stringCount) {
        const relTime = (n.timestamp - blockStart) / blockDuration;
        const col = Math.min(columns - 2, Math.max(0, Math.floor(relTime * columns)));
        const fretStr = String(n.fret !== undefined ? n.fret : 0);
        if (grid[stringIdx][col] !== '-') collisions++;

        for (let charIdx = 0; charIdx < fretStr.length; charIdx++) {
          if (col + charIdx < columns) {
            grid[stringIdx][col + charIdx] = fretStr[charIdx];
          }
        }
      }
    }

    for (let s = 0; s < stringCount; s++) {
      const noteLabel = (tuningNotes[s] || `C${s + 1}`).padEnd(3, ' ');
      lines.push(`${noteLabel}|${grid[s].join('')}|`);
    }
    lines.push('');
  }

  if (collisions > 0) {
    // Resolução da grade: 8 s / 64 colunas = 125 ms. Notas mais próximas que isso na mesma corda se sobrepõem.
    lines.push(`AVISO: ${collisions} nota(s) sobrepostas na grade ASCII (resolução de 125 ms). Use MIDI ou MusicXML para fidelidade rítmica completa.`);
  }

  return lines.join('\n');
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

// -----------------------------------------------------------------------------
// 2. EXPORTADOR MUSICXML 3.1
// -----------------------------------------------------------------------------

/**
 * Diretiva 006: o exportador anterior gravava TODA nota como semínima, ignorava o momento do ataque,
 * não marcava acordes e descartava técnicas — a partitura não tinha o ritmo da tab. A implementação
 * agora vive em musicXmlCodec.ts, com importador e teste de ida e volta.
 */
export function exportToMusicXml(tab: Tab): string {
  return exportTabToMusicXml(tab);
}


// -----------------------------------------------------------------------------
// 3. EXPORTADOR STANDARD MIDI FILE (TYPE 0)
// -----------------------------------------------------------------------------

export function exportToMidi(tab: Tab): Uint8Array {
  const bpm = tab.bpm || 120;
  const instrument = tab.instrument || 'guitar';
  const config = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS['guitar']!;
  const stringCount = config.stringsCount;

  // Afinação da própria tab (antes: sempre a padrão — Drop D/Eb exportavam alturas erradas)
  const tuningMidi = resolveTabTuningMidi(tab, config.defaultTuningMidi);

  const notes = [...(tab.notes || [])]
    .filter((n) => !n.isRest)
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

  // Ticks per quarter note (PPQ)
  const ppq = 480;
  const microsecondsPerBeat = Math.round(60000000 / bpm);

  // Lista de eventos MIDI com timestamp em ticks
  interface RawMidiEvent {
    tick: number;
    bytes: number[];
  }

  const rawEvents: RawMidiEvent[] = [];

  // Tempo meta-event em t=0
  const tB0 = (microsecondsPerBeat >> 16) & 0xff;
  const tB1 = (microsecondsPerBeat >> 8) & 0xff;
  const tB2 = microsecondsPerBeat & 0xff;
  rawEvents.push({
    tick: 0,
    bytes: [0xff, 0x51, 0x03, tB0, tB1, tB2],
  });

  // Program Change (Canal 0: 25 = Steel Guitar, 33 = Electric Bass Finger)
  const program = instrument === 'bass' ? 33 : 25;
  rawEvents.push({
    tick: 0,
    bytes: [0xc0, program],
  });

  // Converte notas em pares Note-On e Note-Off
  for (const n of notes) {
    const strNum = n.stringNumber !== undefined ? n.stringNumber : (n.strings ? n.strings[0] : 1);
    const fret = n.fret !== undefined ? n.fret : 0;
    const midiPitch = (tuningMidi[stringCount - strNum] ?? 40) + fret;
    const clampedPitch = Math.max(0, Math.min(127, midiPitch));

    const secondsPerTick = 60 / (bpm * ppq);
    const startTick = Math.max(0, Math.round(n.timestamp / secondsPerTick));
    const durationTicks = Math.max(ppq / 4, Math.round((n.duration || 0.4) / secondsPerTick));
    const endTick = startTick + durationTicks;

    // Note On (velocity 96)
    rawEvents.push({
      tick: startTick,
      bytes: [0x90, clampedPitch, 96],
    });

    // Note Off (velocity 0)
    rawEvents.push({
      tick: endTick,
      bytes: [0x80, clampedPitch, 0],
    });
  }

  // Ordena eventos por tick; no MESMO tick: meta/programa, depois Note-Off, depois Note-On.
  // Antes a ordem no empate era arbitrária: uma nota repetida podia ter o Note-Off da anterior
  // depois do Note-On da nova, cortando-a imediatamente.
  const rank = (b: number[]) => (b[0] === 0xff || (b[0] & 0xf0) === 0xc0 ? 0 : (b[0] & 0xf0) === 0x80 ? 1 : 2);
  rawEvents.sort((a, b) => a.tick - b.tick || rank(a.bytes) - rank(b.bytes));

  // End of Track
  const lastTick = rawEvents.length > 0 ? rawEvents[rawEvents.length - 1].tick + ppq : ppq;
  rawEvents.push({
    tick: lastTick,
    bytes: [0xff, 0x2f, 0x00],
  });

  // Serializa track com Delta Times em Variable Length Quantity (VLQ)
  const trackBytes: number[] = [];
  let currentTick = 0;

  for (const ev of rawEvents) {
    const delta = Math.max(0, ev.tick - currentTick);
    currentTick = ev.tick;

    // Converte delta para VLQ
    const vlq = toVlq(delta);
    trackBytes.push(...vlq);
    trackBytes.push(...ev.bytes);
  }

  // Header chunk: 'MThd', length 6, format 0, 1 track, ppq
  const header: number[] = [
    0x4d, 0x54, 0x68, 0x64, // 'MThd'
    0x00, 0x00, 0x00, 0x06, // length 6
    0x00, 0x00,             // format 0
    0x00, 0x01,             // 1 track
    (ppq >> 8) & 0xff, ppq & 0xff,
  ];

  // Track chunk: 'MTrk', length, trackBytes
  const trackLength = trackBytes.length;
  const trackHeader: number[] = [
    0x4d, 0x54, 0x72, 0x6b, // 'MTrk'
    (trackLength >> 24) & 0xff,
    (trackLength >> 16) & 0xff,
    (trackLength >> 8) & 0xff,
    trackLength & 0xff,
  ];

  return new Uint8Array([...header, ...trackHeader, ...trackBytes]);
}

/** Afinação (nomes) efetiva da tab: tab.tuning quando válida em notação científica; senão a padrão. */
export function resolveTabTuningNotes(tab: Tab, fallback: string[]): string[] {
  const t = tab.tuning;
  if (!Array.isArray(t) || t.length !== fallback.length) return fallback;
  try {
    parseTuningToMidi(t);
    return t;
  } catch {
    return fallback;
  }
}

/** Afinação MIDI efetiva da tab: usa tab.tuning (notação científica) quando válida; senão a padrão. */
export function resolveTabTuningMidi(tab: Tab, fallback: number[]): number[] {
  const t = tab.tuning;
  if (!Array.isArray(t) || t.length !== fallback.length) return fallback;
  try {
    return parseTuningToMidi(t);
  } catch {
    return fallback;
  }
}

function toVlq(value: number): number[] {
  const buffer: number[] = [];
  let val = value & 0x0fffffff;
  buffer.push(val & 0x7f);

  while ((val >>= 7)) {
    buffer.unshift((val & 0x7f) | 0x80);
  }

  return buffer;
}

// -----------------------------------------------------------------------------
// 4. EXPORTAÇÃO BINÁRIA DIRETA PARA PDF (Formato Canônico PDF 1.4 Puro)
// -----------------------------------------------------------------------------

function escapePdfString(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function exportToPdf(tab: Tab, options?: TabExportOptions): Uint8Array {
  const ascii = exportToAsciiTab(tab, options);
  const rawLines = ascii.split('\n');

  const title = tab.title || 'Tablatura';
  const artist = tab.artist || 'OnTabs';
  const instrument = tab.instrument || 'guitar';
  const config = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS['guitar']!;

  // Paginação: ~60 linhas de tablatura por página A4 (595.28 x 841.89 pt)
  const linesPerPage = 58;
  const pagesData: string[][] = [];
  let currentChunk: string[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    currentChunk.push(rawLines[i]);
    if (currentChunk.length >= linesPerPage || i === rawLines.length - 1) {
      pagesData.push(currentChunk);
      currentChunk = [];
    }
  }

  if (pagesData.length === 0) pagesData.push(['(Tablatura vazia)']);

  const pageCount = pagesData.length;
  // Estrutura de objetos PDF:
  // Obj 1: Catalog
  // Obj 2: Pages
  // Obj 3: Font Courier (F1)
  // Obj 4: Font Helvetica-Bold (F2)
  // Páginas: Obj (5 + i) para página i (i in 0..pageCount-1)
  // Streams: Obj (5 + pageCount + i) para stream de conteúdo da página i
  const objects: { id: number; content: string }[] = [];

  const catalogObjId = 1;
  const pagesObjId = 2;
  const fontCourierObjId = 3;
  const fontHelveticaObjId = 4;
  const firstPageObjId = 5;
  const firstStreamObjId = 5 + pageCount;

  // Fontes
  objects.push({ id: fontCourierObjId, content: `<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>` });
  objects.push({ id: fontHelveticaObjId, content: `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>` });

  const pageObjIds: number[] = [];
  for (let p = 0; p < pageCount; p++) {
    pageObjIds.push(firstPageObjId + p);
  }

  // Catalog e Pages
  objects.push({ id: catalogObjId, content: `<< /Type /Catalog /Pages ${pagesObjId} 0 R >>` });
  objects.push({
    id: pagesObjId,
    content: `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`,
  });

  // Streams de cada página
  for (let p = 0; p < pageCount; p++) {
    const lines = pagesData[p];
    let streamText = '';

    // Barra superior decorativa verde OnTabs
    streamText += `0.06 0.72 0.51 rg\n`; // Cor #10b981
    streamText += `36 816 523 4 re\n`;
    streamText += `f\n`;

    // Cabeçalho da Primeira Página
    if (p === 0) {
      streamText += `BT\n`;
      streamText += `/F2 15 Tf\n`;
      streamText += `0 0 0 rg\n`;
      streamText += `36 790 Td\n`;
      streamText += `(${escapePdfString(title)}) Tj\n`;
      streamText += `/F2 10 Tf\n`;
      streamText += `0.4 0.4 0.4 rg\n`;
      streamText += `0 -16 Td\n`;
      streamText += `(${escapePdfString(`${artist} · ${config.name} (${tab.bpm || 120} BPM) · OnTabs 2.0`)}) Tj\n`;
      streamText += `ET\n`;

      // Linhas de Tablatura Courier
      streamText += `BT\n`;
      streamText += `/F1 7.5 Tf\n`;
      streamText += `0.1 0.1 0.1 rg\n`;
      streamText += `36 750 Td\n`;
      streamText += `9 TL\n`; // Leading de 9pt

      for (let l = 0; l < lines.length; l++) {
        streamText += `(${escapePdfString(lines[l])}) '\n`;
      }
      streamText += `ET\n`;
    } else {
      // Páginas subsequentes
      streamText += `BT\n`;
      streamText += `/F2 9 Tf\n`;
      streamText += `0.4 0.4 0.4 rg\n`;
      streamText += `36 800 Td\n`;
      streamText += `(${escapePdfString(`${title} — ${artist} (Página ${p + 1} de ${pageCount})`)}) Tj\n`;
      streamText += `ET\n`;

      streamText += `BT\n`;
      streamText += `/F1 7.5 Tf\n`;
      streamText += `0.1 0.1 0.1 rg\n`;
      streamText += `36 775 Td\n`;
      streamText += `9 TL\n`;

      for (let l = 0; l < lines.length; l++) {
        streamText += `(${escapePdfString(lines[l])}) '\n`;
      }
      streamText += `ET\n`;
    }

    const streamObjId = firstStreamObjId + p;
    const streamLen = Buffer.byteLength(streamText, 'ascii');
    objects.push({
      id: streamObjId,
      content: `<< /Length ${streamLen} >>\nstream\n${streamText}\nendstream`,
    });

    // Page Object
    objects.push({
      id: pageObjIds[p],
      content: `<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 ${fontCourierObjId} 0 R /F2 ${fontHelveticaObjId} 0 R >> >> /Contents ${streamObjId} 0 R >>`,
    });
  }

  // Ordena objetos por ID crescente
  objects.sort((a, b) => a.id - b.id);

  // Serializa arquivo com tabela de XRef precisa
  let pdf = `%PDF-1.4\n%\xe2\xe3\xcf\xd3\n`;
  const offsets: number[] = [0]; // offset do objeto 0

  for (const obj of objects) {
    offsets[obj.id] = Buffer.byteLength(pdf, 'ascii');
    pdf += `${obj.id} 0 obj\n${obj.content}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n`;
  pdf += `0 ${objects.length + 1}\n`;
  pdf += `0000000000 65535 f \n`;

  for (let id = 1; id <= objects.length; id++) {
    const off = offsets[id] || 0;
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }

  pdf += `trailer\n`;
  pdf += `<< /Size ${objects.length + 1} /Root ${catalogObjId} 0 R >>\n`;
  pdf += `startxref\n`;
  pdf += `${xrefOffset}\n`;
  pdf += `%%EOF\n`;

  // Converte para Uint8Array
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

// -----------------------------------------------------------------------------
// 5. DOWNLOAD BROWSER HELPER & HTML/PDF PRINT LAYOUT
// -----------------------------------------------------------------------------

export function exportToPrintableHtml(tab: Tab, options?: TabExportOptions): string {
  const ascii = exportToAsciiTab(tab, options);
  const title = tab.title || 'Tablatura';
  const artist = tab.artist || 'OnTabs';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>${title} — ${artist} | OnTabs</title>
  <style>
    @page { margin: 1.5cm; size: A4 portrait; }
    body {
      font-family: 'Courier New', Courier, monospace;
      font-size: 11pt;
      line-height: 1.4;
      color: #000;
      background: #fff;
      padding: 20px;
    }
    h1 { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 20pt; margin: 0 0 4px 0; }
    h2 { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 13pt; color: #555; margin: 0 0 16px 0; font-weight: normal; }
    pre {
      white-space: pre-wrap;
      word-break: break-all;
      background: #fdfdfd;
      border: 1px solid #e0e0e0;
      padding: 16px;
      border-radius: 6px;
    }
    @media print {
      pre { border: none; padding: 0; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom: 20px; padding: 10px; background: #f0fdf4; border: 1px solid #86efac; border-radius: 6px;">
    <strong>OnTabs 2.0:</strong> Pressione <code>Ctrl + P</code> ou use o botão abaixo para salvar em PDF ou imprimir.
    <button onclick="window.print()" style="margin-left: 12px; padding: 6px 14px; background: #16a34a; color: #fff; border: none; border-radius: 4px; font-weight: bold; cursor: pointer;">Imprimir / Salvar PDF</button>
  </div>
  <h1>${title}</h1>
  <h2>${artist} · Tablatura e Levada Oficial OnTabs</h2>
  <pre>${ascii}</pre>
</body>
</html>`;
}

export function printTabToPdf(tab: Tab, options?: TabExportOptions): void {
  if (typeof window === 'undefined') return;
  const html = exportToPrintableHtml(tab, options);
  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
  }
}

export function downloadFile(content: string | Uint8Array, filename: string, mimeType: string): void {
  if (typeof window === 'undefined') return;

  const blob = typeof content === 'string'
    ? new Blob([content], { type: mimeType })
    : new Blob([content as unknown as BlobPart], { type: mimeType });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exporta a tablatura/cifra para o formato padrão ChordPro (.cho / .chopro).
 */
export function exportToChordPro(tab: Tab): string {
  const lines: string[] = [
    `{title: ${tab.title || 'Sem Título'}}`,
    `{artist: ${tab.artist || 'Artista Desconhecido'}}`,
    `{tempo: ${tab.bpm || 120}}`,
  ];
  if (tab.key) lines.push(`{key: ${tab.key}}`);
  const capoVal = (tab as { capo?: number }).capo;
  if (capoVal && capoVal > 0) lines.push(`{capo: ${capoVal}}`);
  lines.push('');

  const chords = tab.chords || [];
  if (chords.length > 0) {
    const chordLine = chords.map((c) => `[${c.name}]`).join(' ');
    lines.push('{start_of_verse: Acordes Detectados}');
    lines.push(chordLine);
    lines.push('{end_of_verse}');
  } else {
    lines.push('{comment: Nenhum evento de acorde registrado}');
  }
  return lines.join('\n');
}