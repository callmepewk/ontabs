// src/engine/__tests__/tabExportAndEditor.test.ts
// Testes automatizados do Exportador de Tablatura (ASCII, MusicXML, MIDI) e do Editor Interativo.

import { describe, it, expect } from 'vitest';
import { exportToAsciiTab, exportToMusicXml, exportToMidi } from '../tabExport';
import { TabEditorEngine, TabEditorHistoryManager } from '../tabEditor';
import { Tab } from '@/types/domain';

const sampleTab: Tab = {
  id: 'tab_test_01',
  songId: 'song_test_01',
  title: 'Canal de Teste Harmônico',
  artist: 'OnTabs Band',
  instrument: 'guitar',
  tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
  bpm: 120,
  durationSeconds: 16,
  difficulty: 'medium',
  sections: [],
  notes: [
    { timestamp: 0.0, stringNumber: 6, strings: [6], fret: 0, duration: 0.5 }, // E2
    { timestamp: 0.5, stringNumber: 5, strings: [5], fret: 2, duration: 0.5 }, // B2
    { timestamp: 1.0, stringNumber: 4, strings: [4], fret: 2, duration: 0.5 }, // E3
    { timestamp: 1.5, stringNumber: 3, strings: [3], fret: 1, duration: 0.5 }, // G#3
    { timestamp: 2.0, stringNumber: 2, strings: [2], fret: 0, duration: 0.5 }, // B3
    { timestamp: 2.5, stringNumber: 1, strings: [1], fret: 0, duration: 0.5 }, // E4
  ],
  createdAt: '2026-11-06T12:00:00.000Z',
  updatedAt: '2026-11-06T12:00:00.000Z',
  source: 'manual',
};

describe('OnTabs Tablature Exporter Suite', () => {
  it('Exporta tablatura para ASCII com formatação de 6 cordas e cabeçalho canônico', () => {
    const ascii = exportToAsciiTab(sampleTab);

    expect(ascii).toContain('ON TABS — TABLATURA MUSICAL');
    expect(ascii).toContain('Título: Canal de Teste Harmônico');
    expect(ascii).toContain('Artista: OnTabs Band');
    expect(ascii).toContain('Guitarra Elétrica (6 cordas)');
    expect(ascii).toContain('120 BPM');
    expect(ascii).toContain('E4 |');
    expect(ascii).toContain('B3 |');
    expect(ascii).toContain('G3 |');
    expect(ascii).toContain('D3 |');
    expect(ascii).toContain('A2 |');
    expect(ascii).toContain('E2 |');
  });

  it('Exporta tablatura para MusicXML 3.1 com elementos score-partwise e tags de staff-tuning', () => {
    const xml = exportToMusicXml(sampleTab);

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<score-partwise version="3.1">');
    expect(xml).toContain('<work-title>Canal de Teste Harmônico</work-title>');
    expect(xml).toContain('<creator type="composer">OnTabs Band</creator>');
    expect(xml).toContain('<staff-lines>6</staff-lines>');
    expect(xml).toContain('<technical>');
    expect(xml).toContain('<string>');
    expect(xml).toContain('<fret>');
  });

  it('Exporta tablatura para Standard MIDI File Type 0 com assinatura MThd e MTrk', () => {
    const midiBytes = exportToMidi(sampleTab);

    expect(midiBytes).toBeInstanceOf(Uint8Array);
    expect(midiBytes.length).toBeGreaterThan(32);

    // Header MThd
    expect(midiBytes[0]).toBe(0x4d); // 'M'
    expect(midiBytes[1]).toBe(0x54); // 'T'
    expect(midiBytes[2]).toBe(0x68); // 'h'
    expect(midiBytes[3]).toBe(0x64); // 'd'

    // Formato 0 (Single Track)
    expect(midiBytes[8]).toBe(0x00);
    expect(midiBytes[9]).toBe(0x00);
  });
});

describe('OnTabs Interactive Tab Editor Suite', () => {
  it('Adiciona nova nota mantendo ordenação temporal', () => {
    const updated = TabEditorEngine.addNote(sampleTab, {
      timestamp: 0.25,
      stringNumber: 6,
      strings: [6],
      fret: 3, // G2
    });

    expect(updated.notes.length).toBe(7);
    expect(updated.notes[1].timestamp).toBe(0.25);
    expect(updated.notes[1].fret).toBe(3);
  });

  it('Atualiza traste de uma nota existente', () => {
    const updated = TabEditorEngine.updateNote(sampleTab, 0, { fret: 5 });

    expect(updated.notes[0].fret).toBe(5);
    expect(updated.notes[0].stringNumber).toBe(6);
  });

  it('Remove nota existente pelo índice', () => {
    const updated = TabEditorEngine.deleteNote(sampleTab, 0);

    expect(updated.notes.length).toBe(5);
    expect(updated.notes[0].timestamp).toBe(0.5);
  });

  it('Transpõe tablatura em +2 semitons (de Mi Maior para Fá# Maior)', () => {
    const transposed = TabEditorEngine.transpose(sampleTab, 2);

    // E2 traste 0 (MIDI 40) + 2 = F#2 (MIDI 42) -> traste 2 na corda 6
    expect(transposed.notes[0].fret).toBe(2);
    expect(transposed.notes[0].stringNumber).toBe(6);

    // B2 traste 2 (MIDI 47) + 2 = C#3 (MIDI 49) -> traste 4 na corda 5
    expect(transposed.notes[1].fret).toBe(4);
    expect(transposed.notes[1].stringNumber).toBe(5);
  });

  it('Altera andamento (BPM) escalando proporcionalmente os timestamps', () => {
    // 120 BPM para 60 BPM (dobra os tempos)
    const slowed = TabEditorEngine.changeTempo(sampleTab, 60);

    expect(slowed.bpm).toBe(60);
    expect(slowed.notes[1].timestamp).toBe(1.0); // 0.5 * 2
    expect(slowed.notes[2].timestamp).toBe(2.0); // 1.0 * 2
  });

  it('Reotimiza a digitação com o Dijkstra Fret Optimizer', () => {
    const reopt = TabEditorEngine.reoptimizeFingering(sampleTab);

    expect(reopt.notes.length).toBe(sampleTab.notes.length);
    for (const n of reopt.notes) {
      expect(n.stringNumber).toBeGreaterThanOrEqual(1);
      expect(n.stringNumber).toBeLessThanOrEqual(6);
      expect(n.fret).toBeGreaterThanOrEqual(0);
      expect(n.fret).toBeLessThanOrEqual(24);
    }
  });

  it('Aplica técnicas expressivas (Hammer-on, Bend) nas notas', () => {
    const withHammer = TabEditorEngine.setNoteTechnique(sampleTab, 0, 'hammer');
    expect(withHammer.notes[0].technique).toBe('hammer');

    const withBend = TabEditorEngine.setNoteTechnique(sampleTab, 1, 'bend', 1.0);
    expect(withBend.notes[1].technique).toBe('bend');
    expect(withBend.notes[1].bendValue).toBe(1.0);
  });

  it('Insere pausas e gerencia durações de nota', () => {
    const withRest = TabEditorEngine.addRest(sampleTab, 3.0, 0.5);
    const restNote = withRest.notes.find((n) => n.timestamp === 3.0);
    expect(restNote).toBeDefined();
    expect(restNote?.isRest).toBe(true);

    const withDuration = TabEditorEngine.setNoteDuration(sampleTab, 0, 1.0);
    expect(withDuration.notes[0].duration).toBe(1.0);
  });

  it('Suporta Clipboard: Copy, Paste e exclusão de intervalo temporal', () => {
    const copied = TabEditorEngine.copyNotes(sampleTab, [0, 1]);
    expect(copied.length).toBe(2);
    expect(copied[0].timestamp).toBe(0.0);
    expect(copied[1].timestamp).toBe(0.5);

    const pasted = TabEditorEngine.pasteNotes(sampleTab, 4.0, copied);
    expect(pasted.notes.length).toBe(sampleTab.notes.length + 2);
    expect(pasted.notes.some((n) => n.timestamp === 4.0)).toBe(true);
    expect(pasted.notes.some((n) => n.timestamp === 4.5)).toBe(true);

    const pruned = TabEditorEngine.deleteRange(sampleTab, 0.4, 1.6);
    expect(pruned.notes.some((n) => n.timestamp === 0.5)).toBe(false);
    expect(pruned.notes.some((n) => n.timestamp === 1.0)).toBe(false);
    expect(pruned.notes.some((n) => n.timestamp === 1.5)).toBe(false);
  });

  it('Calcula compassos musicais com base em BPM e fórmula de compasso', () => {
    const measures = TabEditorEngine.calculateMeasures(sampleTab, '4/4');
    expect(measures.length).toBeGreaterThan(0);
    expect(measures[0].measureNumber).toBe(1);
    expect(measures[0].startTime).toBe(0);
    expect(measures[0].endTime).toBe(2.0); // 4 batidas * 0.5s = 2.0s
    expect(measures[0].noteCount).toBe(4); // notas em 0.0, 0.5, 1.0, 1.5
  });

  it('Gerencia histórico com Undo e Redo ilimitado (TabEditorHistoryManager)', () => {
    const history = new TabEditorHistoryManager(sampleTab);

    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(false);

    const tabV2 = TabEditorEngine.addNote(sampleTab, {
      timestamp: 3.5,
      stringNumber: 1,
      fret: 12,
    });
    history.push(tabV2);

    expect(history.canUndo()).toBe(true);
    expect(history.canRedo()).toBe(false);
    expect(history.getCurrent().notes.length).toBe(7);

    const undone = history.undo();
    expect(undone).not.toBeNull();
    expect(undone?.notes.length).toBe(6);
    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(true);

    const redone = history.redo();
    expect(redone).not.toBeNull();
    expect(redone?.notes.length).toBe(7);
    expect(history.canUndo()).toBe(true);
    expect(history.canRedo()).toBe(false);
  });
});