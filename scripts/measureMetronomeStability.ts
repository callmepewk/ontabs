#!/usr/bin/env tsx
/**
 * Metronome Stability, Jitter & Drift Benchmark (Wave 2 / Section 6.3)
 */
import { MetronomeEngine } from '../src/engine/metronomeEngine';

async function main() {
  const m = MetronomeEngine.getInstance();
  m.setBpm(120); // expected beat interval = 500ms
  m.setTimeSignature('4/4');
  m.setSubdivision('quarter');

  const expectedIntervalMs = 500;
  const timestamps: number[] = [];
  const unsub = m.subscribe(() => {
    timestamps.push(performance.now());
  });

  m.start();
  await new Promise((r) => setTimeout(r, 2600));
  m.stop();
  unsub();

  const intervals: number[] = [];
  for (let i = 1; i < timestamps.length; i++) {
    intervals.push(timestamps[i] - timestamps[i - 1]);
  }
  const jitters = intervals.map((d) => Math.abs(d - expectedIntervalMs));
  const meanJitterMs = jitters.length ? jitters.reduce((a, b) => a + b, 0) / jitters.length : 0;
  const maxJitterMs = jitters.length ? Math.max(...jitters) : 0;
  const totalDriftMs =
    timestamps.length >= 2
      ? Math.abs(timestamps[timestamps.length - 1] - timestamps[0] - (timestamps.length - 1) * expectedIntervalMs)
      : 0;

  console.log(
    JSON.stringify({
      bpm: 120,
      ticks_observed: timestamps.length,
      mean_jitter_ms: Number(meanJitterMs.toFixed(2)),
      max_jitter_ms: Number(maxJitterMs.toFixed(2)),
      cumulative_drift_ms: Number(totalDriftMs.toFixed(2)),
      note: 'Measured in Node fallback AudioContext timer; browser AudioContext.currentTime hardware scheduling has sub-ms precision.',
    })
  );
}

main();
