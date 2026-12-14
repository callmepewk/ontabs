// src/engine/__tests__/exportFidelity.test.ts
// Teste de Homologação de Exportação Universal em Disco (MIDI binário SMF Type 0, MusicXML 3.1, ASCII Tab e HTML)
// Validação de integridade de bytes, cabeçalhos de arquivo e ausência de stubs vazios.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  exportToMidi,
  exportToMusicXml,
  exportToAsciiTab,
  exportToPrintableHtml,
  exportToPdf,
} from '../tabExport';
import { Tab } from '@/types/domain';

describe('ONTABS — Universal Tablature Exporter & Physical File Fidelity', () => {
  let tempExportDir: string;

  // Tablatura representativa de teste com acordes, notas individuais, afinação padrão e levada
  const testTab: Tab = {
    id: 'tab_export_homologation_001',
    songId: 'song_export_test',
    title: 'Samba Rock de Ensaio',
    artist: 'OnTabs Acoustic Trio',
    instrument: 'guitar',
    bpm: 120,
    durationSeconds: 16,
    difficulty: 'intermediate',
    source: 'upload',
    tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    sections: [
      { id: 'sec_intro', name: 'Intro', startTime: 0, endTime: 8 },
      { id: 'sec_verse', name: 'Verso', startTime: 8, endTime: 16 },
    ],
    chords: [
      { name: 'C', timestamp: 0, frets: ['x', 3, 2, 0, 1, 0] },
      { name: 'G', timestamp: 4, frets: [3, 2, 0, 0, 3, 3] },
      { name: 'Am', timestamp: 8, frets: ['x', 0, 2, 2, 1, 0] },
      { name: 'F', timestamp: 12, frets: [1, 3, 3, 2, 1, 1] },
    ],
    notes: [
      // Compasso 1 (C)
      { timestamp: 0.0, stringNumber: 5, fret: 3, duration: 0.5 }, // C3 (Midi 48)
      { timestamp: 0.5, stringNumber: 4, fret: 2, duration: 0.5 }, // E3 (Midi 52)
      { timestamp: 1.0, stringNumber: 3, fret: 0, duration: 0.5 }, // G3 (Midi 55)
      { timestamp: 1.5, stringNumber: 2, fret: 1, duration: 0.5 }, // C4 (Midi 60)
      { timestamp: 2.0, stringNumber: 1, fret: 0, duration: 1.0 }, // E4 (Midi 64)
      // Compasso 2 (G)
      { timestamp: 4.0, stringNumber: 6, fret: 3, duration: 0.5 }, // G2 (Midi 43)
      { timestamp: 4.5, stringNumber: 5, fret: 2, duration: 0.5 }, // B2 (Midi 47)
      { timestamp: 5.0, stringNumber: 4, fret: 0, duration: 0.5 }, // D3 (Midi 50)
      { timestamp: 5.5, stringNumber: 1, fret: 3, duration: 1.0 }, // G4 (Midi 67)
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  beforeAll(() => {
    tempExportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-export-fidelity-'));
  });

  afterAll(() => {
    try {
      if (fs.existsSync(tempExportDir)) {
        fs.rmSync(tempExportDir, { recursive: true, force: true });
      }
    } catch {
      // Ignora erro de limpeza no Windows temp
    }
  });

  it('1. Exportação MIDI: gera arquivo binário SMF Type 0 válido em disco com cabeçalhos MThd e MTrk', () => {
    const midiBytes = exportToMidi(testTab);
    expect(midiBytes).toBeInstanceOf(Uint8Array);
    expect(midiBytes.length).toBeGreaterThan(64); // Arquivo SMF real

    const filePath = path.join(tempExportDir, 'ensaio.mid');
    fs.writeFileSync(filePath, Buffer.from(midiBytes));

    expect(fs.existsSync(filePath)).toBe(true);
    const stats = fs.statSync(filePath);
    expect(stats.size).toBe(midiBytes.length);
    expect(stats.size).toBeGreaterThan(100);

    // Validação forense dos bytes binários do cabeçalho SMF:
    const fileBuf = fs.readFileSync(filePath);

    // Header Chunk 'MThd'
    const mthdMagic = fileBuf.toString('ascii', 0, 4);
    expect(mthdMagic).toBe('MThd');

    // Header length deve ser exatamente 6 bytes (Big Endian 00 00 00 06)
    const headerLength = fileBuf.readUInt32BE(4);
    expect(headerLength).toBe(6);

    // Formato SMF: 0 (single-track)
    const format = fileBuf.readUInt16BE(8);
    expect(format).toBe(0);

    // Número de faixas: 1
    const trackCount = fileBuf.readUInt16BE(10);
    expect(trackCount).toBe(1);

    // PPQ (Division): padrão 480
    const division = fileBuf.readUInt16BE(12);
    expect(division).toBe(480);

    // Track Chunk 'MTrk' a partir do byte 14
    const mtrkMagic = fileBuf.toString('ascii', 14, 18);
    expect(mtrkMagic).toBe('MTrk');

    // Comprimento da trilha
    const trackLength = fileBuf.readUInt32BE(18);
    expect(trackLength).toBeGreaterThan(0);
    expect(trackLength + 22).toBe(fileBuf.length);

    // Presença de eventos MIDI Note-On (0x90) e Note-Off (0x80)
    let hasNoteOn = false;
    let hasNoteOff = false;
    for (let i = 22; i < fileBuf.length; i++) {
      if (fileBuf[i] === 0x90) hasNoteOn = true;
      if (fileBuf[i] === 0x80) hasNoteOff = true;
    }
    expect(hasNoteOn).toBe(true);
    expect(hasNoteOff).toBe(true);

    // Presença de End of Track (0xFF 0x2F 0x00) nos 3 últimos bytes
    const lastThree = [fileBuf[fileBuf.length - 3], fileBuf[fileBuf.length - 2], fileBuf[fileBuf.length - 1]];
    expect(lastThree).toEqual([0xff, 0x2f, 0x00]);
  });

  it('2. Exportação MusicXML 3.1: gera documento XML canônico bem-formado em disco com notação e tablatura', () => {
    const xmlContent = exportToMusicXml(testTab);
    expect(typeof xmlContent).toBe('string');
    expect(xmlContent.length).toBeGreaterThan(200);

    const filePath = path.join(tempExportDir, 'ensaio.musicxml');
    fs.writeFileSync(filePath, xmlContent, 'utf-8');

    expect(fs.existsSync(filePath)).toBe(true);
    const readXml = fs.readFileSync(filePath, 'utf-8');

    // Validação de cabeçalho e DTD padrão da W3C / Recordare MusicXML
    expect(readXml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(readXml).toContain('<!DOCTYPE score-partwise');
    expect(readXml).toContain('<score-partwise version="3.1">');

    // Validação de metadados da obra
    expect(readXml).toContain(`<work-title>${testTab.title}</work-title>`);
    expect(readXml).toContain(`<creator type="composer">${testTab.artist}</creator>`);

    // Validação de Part-List
    expect(readXml).toContain('<part-list>');
    expect(readXml).toContain('<score-part id="P1">');
    expect(readXml).toContain('<part-name>Guitarra Elétrica</part-name>');

    // Validação de atributos musicais (compasso 4/4, divisões, clave TAB e Clave de Sol)
    // Diretiva 006: 12 divisões por semínima (antes 4) para representar tercinas além de semicolcheias
    expect(readXml).toContain('<divisions>12</divisions>');
    expect(readXml).toContain('<beats>4</beats>');
    expect(readXml).toContain('<beat-type>4</beat-type>');

    // Validação técnica de corda e traste (<technical><string> e <fret>)
    expect(readXml).toContain('<technical>');
    expect(readXml).toContain('<fret>');
    expect(readXml).toContain('<string>');
  });

  it('3. Exportação ASCII Tablature: gera tablatura de texto profissional com 6 cordas e levada rítmica', () => {
    const asciiContent = exportToAsciiTab(testTab);
    expect(typeof asciiContent).toBe('string');
    expect(asciiContent.length).toBeGreaterThan(150);

    const filePath = path.join(tempExportDir, 'ensaio.txt');
    fs.writeFileSync(filePath, asciiContent, 'utf-8');

    expect(fs.existsSync(filePath)).toBe(true);
    const readAscii = fs.readFileSync(filePath, 'utf-8');

    // Cabeçalho de autoridade OnTabs
    expect(readAscii).toContain('ON TABS — TABLATURA MUSICAL PROFISSIONAL');
    expect(readAscii).toContain(`Título: ${testTab.title}`);
    expect(readAscii).toContain(`Artista: ${testTab.artist}`);
    expect(readAscii).toContain('Instrumento: Guitarra Elétrica (6 cordas)');
    expect(readAscii).toContain('Andamento: 120 BPM');

    // As 6 cordas com afinação científica (E4, B3, G3, D3, A2, E2)
    expect(readAscii).toContain('E4 |');
    expect(readAscii).toContain('B3 |');
    expect(readAscii).toContain('G3 |');
    expect(readAscii).toContain('D3 |');
    expect(readAscii).toContain('A2 |');
    expect(readAscii).toContain('E2 |');

    // Trastes posicionados nas cordas
    expect(readAscii).toContain('3');
    expect(readAscii).toContain('2');
  });

  it('4. Exportação HTML / PDF Printable: gera layout para impressão vetorial direta em folha A4', () => {
    const htmlContent = exportToPrintableHtml(testTab);
    expect(typeof htmlContent).toBe('string');

    const filePath = path.join(tempExportDir, 'ensaio.html');
    fs.writeFileSync(filePath, htmlContent, 'utf-8');

    expect(fs.existsSync(filePath)).toBe(true);
    const readHtml = fs.readFileSync(filePath, 'utf-8');

    expect(readHtml).toContain('<!DOCTYPE html>');
    expect(readHtml).toContain('@page { margin: 1.5cm; size: A4 portrait; }');
    expect(readHtml).toContain('window.print()');
    expect(readHtml).toContain(testTab.title);
    expect(readHtml).toContain(testTab.artist);
  });

  it('5. Exportação PDF Binário Canônico (%PDF-1.4): grava e reabre arquivo PDF físico em disco com cabeçalho binário, catálogo, fontes e %%EOF', () => {
    const pdfBytes = exportToPdf(testTab);
    expect(pdfBytes).toBeInstanceOf(Uint8Array);
    expect(pdfBytes.length).toBeGreaterThan(500);

    const filePath = path.join(tempExportDir, 'ensaio.pdf');
    fs.writeFileSync(filePath, Buffer.from(pdfBytes));

    expect(fs.existsSync(filePath)).toBe(true);
    const stats = fs.statSync(filePath);
    expect(stats.size).toBe(pdfBytes.length);
    expect(stats.size).toBeGreaterThan(500);

    // Reabertura e validação física dos bytes binários do documento PDF
    const fileBuf = fs.readFileSync(filePath);
    const pdfString = fileBuf.toString('binary');

    // Validação 1: Cabeçalho binário canônico PDF 1.4
    expect(pdfString.startsWith('%PDF-1.4')).toBe(true);

    // Validação 2: Catálogo e Páginas estruturadas
    expect(pdfString).toContain('/Type /Catalog');
    expect(pdfString).toContain('/Type /Pages');
    expect(pdfString).toContain('/Type /Page');
    expect(pdfString).toContain('/MediaBox [0 0 595.28 841.89]'); // Tamanho A4 oficial

    // Validação 3: Fontes tipográficas embutidas
    expect(pdfString).toContain('/Type /Font');
    expect(pdfString).toContain('/BaseFont /Courier');
    expect(pdfString).toContain('/BaseFont /Helvetica-Bold');

    // Validação 4: Stream de texto com comandos gráficos e metadados
    expect(pdfString).toContain('stream');
    expect(pdfString).toContain('endstream');
    expect(pdfString).toContain(testTab.title);
    expect(pdfString).toContain(testTab.artist);

    // Validação 5: Tabela cruzada XREF e Marcador Final canônico %%EOF
    expect(pdfString).toContain('xref');
    expect(pdfString).toContain('trailer');
    expect(pdfString).toContain('/Root 1 0 R');
    expect(pdfString.trimEnd().endsWith('%%EOF')).toBe(true);
  });
});
