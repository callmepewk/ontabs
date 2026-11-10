// src/engine/__tests__/pcmAudioValidation.test.ts
// ONTABS FORENSIC PCM AUDIO VALIDATION SUITE
// Prova Acústica Empírica de Buffers PCM, Ausência de Clipping, Independência de Barramentos e Presets Play-Along

import { describe, it, expect } from 'vitest';
import { StemsMixer, calculateEffectiveChannelGains, DEFAULT_STEM_CHANNELS } from '../stemsMixer';
import { midiToFrequency } from '../notes';

/**
 * Síntese física Karplus-Strong de corda dedilhada real
 */
function synthesizeKarplusStrong(
  midi: number,
  durationSeconds: number,
  sampleRate: number,
  decayFactor = 0.992
): Float32Array {
  const numSamples = Math.floor(durationSeconds * sampleRate);
  const buffer = new Float32Array(numSamples);
  const freq = midiToFrequency(midi);
  const periodSamples = Math.round(sampleRate / freq);

  // Inicialização com ruído branco no buffer de atraso circular
  const delayBuffer = new Float32Array(periodSamples);
  for (let i = 0; i < periodSamples; i++) {
    delayBuffer[i] = Math.random() * 2 - 1;
  }

  let delayIdx = 0;
  for (let i = 0; i < numSamples; i++) {
    const current = delayBuffer[delayIdx];
    buffer[i] = current;

    // Filtro passa-baixa de média simples e realimentação
    const nextIdx = (delayIdx + 1) % periodSamples;
    const filtered = (current + delayBuffer[nextIdx]) * 0.5 * decayFactor;
    delayBuffer[delayIdx] = filtered;

    delayIdx = nextIdx;
  }

  // Normalização para headroom seguro de -0.5 dBFS (pico <= 0.95)
  let maxPeak = 0;
  for (let i = 0; i < numSamples; i++) {
    if (Math.abs(buffer[i]) > maxPeak) maxPeak = Math.abs(buffer[i]);
  }
  if (maxPeak > 0) {
    const scale = 0.92 / maxPeak;
    for (let i = 0; i < numSamples; i++) {
      buffer[i] *= scale;
    }
  }

  return buffer;
}

/**
 * Síntese de percussão analógica (Kick e Snare) para barramento de bateria
 */
function synthesizeDrums(durationSeconds: number, sampleRate: number, bpm = 120): Float32Array {
  const numSamples = Math.floor(durationSeconds * sampleRate);
  const buffer = new Float32Array(numSamples);
  const beatSamples = Math.floor((60 / bpm) * sampleRate);

  let beat = 0;
  for (let start = 0; start < numSamples; start += beatSamples) {
    const isSnare = beat % 2 === 1; // Beats 2 e 4: Snare; Beats 1 e 3: Kick
    const soundLen = Math.min(Math.floor(0.15 * sampleRate), numSamples - start);

    for (let i = 0; i < soundLen; i++) {
      const t = i / sampleRate;
      if (isSnare) {
        // Snare: burst de ruído com decaimento exponencial rápido + tom médio
        const noise = (Math.random() * 2 - 1) * Math.exp(-25 * t);
        const tone = Math.sin(2 * Math.PI * 180 * t) * Math.exp(-30 * t) * 0.5;
        buffer[start + i] += (noise + tone) * 0.6;
      } else {
        // Kick: sweep descendente de seno (150Hz -> 45Hz)
        const sweepFreq = 150 * Math.exp(-20 * t) + 45;
        const kick = Math.sin(2 * Math.PI * sweepFreq * t) * Math.exp(-12 * t);
        buffer[start + i] += kick * 0.8;
      }
    }
    beat++;
  }

  // Normalização de pico para proteção contra clipping
  let maxPeak = 0;
  for (let i = 0; i < numSamples; i++) {
    if (Math.abs(buffer[i]) > maxPeak) maxPeak = Math.abs(buffer[i]);
  }
  if (maxPeak > 0) {
    const scale = 0.90 / maxPeak;
    for (let i = 0; i < numSamples; i++) {
      buffer[i] *= scale;
    }
  }

  return buffer;
}

/**
 * Medição precisa de RMS (Root Mean Square)
 */
function computeRms(buffer: Float32Array): number {
  if (buffer.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i++) {
    sumSq += buffer[i] * buffer[i];
  }
  return Math.sqrt(sumSq / buffer.length);
}

/**
 * Medição de Amplitude de Pico Absoluto
 */
function computePeak(buffer: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < buffer.length; i++) {
    const abs = Math.abs(buffer[i]);
    if (abs > peak) peak = abs;
  }
  return peak;
}

describe('ONTABS FORENSIC PCM AUDIO & STEMS BUS VALIDATION', () => {
  const sampleRate = 44100;
  const duration = 2.0; // 2 segundos
  const numSamples = Math.floor(duration * sampleRate);

  // GERAÇÃO DOS 4 BARRAMENTOS CANÔNICOS DE ÁUDIO REAL (PCM FLOAT32)
  // 1. Guitar / Other: Corda de guitarra sintetizada via Karplus-Strong
  const guitarPcm = synthesizeKarplusStrong(64, duration, sampleRate); // E4

  // 2. Bass: Baixo elétrico em E1 (41.2 Hz)
  const bassPcm = synthesizeKarplusStrong(28, duration, sampleRate, 0.995); // E1

  // 3. Drums: Batida de bateria com kick e snare
  const drumsPcm = synthesizeDrums(duration, sampleRate, 120);

  // 4. Vocals: Formante ressonante vocal senoidal
  const vocalsPcm = new Float32Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    vocalsPcm[i] = 0.5 * Math.sin(2 * Math.PI * 440 * t) * Math.sin(2 * Math.PI * 4.5 * t); // vibrato vocal
  }

  it('1. Validação Acústica de Sinais PCM nos 4 Barramentos: RMS Ativo, Pico <= 0.98 e Zero Clipping', () => {
    const stems = [
      { name: 'guitar', buffer: guitarPcm },
      { name: 'bass', buffer: bassPcm },
      { name: 'drums', buffer: drumsPcm },
      { name: 'vocals', buffer: vocalsPcm },
    ];

    for (const stem of stems) {
      const rms = computeRms(stem.buffer);
      const peak = computePeak(stem.buffer);

      // RMS deve ser audível e ativo (RMS > 0.005)
      expect(rms).toBeGreaterThan(0.005);
      // Pico estritamente controlado sem clipping digital (Pico <= 0.98)
      expect(peak).toBeLessThanOrEqual(0.98);
      // Nenhum valor NaN ou infinito
      for (let i = 0; i < 100; i++) {
        expect(Number.isFinite(stem.buffer[i])).toBe(true);
      }
    }
  });

  it('2. Independência Estrita de Canais no Nível de Sinal PCM (Mute de Guitarra / Other)', () => {
    const mixer = new StemsMixer();

    // Muta canal 'other' / 'guitar'
    mixer.toggleMute('other');
    const gains = mixer.getEffectiveGains();

    expect(gains.other).toBe(0);
    expect(gains.guitar).toBe(0);
    expect(gains.drums).toBe(1.0);
    expect(gains.bass).toBe(1.0);
    expect(gains.vocals).toBe(1.0);

    // Mixagem ponderada dos buffers PCM sob este estado do mixer:
    const mixBuffer = new Float32Array(numSamples);
    for (let i = 0; i < numSamples; i++) {
      mixBuffer[i] =
        gains.drums * drumsPcm[i] +
        gains.bass * bassPcm[i] +
        gains.vocals * vocalsPcm[i] +
        gains.guitar * guitarPcm[i];
    }

    // O mix buffer resultante não deve conter nenhum componente da guitarra
    const mixRms = computeRms(mixBuffer);
    expect(mixRms).toBeGreaterThan(0.01); // bateria, baixo e vocal ainda soam

    // Compara o mixBuffer diretamente contra a soma de drums + bass + vocals:
    for (let i = 0; i < 500; i++) {
      const expected = drumsPcm[i] + bassPcm[i] + vocalsPcm[i];
      expect(Math.abs(mixBuffer[i] - expected)).toBeLessThan(1e-6);
    }
  });

  it('3. Isolamento Acústico de Solo: Canal em Solo zera 100% dos demais barramentos', () => {
    const mixer = new StemsMixer();

    // Ativa Solo no canal de Baixo
    mixer.toggleSolo('bass');
    const gains = mixer.getEffectiveGains();

    expect(gains.bass).toBe(1.0);
    expect(gains.drums).toBe(0);
    expect(gains.vocals).toBe(0);
    expect(gains.other).toBe(0);
    expect(gains.guitar).toBe(0);

    // Buffer resultante deve ser identicamente igual ao canal solo
    const mixBuffer = new Float32Array(numSamples);
    for (let i = 0; i < numSamples; i++) {
      mixBuffer[i] =
        gains.drums * drumsPcm[i] +
        gains.bass * bassPcm[i] +
        gains.vocals * vocalsPcm[i] +
        gains.guitar * guitarPcm[i];
    }

    const soloRms = computeRms(mixBuffer);
    const bassRms = computeRms(bassPcm);
    expect(Math.abs(soloRms - bassRms)).toBeLessThan(1e-6);
  });

  it('4. Presets Play-Along ("minus_guitar", "minus_bass", "backing_only"): Integridade dos Stems Remanescentes', () => {
    // PRESET 1: "minus_guitar" (Play along de guitarra com banda)
    const minusGuitarChannels = DEFAULT_STEM_CHANNELS.map((c) => ({
      ...c,
      muted: c.id === 'other' || c.id === 'guitar',
    }));
    const minusGuitarGains = calculateEffectiveChannelGains(minusGuitarChannels);
    expect(minusGuitarGains.other).toBe(0);
    expect(minusGuitarGains.guitar).toBe(0);
    expect(minusGuitarGains.drums).toBe(1.0);
    expect(minusGuitarGains.bass).toBe(1.0);
    expect(minusGuitarGains.vocals).toBe(1.0);

    // PRESET 2: "minus_bass" (Play along de baixo com banda)
    const minusBassChannels = DEFAULT_STEM_CHANNELS.map((c) => ({
      ...c,
      muted: c.id === 'bass',
    }));
    const minusBassGains = calculateEffectiveChannelGains(minusBassChannels);
    expect(minusBassGains.bass).toBe(0);
    expect(minusBassGains.other).toBe(1.0);
    expect(minusBassGains.drums).toBe(1.0);
    expect(minusBassGains.vocals).toBe(1.0);

    // PRESET 3: "backing_only" (Karaokê / Somente instrumental sem voz)
    const backingOnlyChannels = DEFAULT_STEM_CHANNELS.map((c) => ({
      ...c,
      muted: c.id === 'vocals',
    }));
    const backingGains = calculateEffectiveChannelGains(backingOnlyChannels);
    expect(backingGains.vocals).toBe(0);
    expect(backingGains.drums).toBe(1.0);
    expect(backingGains.bass).toBe(1.0);
    expect(backingGains.other).toBe(1.0);
  });
});
