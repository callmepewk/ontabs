// src/engine/tabExport.ts
// OnTabs Universal Tablature Exporter
// Suporte soberano para exportação de Tablatura em ASCII Text, MusicXML 3.1 e Standard MIDI File (SMF Type 0).
// Pure TypeScript - Zero dependências externas de terceiros.

import { Tab, TabNoteEvent } from '@/types/domain';
import { INSTRUMENT_CONFIGS } from './tunings';
import { getSongStrummingPattern, formatStrummingAscii } from './strummingPattern';

// -----------------------------------------------------------------------------
// 1. EXPORTADOR ASCII TABLATURE (Com Seção de Levada / Strumming e Acordes)
// -----------------------------------------------------------------------------

export interface TabExportOptions {
  simplified?: boolean;
  includeStrumming?: boolean;
  includeRhythm?: boolean;
}

export function exportToAsciiTab(tab: Tab, options?: TabExportOptions): string {
  const isSimplified = options?.simplified ?? false;
  const instrument = tab.instrument || 'guitar';
  const config = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS['guitar']!;
  const stringCount = config.stringsCount;
  const tuningNotes = [...config.defaultTuningNotes].reverse(); // Do mais agudo (1) ao mais grave

  const lines: string[] = [];
  lines.push(`=============================================================================`);
  lines.push(` ON TABS — TABLATURA MUSICAL PROFISSIONAL ${isSimplified ? '(VERSÃO SIMPLIFICADA)' : '(VERSÃO COMPLETA)'}`);
  lines.push(` Título: ${tab.title || 'Sem título'}`);
  lines.push(` Artista: ${tab.artist || 'Desconhecido'}`);
  if (isSimplified) {
    lines.push(` Nota: Versão simplificada para estudo e prática`);
  }
  lines.push(` Instrumento: ${config.name} (${stringCount} cordas)`);
  lines.push(` Afinação: ${config.defaultTuningNotes.join(' ')}`);
  lines.push(` Andamento: ${tab.bpm || 120} BPM | Duração: ${tab.durationSeconds || 60}s`);
  lines.push(` Gerado por: OnTabs 2.0 (Inteligência Musical & Tablaturas)`);
  lines.push(`=============================================================================\n`);

  // Seção Rítmica Dedicada de Levada (Ultimate Guitar Style)
  const strumming = getSongStrummingPattern(tab.songId || tab.id, tab.title);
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
    // Versão simplificada: mantém notas principais nos tempos fortes
    notes = notes.filter((_, idx) => idx % 2 === 0);
  }

  if (notes.length === 0) {
    lines.push(`(Nenhuma nota registrada nesta tablatura)`);
    return lines.join('\n');
  }

  // Agrupa notas em blocos de 4 compassos ou ~8 a 16 segundos por linha
  const duration = tab.durationSeconds || Math.max(60, notes[notes.length - 1].timestamp + 4);
  const blockDuration = 8.0; // 8 segundos por bloco visual
  const numBlocks = Math.ceil(duration / blockDuration);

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

export function exportToMusicXml(tab: Tab): string {
  const title = escapeXml(tab.title || 'OnTabs Score');
  const artist = escapeXml(tab.artist || 'OnTabs Artist');
  const bpm = tab.bpm || 120;
  const instrument = tab.instrument || 'guitar';
  const config = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS['guitar']!;
  const stringCount = config.stringsCount;

  const notes = [...(tab.notes || [])].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

  let measuresXml = '';
  const secondsPerBeat = 60 / bpm;
  const beatsPerMeasure = 4;
  const measureDuration = secondsPerBeat * beatsPerMeasure;
  const totalMeasures = Math.max(1, Math.ceil((tab.durationSeconds || 60) / measureDuration));

  let noteCursor = 0;

  for (let m = 1; m <= totalMeasures; m++) {
    const measureEnd = m * measureDuration;

    measuresXml += `    <measure number="${m}">\n`;
    if (m === 1) {
      measuresXml += `      <attributes>\n`;
      measuresXml += `        <divisions>4</divisions>\n`;
      measuresXml += `        <key><fifths>0</fifths></key>\n`;
      measuresXml += `        <time><beats>4</beats><beat-type>4</beat-type></time>\n`;
      measuresXml += `        <clef><sign>TAB</sign><line>5</line></clef>\n`;
      measuresXml += `        <staff-details>\n`;
      measuresXml += `          <staff-lines>${stringCount}</staff-lines>\n`;
      for (let s = 1; s <= stringCount; s++) {
        const midi = config.defaultTuningMidi[stringCount - s] || 40;
        const step = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'][midi % 12];
        const oct = Math.floor(midi / 12) - 1;
        measuresXml += `          <staff-tuning line="${s}"><tuning-step>${step}</tuning-step><tuning-octave>${oct}</tuning-octave></staff-tuning>\n`;
      }
      measuresXml += `        </staff-details>\n`;
      measuresXml += `      </attributes>\n`;
      measuresXml += `      <direction placement="above">\n`;
      measuresXml += `        <sound tempo="${bpm}"/>\n`;
      measuresXml += `      </direction>\n`;
    }

    const currentNotes: TabNoteEvent[] = [];
    while (noteCursor < notes.length && notes[noteCursor].timestamp < measureEnd) {
      currentNotes.push(notes[noteCursor]);
      noteCursor++;
    }

    if (currentNotes.length === 0) {
      // Compasso vazio (Pausa de semibreve)
      measuresXml += `      <note>\n`;
      measuresXml += `        <rest/>\n`;
      measuresXml += `        <duration>16</duration>\n`;
      measuresXml += `        <voice>1</voice>\n`;
      measuresXml += `        <type>whole</type>\n`;
      measuresXml += `      </note>\n`;
    } else {
      for (const n of currentNotes) {
        const strNum = n.stringNumber !== undefined ? n.stringNumber : (n.strings ? n.strings[0] : 1);
        const fret = n.fret !== undefined ? n.fret : 0;
        const midi = (config.defaultTuningMidi[stringCount - strNum] || 40) + fret;
        const step = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'][midi % 12];
        const alter = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0][midi % 12];
        const oct = Math.floor(midi / 12) - 1;

        measuresXml += `      <note>\n`;
        measuresXml += `        <pitch>\n`;
        measuresXml += `          <step>${step}</step>\n`;
        if (alter !== 0) measuresXml += `          <alter>${alter}</alter>\n`;
        measuresXml += `          <octave>${oct}</octave>\n`;
        measuresXml += `        </pitch>\n`;
        measuresXml += `        <duration>4</duration>\n`;
        measuresXml += `        <voice>1</voice>\n`;
        measuresXml += `        <type>quarter</type>\n`;
        measuresXml += `        <notations>\n`;
        measuresXml += `          <technical>\n`;
        measuresXml += `            <string>${strNum}</string>\n`;
        measuresXml += `            <fret>${fret}</fret>\n`;
        measuresXml += `          </technical>\n`;
        measuresXml += `        </notations>\n`;
        measuresXml += `      </note>\n`;
      }
    }

    measuresXml += `    </measure>\n`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work>
    <work-title>${title}</work-title>
  </work>
  <identification>
    <creator type="composer">${artist}</creator>
    <encoding>
      <software>OnTabs Music Intelligence Engine</software>
      <encoding-date>${new Date().toISOString().slice(0, 10)}</encoding-date>
    </encoding>
  </identification>
  <part-list>
    <score-part id="P1">
      <part-name>${config.name}</part-name>
    </score-part>
  </part-list>
  <part id="P1">
${measuresXml}  </part>
</score-partwise>`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// -----------------------------------------------------------------------------
// 3. EXPORTADOR STANDARD MIDI FILE (TYPE 0)
// -----------------------------------------------------------------------------

export function exportToMidi(tab: Tab): Uint8Array {
  const bpm = tab.bpm || 120;
  const instrument = tab.instrument || 'guitar';
  const config = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS['guitar']!;
  const stringCount = config.stringsCount;

  const notes = [...(tab.notes || [])].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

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
    const midiPitch = (config.defaultTuningMidi[stringCount - strNum] || 40) + fret;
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

  // Ordena eventos por tick
  rawEvents.sort((a, b) => a.tick - b.tick);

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