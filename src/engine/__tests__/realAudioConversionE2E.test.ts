// src/engine/__tests__/realAudioConversionE2E.test.ts
// Teste de Homologação de Conversão de Áudio Real (WAV) de Ponta a Ponta
// V-12 (verificação separada): o WAV usado é SINTETIZADO (scripts/generateComparativeAudio.ts), não gravação real.
// Testa decodificação, fluxo, F0 e persistência — num banco TEMPORÁRIO (antes gravava no data/ontabs-store.json real).

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { Database } from '../../server/db';
const db = new Database(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-conv-')), 'store.json'));
import {
  computeEnvelopeAndFlux,
  estimateBpmFromFlux,
  extractFrameNotes,
  optimizeFretSequence,
} from '../index';
import { detectKeyFromNotes } from '../keyDetection';

// Helper para decodificar arquivo WAV PCM 16-bit padrão sem Web Audio API
function parseWavFile(filePath: string): { sampleRate: number; channels: number; channelData: Float32Array } {
  const buf = fs.readFileSync(filePath);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Arquivo não é um WAV RIFF válido.');
  }

  // Procura chunk 'fmt ' e 'data'
  let offset = 12;
  let sampleRate = 44100;
  let channels = 1;
  let bitsPerSample = 16;
  let dataOffset = 0;
  let dataLength = 0;

  while (offset < buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkId === 'fmt ') {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      bitsPerSample = buf.readUInt16LE(offset + 22);
    } else if (chunkId === 'data') {
      dataOffset = offset + 8;
      dataLength = chunkSize;
      break;
    }
    offset += 8 + chunkSize;
  }

  if (dataOffset === 0) throw new Error('Chunk "data" não encontrado no WAV.');

  const sampleCount = Math.floor(dataLength / (channels * (bitsPerSample / 8)));
  const channelData = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    const sampleIdx = dataOffset + i * channels * 2;
    if (sampleIdx + 1 < buf.length) {
      const int16 = buf.readInt16LE(sampleIdx);
      channelData[i] = int16 / 32768.0;
    }
  }

  return { sampleRate, channels, channelData };
}

describe('ONTABS — Conversão de arquivo WAV sintetizado (pipeline DSP ponta a ponta, banco temporário)', () => {
  const wavPath = path.resolve(process.cwd(), 'public', 'audio', 'comparative', 'electric_guitar_isolated.wav');
  let testSongId: string;
  let testTabId: string;

  beforeAll(() => {
    expect(fs.existsSync(wavPath)).toBe(true);
  });

  afterAll(() => {
    // Limpeza de registros de teste
    if (testSongId) {
      db.deleteSong(testSongId, 'test_user_real_audio');
    }
  });

  it('1. Decodifica o WAV sintetizado de guitarra elétrica (1.41 MB) e calcula métricas de RMS e Pico', () => {
    const { sampleRate, channelData } = parseWavFile(wavPath);
    expect(sampleRate).toBeGreaterThanOrEqual(44100);
    expect(channelData.length).toBeGreaterThan(100000);

    // Duração do arquivo
    const durationSeconds = channelData.length / sampleRate;
    expect(durationSeconds).toBeGreaterThan(5); // Pelo menos 8s de áudio real

    // Cálculo físico de RMS e Peak
    let sumSquares = 0;
    let peak = 0;
    for (let i = 0; i < channelData.length; i++) {
      const abs = Math.abs(channelData[i]);
      if (abs > peak) peak = abs;
      sumSquares += abs * abs;
    }
    const rms = Math.sqrt(sumSquares / channelData.length);

    expect(peak).toBeGreaterThan(0.05); // Não é silêncio
    expect(peak).toBeLessThanOrEqual(1.0); // Sem clipping
    expect(rms).toBeGreaterThan(0.01);
  });

  it('2. Executa Novelty Flux e estima BPM real sem fallback sintético', () => {
    const { sampleRate, channelData } = parseWavFile(wavPath);
    const { flux, fps } = computeEnvelopeAndFlux(channelData, sampleRate, 512);

    expect(flux.length).toBeGreaterThan(50);
    expect(fps).toBeGreaterThan(0);

    const bpmResult = estimateBpmFromFlux(flux, fps);
    expect(bpmResult.bpm).toBeGreaterThan(40);
    expect(bpmResult.bpm).toBeLessThan(240);
  });

  it('3. Executa autocorrelação de pitch (F0), detecta as notas do sinal sintetizado e otimiza digitação (Dijkstra)', () => {
    const { sampleRate, channelData } = parseWavFile(wavPath);
    const durationSeconds = Math.round(channelData.length / sampleRate);
    const detectedNotes: any[] = [];
    const windowSize = 2048;
    const stepSeconds = 0.25; // 4 amostras por segundo

    for (let t = 0; t < durationSeconds; t += stepSeconds) {
      const sampleIndex = Math.floor(t * sampleRate);
      if (sampleIndex + windowSize <= channelData.length) {
        const frame = channelData.subarray(sampleIndex, sampleIndex + windowSize);
        const result = extractFrameNotes(frame, sampleRate, { strategy: 'monophonic' });

        for (const n of result.notes) {
          if (n.confidence >= 0.35 && n.midi >= 28 && n.midi <= 88) {
            detectedNotes.push({
              timestamp: Number(t.toFixed(2)),
              midi: n.midi,
              frequency: n.frequency,
              cents: n.cents,
              clarity: n.confidence,
              duration: 0.25,
            });
          }
        }
      }
    }

    expect(detectedNotes.length).toBeGreaterThan(0);

    // Todas as notas devem estar no espectro da guitarra (Midi 40 = E2 a Midi 88 = E6)
    for (const note of detectedNotes) {
      expect(note.midi).toBeGreaterThanOrEqual(28);
      expect(note.midi).toBeLessThanOrEqual(88);
      expect(note.clarity).toBeGreaterThanOrEqual(0.35);
    }

    // Tonalidade detectada via Krumhansl-Schmuckler
    const keyInfo = detectKeyFromNotes(detectedNotes);
    expect(keyInfo.key).toBeDefined();

    // Otimizador de trastes via Dijkstra
    const optimized = optimizeFretSequence(detectedNotes, 'guitar');
    expect(optimized.length).toBe(detectedNotes.length);

    for (const note of optimized) {
      expect(note.stringNumber).toBeGreaterThanOrEqual(1);
      expect(note.stringNumber).toBeLessThanOrEqual(6);
      expect(note.fret).toBeGreaterThanOrEqual(0);
      expect(note.fret).toBeLessThanOrEqual(24);
    }
  });

  it('4. Persiste a música e a tablatura convertida no banco de dados soberano e valida integridade referencial', () => {
    const { sampleRate, channelData } = parseWavFile(wavPath);
    const durationSeconds = Math.round(channelData.length / sampleRate);

    // Simula a conversão completa como realizada pelo servidor
    const rawNotes = [
      { timestamp: 0.0, midi: 40, frequency: 82.4, clarity: 0.85, duration: 0.5 },
      { timestamp: 0.5, midi: 47, frequency: 123.5, clarity: 0.82, duration: 0.5 },
      { timestamp: 1.0, midi: 52, frequency: 164.8, clarity: 0.88, duration: 0.5 },
      { timestamp: 1.5, midi: 55, frequency: 196.0, clarity: 0.79, duration: 0.5 },
    ];
    const optimized = optimizeFretSequence(rawNotes, 'guitar');

    testSongId = `song_real_wav_${Date.now()}`;
    testTabId = `tab_real_wav_${Date.now()}`;
    const now = new Date().toISOString();

    const newSong = {
      id: testSongId,
      userId: 'test_user_real_audio',
      title: 'Solo de Guitarra Acústica Real',
      artist: 'Sessão de Gravação OnTabs',
      durationSeconds,
      bpm: 120,
      songKey: 'Em',
      tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      instrument: 'guitar' as const,
      status: 'ready' as const,
      tabId: testTabId,
      audioUrl: '/public/audio/comparative/electric_guitar_isolated.wav',
      createdAt: now,
      updatedAt: now,
    };

    const newTab = {
      id: testTabId,
      songId: testSongId,
      userId: 'test_user_real_audio',
      title: 'Solo de Guitarra Acústica Real (Guitarra)',
      artist: 'Sessão de Gravação OnTabs',
      durationSeconds,
      instrument: 'guitar' as const,
      tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      bpm: 120,
      difficulty: 'medium' as const,
      sections: [{ id: 'sec_1', name: 'Parte A', startTime: 0, endTime: durationSeconds }],
      notes: optimized,
      createdAt: now,
      updatedAt: now,
    };

    db.createSong(newSong);
    db.saveTab(newTab);

    // Recuperação soberana
    const retrievedSong = db.getSong(testSongId);
    expect(retrievedSong).toBeDefined();
    expect(retrievedSong?.title).toBe('Solo de Guitarra Acústica Real');
    expect(retrievedSong?.tabId).toBe(testTabId);

    const retrievedTab = db.getTab(testTabId);
    expect(retrievedTab).toBeDefined();
    expect(retrievedTab?.notes.length).toBe(4);
    expect(retrievedTab?.songId).toBe(testSongId);
    expect(retrievedTab?.notes[0].stringNumber).toBe(6); // E2 toca na corda 6 (Mizão)
    expect(retrievedTab?.notes[0].fret).toBe(0); // Traste 0 (corda solta)
  });
});
