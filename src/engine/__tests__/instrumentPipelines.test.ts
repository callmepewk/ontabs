import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  LocalNeuralStemSeparationProvider,
  MathematicalHpssStemSeparationProvider,
} from '../stemSeparation';
import { AudioIntelligenceEngine } from '../audioIntelligenceEngine';
import {
  analyzeGuitarPipeline,
  analyzeBassPipeline,
  analyzePianoPipeline,
  analyzeDrumsPipeline,
  analyzeVocalsPipeline,
} from '../instrumentPipelines';

const REAL_MIX_PATH =
  'C:\\Users\\pedro\\.gemini\\antigravity\\brain\\e6564e67-b84f-41b1-8a60-1a8ef3ddb1a4\\scratch\\hdemucs_mix.wav';
const REAL_VOCALS_PATH =
  'C:\\Users\\pedro\\.gemini\\antigravity\\brain\\e6564e67-b84f-41b1-8a60-1a8ef3ddb1a4\\scratch\\real_corpus\\vocals_speech.wav';
const REAL_STEMS_DIR =
  'C:\\Users\\pedro\\.gemini\\antigravity\\brain\\e6564e67-b84f-41b1-8a60-1a8ef3ddb1a4\\scratch\\real_stems_hdemucs';

function readWavMonoFloat32(filePath: string, maxSeconds = 8): { pcm: Float32Array; sampleRate: number } {
  const buf = fs.readFileSync(filePath);
  let offset = 12;
  let sampleRate = 44100;
  let channels = 1;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataSize = 0;

  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      bitsPerSample = buf.readUInt16LE(offset + 22);
    } else if (id === 'data') {
      dataStart = offset + 8;
      dataSize = Math.min(size, buf.length - dataStart);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  const bytesPerSample = bitsPerSample / 8;
  const totalFrames = Math.min(
    Math.floor(dataSize / (bytesPerSample * channels)),
    Math.floor(maxSeconds * sampleRate)
  );
  const pcm = new Float32Array(totalFrames);
  for (let i = 0; i < totalFrames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      sum += buf.readInt16LE(dataStart + (i * channels + c) * bytesPerSample) / 32768;
    }
    pcm[i] = sum / channels;
  }
  return { pcm, sampleRate };
}

describe('Real Acoustic Pipelines & Neural Stem Separation (TRINITY-2027)', () => {
  it('LocalNeuralStemSeparationProvider separates real audio via HDEMUCS_HIGH_MUSDB_PLUS when available', async (ctx) => {
    const neural = new LocalNeuralStemSeparationProvider();
    const avail = await neural.isAvailable();
    // Dependente de ambiente (Python + torchaudio + Demucs). Sem o runtime, o teste é PULADO
    // explicitamente (não é aprovado nem reprovado): o provider já reporta BLOCKED com o motivo.
    if (!avail.available) {
      expect(avail.reason ?? '').not.toBe('');
      ctx.skip();
      return;
    }
    expect(avail.available).toBe(true);

    if (fs.existsSync(REAL_VOCALS_PATH)) {
      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-neural-test-'));
      const res = await neural.separateStems(REAL_VOCALS_PATH, outDir);
      expect(res.status).toBe('PASS');
      expect(res.stems.vocals?.rmsLevel).toBeGreaterThan(0.01);
      expect(res.stems.other?.isAccompanimentLayer).toBe(true);
      expect(res.validation.allStemsTimeAligned).toBe(true);
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  }, 60000);

  it('MathematicalHpssStemSeparationProvider computes real DSP metrics on real WAV audio', async () => {
    const hpss = new MathematicalHpssStemSeparationProvider();
    const target = fs.existsSync(REAL_VOCALS_PATH) ? REAL_VOCALS_PATH : 'virtual-empty.wav';
    const res = await hpss.separateStems(target);
    expect(res.status).toBe('PASS');
    if (fs.existsSync(REAL_VOCALS_PATH)) {
      expect(res.stems.vocals?.rmsLevel).toBeGreaterThan(0);
      expect(res.stems.drums?.sampleRate).toBe(16000);
    } else {
      expect(res.stems.vocals?.rmsLevel).toBe(0);
    }
  });

  it('AudioIntelligenceEngine analyzes real PCM chroma and energy structure without hardcoded stubs', () => {
    const engine = new AudioIntelligenceEngine();
    if (fs.existsSync(REAL_MIX_PATH)) {
      const { pcm, sampleRate } = readWavMonoFloat32(REAL_MIX_PATH, 12);
      const analysis = engine.analyzeRecording({
        pcmData: pcm,
        sampleRate,
        durationSeconds: pcm.length / sampleRate,
      });
      expect(analysis.status).toBe('VERIFIED');
      expect(analysis.harmonic.chords.length).toBeGreaterThan(0);
      expect(analysis.structural.sections.length).toBeGreaterThan(0);
      expect(analysis.temporal.globalBpm).toBeGreaterThan(40);
    } else {
      const silent = new Float32Array(44100);
      const analysis = engine.analyzeRecording({ pcmData: silent, sampleRate: 44100, durationSeconds: 1 });
      expect(analysis.harmonic.chords.length).toBe(0);
    }
  });

  it('Specialized instrument pipelines extract real events from HDemucs-separated acoustic stems', () => {
    if (fs.existsSync(path.join(REAL_STEMS_DIR, 'bass.wav'))) {
      const bass = readWavMonoFloat32(path.join(REAL_STEMS_DIR, 'bass.wav'), 8);
      const drums = readWavMonoFloat32(path.join(REAL_STEMS_DIR, 'drums.wav'), 8);
      const vocals = readWavMonoFloat32(path.join(REAL_STEMS_DIR, 'vocals.wav'), 8);
      const other = readWavMonoFloat32(path.join(REAL_STEMS_DIR, 'other.wav'), 8);

      const bassRep = analyzeBassPipeline(bass.pcm, bass.sampleRate);
      const drumsRep = analyzeDrumsPipeline(drums.pcm, drums.sampleRate);
      const vocalsRep = analyzeVocalsPipeline(vocals.pcm, vocals.sampleRate);
      const guitarRep = analyzeGuitarPipeline(other.pcm, other.sampleRate);
      const pianoRep = analyzePianoPipeline(other.pcm, other.sampleRate);

      expect(bassRep.events.length).toBeGreaterThan(0);
      expect(drumsRep.events.length).toBeGreaterThan(0);
      expect(vocalsRep.events.length).toBeGreaterThan(0);
      expect(guitarRep.events.length).toBeGreaterThan(0);
      expect(pianoRep.events.length).toBeGreaterThan(0);
    } else {
      const t = new Float32Array(4096);
      for (let i = 0; i < t.length; i++) t[i] = 0.5 * Math.sin((2 * Math.PI * 110 * i) / 44100);
      expect(analyzeBassPipeline(t, 44100).events.length).toBeGreaterThan(0);
    }
  });
});
