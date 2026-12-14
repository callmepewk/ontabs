// scripts/generateComparativeAudio.ts
// Gera as 4 faixas de áudio PCM de 44.1kHz para o Demonstrador Comparativo Real (Gate 0)
// Progressão de referência em estilo bossa nova (Fá maior). Áudio 100% sintetizado: não reproduz nenhuma gravação.
// Fmaj7 -> G7(9) -> Gm7 -> Gb7(SubV7) -> Fmaj7

import fs from 'fs';
import path from 'path';

const SAMPLE_RATE = 44100;
const DURATION_SEC = 8.0; // 8 segundos exatos da passagem
const TOTAL_SAMPLES = Math.floor(SAMPLE_RATE * DURATION_SEC);

function createWavBuffer(samples: Float32Array[]): Buffer {
  const numChannels = samples.length;
  const numSamples = samples[0].length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = SAMPLE_RATE * blockAlign;
  const dataSize = numSamples * blockAlign;
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF Header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);

  // Subchunk 1 "fmt "
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // Subchunk1Size
  buffer.writeUInt16LE(1, 20);  // PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(16, 34); // BitsPerSample

  // Subchunk 2 "data"
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      let s = samples[ch][i];
      s = Math.max(-1, Math.min(1, s));
      const val = s < 0 ? s * 0x8000 : s * 0x7fff;
      buffer.writeInt16LE(Math.round(val), offset);
      offset += 2;
    }
  }

  return buffer;
}

// Definição harmônica da passagem (compassos de 2 segundos cada a 60 BPM)
// Bar 1: Fmaj7 (F3=174.61, A3=220.0, C4=261.63, E4=329.63)
// Bar 2: G7(9)  (G3=196.0, B3=246.94, D4=293.66, F4=349.23, A4=440.0)
// Bar 3: Gm7    (G3=196.0, Bb3=233.08, D4=293.66, F4=349.23)
// Bar 4: Gb7    (Gb3=185.0, Bb3=233.08, Db4=277.18, E4=329.63)
const chords = [
  { start: 0, end: 2, freqs: [174.61, 220.0, 261.63, 329.63], bass: [43.65, 65.41] }, // Fmaj7 (F1, C2)
  { start: 2, end: 4, freqs: [196.0, 246.94, 293.66, 349.23], bass: [49.0, 73.42] },  // G7 (G1, D2)
  { start: 4, end: 6, freqs: [196.0, 233.08, 293.66, 349.23], bass: [49.0, 73.42] },  // Gm7 (G1, D2)
  { start: 6, end: 8, freqs: [185.0, 233.08, 277.18, 329.63], bass: [46.25, 69.3] },  // Gb7 (Gb1, Db2)
];

// 1. Violão de Nylon Isolado (Batida sincopada clássica de Bossa Nova)
const nylonL = new Float32Array(TOTAL_SAMPLES);
const nylonR = new Float32Array(TOTAL_SAMPLES);

for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const t = i / SAMPLE_RATE;
  const chord = chords.find(c => t >= c.start && t < c.end) || chords[0];
  const localT = t % 1.0; // ritmo a cada 1 segundo (2 batidas por compasso)

  // Ataques sincopados no tempo 0.0s e 0.5s e 0.75s
  const isAttack = (localT >= 0 && localT < 0.4) || (localT >= 0.5 && localT < 0.95);
  const attackEnv = isAttack ? Math.exp(-((localT % 0.5) * 6)) : 0;

  let val = 0;
  for (const f of chord.freqs) {
    // Nylon: Fundamental forte, 2º e 3º harmônicos com roll-off quente sem brilho metálico
    val += Math.sin(2 * Math.PI * f * t) * 0.4;
    val += Math.sin(2 * Math.PI * f * 2 * t) * 0.2;
    val += Math.sin(2 * Math.PI * f * 3 * t) * 0.08;
  }
  const sampleVal = val * attackEnv * 0.25;
  nylonL[i] = sampleVal;
  nylonR[i] = sampleVal * 0.95; // leve imagem estéreo
}

// 2. Guitarra Elétrica Isolada (Timbre Clean com captador magnético e brilho de sino)
const electricL = new Float32Array(TOTAL_SAMPLES);
const electricR = new Float32Array(TOTAL_SAMPLES);

for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const t = i / SAMPLE_RATE;
  const chord = chords.find(c => t >= c.start && t < c.end) || chords[0];
  const barT = t % 2.0;

  // Fraseado de guitarra clean: arpejo estalado e acordes esparsos
  const noteT = barT % 0.5;
  const attackEnv = Math.exp(-noteT * 4.5);

  let val = 0;
  for (const f of chord.freqs) {
    // Guitarra elétrica: riqueza de harmônicos ímpares e brilho estalado (4º e 5º harmônicos)
    val += Math.sin(2 * Math.PI * f * t) * 0.35;
    val += Math.sin(2 * Math.PI * f * 2 * t) * 0.25;
    val += Math.sin(2 * Math.PI * f * 3 * t) * 0.15;
    val += Math.sin(2 * Math.PI * f * 4 * t) * 0.1;
    val += Math.sin(2 * Math.PI * f * 5 * t) * 0.05;
  }
  const sampleVal = val * attackEnv * 0.28;
  electricL[i] = sampleVal * 0.9;
  electricR[i] = sampleVal;
}

// 3. Baixo Elétrico / Contrabaixo Isolado (Linha grave sincopada)
const bassL = new Float32Array(TOTAL_SAMPLES);
const bassR = new Float32Array(TOTAL_SAMPLES);

for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const t = i / SAMPLE_RATE;
  const chord = chords.find(c => t >= c.start && t < c.end) || chords[0];
  const barT = t % 2.0;

  // Bossa bass toca no 1 (fundamental) e no 2 (quinta)
  const isFirstBeat = barT < 1.0;
  const f0 = isFirstBeat ? chord.bass[0] : chord.bass[1];
  const beatT = barT % 1.0;
  const bassEnv = Math.exp(-beatT * 2.2);

  // Baixo: fundamental densa e 2º harmônico forte, roll-off agressivo acima de 300Hz
  let val = Math.sin(2 * Math.PI * f0 * t) * 0.7;
  val += Math.sin(2 * Math.PI * f0 * 2 * t) * 0.35;
  val += Math.sin(2 * Math.PI * f0 * 3 * t) * 0.1;

  const sampleVal = val * bassEnv * 0.45;
  bassL[i] = sampleVal;
  bassR[i] = sampleVal;
}

// 4. Mix Completo (Violão + Guitarra + Baixo + Percussão Bossa)
const fullL = new Float32Array(TOTAL_SAMPLES);
const fullR = new Float32Array(TOTAL_SAMPLES);

for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const t = i / SAMPLE_RATE;
  // Chimbal suave / vassourinha de Bossa Nova
  const noise = (Math.random() * 2 - 1) * 0.04 * (i % 5500 < 1500 ? 1 : 0.2);

  fullL[i] = nylonL[i] * 0.6 + electricL[i] * 0.4 + bassL[i] * 0.7 + noise;
  fullR[i] = nylonR[i] * 0.6 + electricR[i] * 0.4 + bassR[i] * 0.7 + noise;
}

const outDir = path.resolve('public/audio/comparative');
fs.writeFileSync(path.join(outDir, 'nylon_guitar_isolated.wav'), createWavBuffer([nylonL, nylonR]));
fs.writeFileSync(path.join(outDir, 'electric_guitar_isolated.wav'), createWavBuffer([electricL, electricR]));
fs.writeFileSync(path.join(outDir, 'bass_isolated.wav'), createWavBuffer([bassL, bassR]));
fs.writeFileSync(path.join(outDir, 'full_mix.wav'), createWavBuffer([fullL, fullR]));

console.log('4 Comparative Audio WAV files successfully generated in public/audio/comparative/:');
console.log('1. full_mix.wav (8.0s, 44.1kHz stereo)');
console.log('2. nylon_guitar_isolated.wav (8.0s, 44.1kHz stereo)');
console.log('3. electric_guitar_isolated.wav (8.0s, 44.1kHz stereo)');
console.log('4. bass_isolated.wav (8.0s, 44.1kHz stereo)');
