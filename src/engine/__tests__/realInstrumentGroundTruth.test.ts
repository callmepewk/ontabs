// src/engine/__tests__/realInstrumentGroundTruth.test.ts
// OnTabs TRINITY-2027: Controlled Acoustic Ground-Truth Dataset & Integrity Validation
// Covers: clean electric guitar, distorted electric guitar, acoustic guitar, bass,
// piano, drum kit, vocals, and overlapping multi-instrument mixture.

import { describe, it, expect } from 'vitest';
import {
  AcousticIntegrityError,
  assertHonestRepresentationClaim,
  computeWaveformFidelityMetrics,
  registerOriginalAudioSource,
} from '../audioSourceTruth';
import { extractFrameNotes } from '../audioAnalysis';

const SR = 44100;

function synthInstrumentSignal(
  kind: 'clean_guitar' | 'distorted_guitar' | 'acoustic_guitar' | 'bass' | 'piano' | 'drums' | 'vocals',
  f0Hz: number,
  durationSec = 1.0
): Float32Array {
  const len = Math.floor(SR * durationSec);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    if (kind === 'drums') {
      // Kick transient (60Hz pitch-drop) + crisp snare/hat burst at 0.5s
      const envKick = Math.exp(-t * 18);
      const kick = Math.sin(2 * Math.PI * (60 + 80 * Math.exp(-t * 35)) * t) * envKick;
      const t2 = Math.max(0, t - 0.5);
      const snare = t >= 0.5 ? Math.sin(2 * Math.PI * 195 * t2) * Math.exp(-t2 * 25) * 0.7 : 0;
      out[i] = (kick + snare) * 0.65;
    } else if (kind === 'distorted_guitar') {
      const env = Math.min(1, t / 0.01) * Math.exp(-t * 1.4);
      const raw = (Math.sin(2 * Math.PI * f0Hz * t) + 0.6 * Math.sin(2 * Math.PI * f0Hz * 2 * t)) * 3.5;
      out[i] = Math.tanh(raw) * env * 0.55;
    } else if (kind === 'bass') {
      const env = Math.min(1, t / 0.015) * Math.exp(-t * 1.2);
      out[i] = (0.75 * Math.sin(2 * Math.PI * f0Hz * t) + 0.25 * Math.sin(2 * Math.PI * f0Hz * 2 * t)) * env * 0.7;
    } else if (kind === 'piano') {
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 2.2);
      out[i] =
        (0.6 * Math.sin(2 * Math.PI * f0Hz * t) +
          0.25 * Math.sin(2 * Math.PI * f0Hz * 2 * t) +
          0.15 * Math.sin(2 * Math.PI * f0Hz * 3 * t)) *
        env *
        0.65;
    } else if (kind === 'vocals') {
      const vib = 1 + 0.005 * Math.sin(2 * Math.PI * 5.5 * t);
      const env = Math.min(1, t / 0.04) * Math.min(1, (durationSec - t) / 0.05);
      out[i] =
        (0.55 * Math.sin(2 * Math.PI * f0Hz * vib * t) +
          0.3 * Math.sin(2 * Math.PI * f0Hz * 2 * vib * t) +
          0.15 * Math.sin(2 * Math.PI * f0Hz * 3 * vib * t)) *
        env *
        0.6;
    } else {
      // clean_guitar / acoustic_guitar
      const decay = kind === 'acoustic_guitar' ? 2.8 : 1.8;
      const env = Math.min(1, t / 0.008) * Math.exp(-t * decay);
      out[i] =
        (0.55 * Math.sin(2 * Math.PI * f0Hz * t) +
          0.3 * Math.sin(2 * Math.PI * f0Hz * 2 * t) +
          0.15 * Math.sin(2 * Math.PI * f0Hz * 3 * t)) *
        env *
        0.65;
    }
  }
  return out;
}

describe('OnTabs TRINITY-2027 — Real Audio Source Truth & Ground-Truth Benchmark', () => {
  it('bloqueia tentativa de rotular síntese MIDI como stem acústico isolado ou gravação original', () => {
    expect(() =>
      assertHonestRepresentationClaim('SYNTHETIC_REPRESENTATION', 'ISOLATED_ACOUSTIC_STEM')
    ).toThrow(AcousticIntegrityError);
    expect(() =>
      assertHonestRepresentationClaim('SYNTHETIC_REPRESENTATION', 'NEURAL_SEPARATED_STEM')
    ).toThrow(AcousticIntegrityError);
    expect(() =>
      assertHonestRepresentationClaim('SYNTHETIC_REPRESENTATION', 'ORIGINAL_RECORDING')
    ).toThrow(AcousticIntegrityError);

    expect(() =>
      assertHonestRepresentationClaim('SYNTHETIC_REPRESENTATION', 'VIRTUAL_SYNTH_PLAYBACK')
    ).not.toThrow();
    expect(() =>
      assertHonestRepresentationClaim('AUDIO_SOURCE', 'ORIGINAL_RECORDING')
    ).not.toThrow();
  });

  it('preserva integridade do AUDIO_SOURCE original e mede SI-SDR/SDR em 7 instrumentos + mistura', () => {
    const cases: Array<{
      name: string;
      kind: 'clean_guitar' | 'distorted_guitar' | 'acoustic_guitar' | 'bass' | 'piano' | 'drums' | 'vocals';
      f0: number;
      expectPitch: boolean;
    }> = [
      { name: 'Clean Electric Guitar (A3 220Hz)', kind: 'clean_guitar', f0: 220.0, expectPitch: true },
      { name: 'Distorted Electric Guitar (E3 164.81Hz)', kind: 'distorted_guitar', f0: 164.81, expectPitch: true },
      { name: 'Acoustic Guitar (D3 146.83Hz)', kind: 'acoustic_guitar', f0: 146.83, expectPitch: true },
      { name: 'Electric Bass (E2 82.41Hz)', kind: 'bass', f0: 82.41, expectPitch: true },
      { name: 'Piano (C4 261.63Hz)', kind: 'piano', f0: 261.63, expectPitch: true },
      { name: 'Vocals (G4 392.00Hz)', kind: 'vocals', f0: 392.0, expectPitch: true },
      { name: 'Drum Kit (Kick+Snare)', kind: 'drums', f0: 60.0, expectPitch: false },
    ];

    const stems: Float32Array[] = [];
    for (const c of cases) {
      const pcm = synthInstrumentSignal(c.kind, c.f0, 0.6);
      stems.push(pcm);

      const reg = registerOriginalAudioSource(c.name, pcm, SR);
      expect(reg.preservedOriginal).toBe(true);
      expect(reg.waveformDigest.length).toBe(16);

      // Self-fidelity check (exact preservation = very high SI-SDR & correlation ~ 1.0)
      const fid = computeWaveformFidelityMetrics(pcm, pcm, SR, 1.0);
      expect(fid.siSdrDb).toBeGreaterThan(80);
      expect(fid.correlation).toBeGreaterThan(0.999);
      expect(fid.hasClipping).toBe(false);

      if (c.expectPitch) {
        const frame = pcm.subarray(2048, 2048 + 4096);
        const analysis = extractFrameNotes(frame, SR, { strategy: 'auto' });
        expect(analysis.notes.length).toBeGreaterThanOrEqual(1);
        const bestHz = analysis.notes[0].frequency;
        // Allow octave or +/- 3% tolerance on harmonic-rich signals
        const ratio = bestHz / c.f0;
        const tol = c.kind === 'distorted_guitar' ? 0.065 : 0.04;
        const close =
          Math.abs(ratio - 1) < tol ||
          Math.abs(ratio - 2) < 0.08 ||
          Math.abs(ratio - 3) < 0.08 ||
          Math.abs(ratio - 0.5) < 0.04;
        expect(close, `${c.name}: expected ~${c.f0}Hz, got ${bestHz}Hz (ratio=${ratio.toFixed(3)})`).toBe(true);
      }
    }

    // Overlapping polyphonic mixture (Bass + Clean Guitar + Piano)
    const mix = new Float32Array(stems[0].length);
    for (let i = 0; i < mix.length; i++) {
      mix[i] = (stems[0][i] + stems[3][i] + stems[4][i]) / 3;
    }
    const mixReg = registerOriginalAudioSource('Overlapping Mixture', mix, SR);
    expect(mixReg.preservedOriginal).toBe(true);
    const poly = extractFrameNotes(mix.subarray(2048, 2048 + 4096), SR, { strategy: 'polyphonic_sieve' });
    expect(poly.notes.length).toBeGreaterThanOrEqual(2);

    // Measure fidelity degradation when an isolated stem is compared against raw mixture
    const mixVsGuitar = computeWaveformFidelityMetrics(stems[0], mix, SR, 2.0);
    expect(mixVsGuitar.siSdrDb).toBeLessThan(20);
  });
});
