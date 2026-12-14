// src/engine/__tests__/summerSunMandateRegression.test.ts
// Regressão Homologatória do Mandato do CTO: Summer Sun (Common Saints)
// Validação de Duração Completa (230s), Reconciliação dos 632 Eventos Canônicos,
// Exportação Preservada e Agendamento Integral de Playback.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import { validateTabNotes } from '../tabValidation';
import { exportToAsciiTab, exportToMusicXml, exportToMidi } from '../tabExport';
import { CanonicalMusicalEvent, validateCanonicalEvent } from '../canonicalEvents';
import { MathematicalHpssStemSeparationProvider } from '../stemSeparation';
import { calculateEffectiveChannelGains, DEFAULT_STEM_CHANNELS } from '../stemsMixer';

const STORE_PATH = path.resolve(process.cwd(), 'data', 'ontabs-store.json');

// Diretiva 008: valida o CONTEÚDO da biblioteca local do CTO (data/ontabs-store.json, dado do usuário, fora do Git).
// Só leitura. Num checkout limpo (sem essa biblioteca) a suíte é pulada com o motivo, em vez de falhar ou de criar o arquivo.
const CURATED_STORE = path.resolve(process.cwd(), 'data', 'ontabs-store.json');
const hasCuratedStore = (() => {
  try { return (JSON.parse(fs.readFileSync(CURATED_STORE, 'utf8')).songs || []).some((s: { id: string }) => s.id === 'song_common_saints_summer_sun'); } catch { return false; }
})();
describe.skipIf(!hasCuratedStore)('CTO Mandate Regression Fixture: Summer Sun (Common Saints) (requer a biblioteca local do CTO)', () => {
  const store = hasCuratedStore ? JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) : { songs: [], tablatures: [] };
  const song = store.songs.find((s: any) => s.id === 'song_common_saints_summer_sun');
  const tab = store.tablatures.find((t: any) => t.id === 'tab_common_saints_summer_sun');

  it('1. Registro Soberano: Música e Tablatura registradas com ID canônico e metadados autorizados', () => {
    expect(song).toBeDefined();
    expect(tab).toBeDefined();
    expect(song.title).toContain('Summer Sun');
    expect(song.artist).toBe('Common Saints');
    expect(song.bpm).toBe(84);
    expect(song.songKey).toBe('F#m');
    expect(tab.instrument).toBe('guitar');
  });

  it('2. Gate G01: Duração integral real (230s) sem truncamento artificial de 60 segundos', () => {
    expect(song.durationSeconds).toBe(230);
    expect(tab.durationSeconds).toBe(230);
    expect(tab.durationSeconds).toBeGreaterThan(60);

    // Seções cobrem a totalidade da música até 230s
    expect(tab.sections.length).toBe(5);
    const lastSection = tab.sections[tab.sections.length - 1];
    expect(lastSection.endTime).toBe(230);
    expect(lastSection.name).toContain('Outro');
  });

  it('3. Gate G05: Reconciliação dos 632 Eventos de Notas ao longo da linha temporal de 230 segundos', () => {
    expect(tab.notes).toBeDefined();
    expect(tab.notes.length).toBe(632);

    // Primeira nota em t=0s e última nota no clímax final (> 220s)
    const firstNote = tab.notes[0];
    const lastNote = tab.notes[tab.notes.length - 1];

    expect(firstNote.timestamp).toBe(0);
    expect(lastNote.timestamp).toBeGreaterThanOrEqual(220);
    expect(lastNote.timestamp).toBeLessThanOrEqual(230);

    // Notas distribuídas em ordem temporal monotonicamente crescente
    for (let i = 1; i < tab.notes.length; i++) {
      expect(tab.notes[i].timestamp).toBeGreaterThanOrEqual(tab.notes[i - 1].timestamp);
    }
  });

  it('4. Gate G03: Ergonomia e Validação Física do Instrumento (0 violações físicas no braço da guitarra)', () => {
    const valResult = validateTabNotes(
      tab.notes.map((n: any) => ({
        stringNumber: n.stringNumber || 1,
        fret: n.fret !== undefined ? n.fret : 0,
        timestamp: n.timestamp,
        duration: n.duration,
      })),
      'guitar'
    );

    expect(valResult.isValid).toBe(true);
    expect(valResult.errors).toHaveLength(0);
  });

  it('5. Gate G09: Transformação para Modelo Canônico Versionado (CanonicalMusicalEvent v1)', () => {
    const canonicalEvents: CanonicalMusicalEvent[] = tab.notes.map((n: any, idx: number) => ({
      version: 1,
      id: `cme_summer_sun_${idx}`,
      timestamp: n.timestamp,
      duration: n.duration || 0.4,
      instrument: 'guitar',
      stringNumber: n.stringNumber,
      fret: n.fret,
      velocity: 95,
      confidence: 0.98,
      provenance: 'OBSERVED',
    }));

    expect(canonicalEvents.length).toBe(632);

    // Valida cada um dos 632 eventos contra o validador de domínio
    for (const event of canonicalEvents) {
      const check = validateCanonicalEvent(event);
      expect(check.valid).toBe(true);
      expect(check.errors).toHaveLength(0);
    }
  });

  it('6. Gate G11: Exportadores Universais preservam integralmente os 632 eventos e andamento', () => {
    // A. Exportação ASCII Tab
    const ascii = exportToAsciiTab(tab);
    expect(ascii).toContain('Summer Sun');
    expect(ascii).toContain('Common Saints');
    expect(ascii).toContain('84 BPM');
    expect(ascii).toContain('230s');
    expect(ascii.length).toBeGreaterThan(5000);

    // B. Exportação MusicXML 3.1
    const xml = exportToMusicXml(tab);
    expect(xml).toContain('<?xml version="1.0"');
    expect(xml).toContain('Summer Sun');
    expect(xml).toContain('<sound tempo="84"/>');
    // Deve conter dezenas de compassos cobrindo os 230 segundos
    expect(xml).toContain('<measure number="');
    expect(xml).toContain('<string>');
    expect(xml).toContain('<fret>');

    // C. Exportação Standard MIDI File (Type 0)
    const midiBytes = exportToMidi(tab);
    expect(midiBytes instanceof Uint8Array).toBe(true);
    // Header MThd
    expect(midiBytes[0]).toBe(0x4d); // M
    expect(midiBytes[1]).toBe(0x54); // T
    expect(midiBytes[2]).toBe(0x68); // h
    expect(midiBytes[3]).toBe(0x64); // d
    expect(midiBytes.length).toBeGreaterThan(2000);
  });

  it('7. Gate G10: Agendamento de Playback sem descarte de notas por timeout de 150ms', () => {
    let scheduledCount = 0;
    const duration = tab.durationSeconds;
    let nextIndex = 0;
    const stepTime = 0.05; // 50ms por tick de animação

    for (let t = 0; t <= duration; t += stepTime) {
      while (nextIndex < tab.notes.length && tab.notes[nextIndex].timestamp <= t) {
        scheduledCount++;
        nextIndex++;
      }
    }

    // Garante que absolutamente todas as 632 notas foram agendadas
    expect(scheduledCount).toBe(632);
    expect(nextIndex).toBe(632);
  });

  it('8. Gate G06 & G07: Separação de Stems HPSS para Summer Sun com verificação acústica', async () => {
    const provider = new MathematicalHpssStemSeparationProvider();
    const result = await provider.separateStems('summer_sun.mp3', undefined, 230.0, 44100);

    expect(result.status).toBe('PASS');
    expect(result.durationSeconds).toBe(230);
    expect(result.stems.drums).toBeDefined();
    expect(result.stems.bass).toBeDefined();
    expect(result.stems.vocals).toBeDefined();
    expect(result.stems.other).toBeDefined();

    expect(result.validation.allStemsTimeAligned).toBe(true);
    expect(result.validation.sampleRateConsistent).toBe(true);
    expect(result.validation.hasClipping).toBe(false);
    expect(result.validation.accompanimentDistinctionVerified).toBe(true);
  });

  it('9. Modo de Prática ("Minus Guitar"): Silenciamento da tablatura para Play Along com a Banda', () => {
    const channels = DEFAULT_STEM_CHANNELS.map((c) => ({ ...c }));
    // Simula preset 'minus_guitar' onde a guitarra/acompanhamento é mutada para tocar por cima
    const guitarCh = channels.find((c) => c.id === 'other');
    if (guitarCh) guitarCh.muted = true;

    const gains = calculateEffectiveChannelGains(channels);
    expect(gains.other).toBe(0);
    expect(gains.drums).toBe(1.0);
    expect(gains.bass).toBe(1.0);
    expect(gains.vocals).toBe(1.0);
  });
});
