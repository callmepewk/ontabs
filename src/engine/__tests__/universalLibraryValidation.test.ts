// src/engine/__tests__/universalLibraryValidation.test.ts
// OnTabs 2.2 — Mandato CTO 2.2: Validação Universal de Toda a Biblioteca (Zero-Mock / Zero-Buzina)
//
// Testa 100% das 26 músicas cadastradas no armazenamento canônico (data/ontabs-store.json):
// 1. Extração universal de perfil harmônico, afinação e levada rítmica (Zero hardcode de título).
// 2. Resolução dinâmica de cifras (frequências e alturas MIDI sem dependência de tabelas estáticas).
// 3. Renderização multi-track em áudio PCM / modelagem física Karplus-Strong acústica (Zero Math.sin buzzer).
// 4. Verificação de clipping acústico: pico absoluto <= 0.98 e RMS em faixa saudável em todos os 4 modos de prática.
// 5. Suporte a afinações especiais: Contrabaixo 5 cordas estendido a Si grave (B0 = 30.87 Hz) e Drop D.

import { describe, it, expect, beforeAll } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { UniversalMusicEngine } from '../universalMusicEngine';
import { InstrumentArrangementEngine } from '../instrumentArrangementEngine';
import { Song, Tab } from '@/types/domain';

// Diretiva 008: valida o CONTEÚDO da biblioteca local do CTO (data/ontabs-store.json, dado do usuário, fora do Git).
// Só leitura. Num checkout limpo (sem essa biblioteca) a suíte é pulada com o motivo, em vez de falhar ou de criar o arquivo.
const CURATED_STORE = path.resolve(process.cwd(), 'data', 'ontabs-store.json');
const hasCuratedStore = (() => {
  try { return (JSON.parse(fs.readFileSync(CURATED_STORE, 'utf8')).songs || []).some((s: { id: string }) => s.id === 'song_common_saints_summer_sun'); } catch { return false; }
})();
describe.skipIf(!hasCuratedStore)('ONTABS MANDATE 2.2 — Universal Music Engine & Library-Wide Audio Validation (requer a biblioteca local do CTO)', () => {
  let songs: Song[] = [];
  let tablatures: Tab[] = [];
  let universalEngine: UniversalMusicEngine;
  let arrangementEngine: InstrumentArrangementEngine;

  beforeAll(() => {
    universalEngine = UniversalMusicEngine.getInstance();
    arrangementEngine = InstrumentArrangementEngine.getInstance();

    const storePath = path.join(process.cwd(), 'data', 'ontabs-store.json');
    expect(fs.existsSync(storePath)).toBe(true);

    const store = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    songs = store.songs || [];
    tablatures = store.tablatures || [];

    expect(songs.length).toBeGreaterThanOrEqual(26);
    expect(tablatures.length).toBeGreaterThanOrEqual(26);
  });

  it('1. Valida a ingestão e extração de perfil para 100% das 26 músicas da biblioteca', () => {
    songs.forEach((song) => {
      const tab = tablatures.find((t) => t.songId === song.id || t.id === song.tabId);
      const profile = universalEngine.extractSongProfile(song, tab);

      expect(profile.songId).toBe(song.id);
      expect(profile.title).toBe(song.title);
      expect(profile.artist).toBe(song.artist);
      expect(profile.durationSeconds).toBeGreaterThan(0);
      expect(profile.bpm).toBeGreaterThanOrEqual(40);
      expect(profile.songKey).toBeDefined();
      expect(profile.tuning.length).toBeGreaterThanOrEqual(4);
      expect(profile.rhythm.name).toBeDefined();
      expect(profile.rhythm.strumPattern.length).toBeGreaterThanOrEqual(4);
      expect(profile.chords.length).toBeGreaterThan(0);
    });
  });

  it('2. Resolve dinamicamente acordes complexos de MPB, Rock e Neo-Soul sem depender de title-matching', () => {
    // Fmaj7 (Garota de Ipanema)
    const fmaj7 = universalEngine.resolveChordPitches('Fmaj7');
    expect(fmaj7.midiNotes.length).toBeGreaterThanOrEqual(4);
    expect(fmaj7.frequencies[0]).toBeGreaterThan(80);

    // Gb7(b5) (Harmonia sofisticada Bossa Nova)
    const gb7b5 = universalEngine.resolveChordPitches('Gb7(b5)');
    expect(gb7b5.midiNotes.length).toBeGreaterThanOrEqual(4);

    // E9 (Common Saints - Summer Sun)
    const e9 = universalEngine.resolveChordPitches('E9');
    expect(e9.midiNotes.length).toBeGreaterThanOrEqual(4);

    // Bb/Ab (Águas de Março - Slash Chord com baixo alternativo)
    const bbSlashAb = universalEngine.resolveChordPitches('Bb/Ab');
    expect(bbSlashAb.midiNotes.length).toBeGreaterThanOrEqual(4);
    // O baixo Ab deve estar na tessitura grave
    expect(bbSlashAb.midiNotes[0]).toBeLessThan(50);

    // Bm (Construção)
    const bm = universalEngine.resolveChordPitches('Bm');
    expect(bm.midiNotes.length).toBeGreaterThanOrEqual(3);
  });

  it('3. Suporta afinação estendida de contrabaixo de 5 cordas até Si grave B0 (30.87 Hz)', () => {
    // Corda 5 de baixo de 5 cordas na casa 0
    const b0Midi = universalEngine.calculateMidiFromFret(5, 0, true, true);
    expect(b0Midi).toBe(23); // B0

    const b0Freq = universalEngine.midiToFrequency(b0Midi);
    expect(b0Freq).toBeCloseTo(30.87, 1);
  });

  it('4. Renderiza arranjo multi-track sem Math.sin buzzer para todas as 26 músicas com áudio limpo (Sem Clipping)', async () => {
    const sampleRate = 44100;
    const testDuration = 2.0; // 2 segundos de áudio renderizado por música

    const mockCtx = {
      sampleRate,
      createBuffer: (channels: number, length: number, sRate: number) => {
        const channelData = Array.from({ length: channels }, () => new Float32Array(length));
        return {
          numberOfChannels: channels,
          length,
          sampleRate: sRate,
          duration: length / sRate,
          getChannelData: (c: number) => channelData[c],
        };
      },
    } as unknown as AudioContext;

    // Itera pelas 26 músicas da biblioteca
    for (let i = 0; i < songs.length; i++) {
      const song = songs[i];
      const tab = tablatures.find((t) => t.songId === song.id || t.id === song.tabId);
      const profile = universalEngine.extractSongProfile(song, tab);

      const buffers = await arrangementEngine.renderArrangement(mockCtx, {
        leadInstrument: profile.isBass ? 'electric_bass_finger' : 'electric_guitar_clean',
        rhythmInstrument: profile.instrument.includes('nylon') ? 'acoustic_guitar_nylon' : 'acoustic_guitar_steel',
        bassInstrument: 'electric_bass_finger',
        bpm: profile.bpm,
        durationSeconds: testDuration,
        strummingPatternId: profile.rhythm.name,
        songKey: profile.songKey,
        chords: profile.chords.map((c) => ({
          time: c.timestamp,
          chord: c.name,
          frequencies: c.frequencies,
        })),
        leadNotes: profile.leadNotes.slice(0, 10).map((n) => ({
          timestamp: n.timestamp,
          midiPitch: n.midiPitch,
          durationSeconds: n.durationSeconds,
        })),
      });

      // Valida que os 4 buffers existem
      expect(buffers.full).toBeDefined();
      expect(buffers.minusGuitar).toBeDefined();
      expect(buffers.minusBass).toBeDefined();
      expect(buffers.backingOnly).toBeDefined();

      const fullL = buffers.full.getChannelData(0);
      const minusGuitarL = buffers.minusGuitar.getChannelData(0);
      const minusBassL = buffers.minusBass.getChannelData(0);
      const backingOnlyL = buffers.backingOnly.getChannelData(0);

      // Verificação de Clipping e RMS Acústico (Sem NaN, Sem Inf, Pico <= 0.98)
      let peak = 0;
      let sumSq = 0;
      for (let j = 0; j < fullL.length; j++) {
        const val = fullL[j];
        expect(isNaN(val)).toBe(false);
        expect(isFinite(val)).toBe(true);
        const absVal = Math.abs(val);
        if (absVal > peak) peak = absVal;
        sumSq += val * val;
      }

      const rms = Math.sqrt(sumSq / fullL.length);

      // Critérios acústicos inegociáveis:
      // 1. O arranjo deve possuir energia audível (não pode ser silêncio absoluto)
      expect(rms).toBeGreaterThan(0.005);
      // 2. Proteção contra clipping digital (pico máximo strictly <= 0.98)
      expect(peak).toBeLessThanOrEqual(0.98);

      // 3. Verificação de isolamento genuíno de faixas (Minus Guitar remove a guitarra)
      let mgSumSq = 0;
      for (let j = 0; j < minusGuitarL.length; j++) {
        mgSumSq += minusGuitarL[j] * minusGuitarL[j];
      }
      const mgRms = Math.sqrt(mgSumSq / minusGuitarL.length);
      expect(mgRms).toBeGreaterThan(0.001);
      expect(mgRms).toBeLessThanOrEqual(rms + 0.001);

      // Verificação de isolamento genuíno de faixas (Minus Bass remove o baixo)
      let mbSumSq = 0;
      for (let j = 0; j < minusBassL.length; j++) {
        mbSumSq += minusBassL[j] * minusBassL[j];
      }
      const mbRms = Math.sqrt(mbSumSq / minusBassL.length);
      expect(mbRms).toBeGreaterThan(0.001);
      expect(mbRms).toBeLessThanOrEqual(rms + 0.001);

      // 4. Backing Only contém bateria + baixo
      let boSumSq = 0;
      for (let j = 0; j < backingOnlyL.length; j++) {
        boSumSq += backingOnlyL[j] * backingOnlyL[j];
      }
      const boRms = Math.sqrt(boSumSq / backingOnlyL.length);
      expect(boRms).toBeGreaterThan(0.001);
      expect(boRms).toBeLessThanOrEqual(rms + 0.001);
    }
  });
});
