# OnTabs 2027 — Phase 0 Forensic Baseline & Real Musical Capability Inventory

**Mission:** `ONTABS-ACOUSTIC-PRODUCT-ASSURANCE-2027` + `ONTABS-TOTAL-MUSICAL-CAPABILITY-2027`  
**Baseline Git:** `recovery/core-remediation` @ `1350deb972b224f9d9cf6ed8b092f1c7e5e01ec2` (`46` pre-existing dirty entries preserved)  
**Host Hardware:** Node `v26.7.0`, Python `3.14.7`, Windows audio devices incl. `Dispositivo de áudio USB` (OK).

## Real Musical Capability Inventory (14 Categories)

| Category | Status | Existing Real Implementation | Identified Gaps / Stubs |
|---|---|---|---|
| 1. Music Theory | `PARTIAL` | `notes.ts`, `keyDetection.ts`, `chords.ts`, `dualChordEngine.ts` | Missing scale/mode generator, harmonic field (campo harmônico) builder, cadence generator |
| 2. Harmony & Chord Explorer | `PARTIAL` | `CHORD_TEMPLATES`, `tunings.ts`, `fretOptimization.ts`, `ChordDiagramWidget.tsx` | Missing interactive Chord Explorer UI, piano keyboard mapping UI, interval constructor |
| 3. Musical Frequencies & Spectral | `PARTIAL` | `midiToFrequency(midi, a4)`, `computeFftMagnitudes`, `ActiveListenerWidget` RMS meter | Missing FFT/waveform/spectrogram plot UI & theoretical vs played comparison |
| 4. Tuner | `PARTIAL` | `ActiveListenerWidget.tsx` (`getUserMedia`), `activeListener.ts` (`calculateTunerPitch`) | Missing `enumerateDevices()` selector; F0 vs harmonics disambiguation in live tuner |
| 5. Metronome | `PARTIAL` | `metronomeEngine.ts` (WebAudio 100ms lookahead, `tap()`, 4/4 3/4 2/4 6/8) | Missing subdivisions (8th, 16th, triplets) and count-in |
| 6. Audio Playback & Signal Integrity | `PARTIAL` | `AudioEngine` (`playbackRate`, loop region, EQ/compressor), `SessionClock` | `playbackRate` alters pitch; no `AudioWorklet` |
| 7. Source Separation | `PARTIAL` | `scripts/neuralStemWorker.py` (`HDEMUCS_HIGH_MUSDB_PLUS`), `MathematicalHpssStemSeparationProvider` | `neuralStemWorker.py` only measured mixture-sum SI-SDR, not per-stem ground truth; Node-only neural |
| 8. Musical Intelligence | `PARTIAL` | `audioIntelligenceEngine.ts` (chroma + RMS), `harmonicSieve.ts`, `instrumentPipelines.ts` | `other` is mixed residual; no per-class instrument classifier or melody/harmony extractor |
| 9. Selective Listening & Stem Mixer | `PARTIAL` | `stemsMixer.ts`, `StemsMixerWidget.tsx` | `PlayScreen.tsx:677` omits `onGainChange`; `SynchronizedTabPlayer.tsx` only wires `other` gain; no Rhythm/Harmony/Melody Only |
| 10. Practice & Study | `PARTIAL` | `TrainingPanel.tsx` loops/speeds, `ActiveListenerWidget` guided practice | Missing ear training, interval/chord/scale drills |
| 11. Notation & Tablature | `PARTIAL` | `AlphaTabViewer.tsx` (beat-click seek/select), `tabEditor.ts`, `tabExport.ts` | Missing ChordPro import/export |
| 12. Persistence & Lifecycle | `PARTIAL` | `src/server/db.ts` (`data/ontabs-store.json` atomic rename) | `init()` overwrites corrupt JSON without `.corrupt` backup; missing rename/duplicate/restore |
| 13. Cybersecurity | `PARTIAL` | `mediaValidator.ts` magic-bytes, `execFile` no-shell | `@ontabs.com` register owner escalation; `'visitor'` shared bucket; `GET /api/setlists/:id` IDOR; CORS `*`; no CSP/rate-limit; `===` secret compare; unbounded worker input |
| 14. UI/UX & Runners | `PARTIAL` | `App.tsx` (16 routes), `gapFinder.ts`, Playwright scripts | `gapFinder.ts` is static; `StemsMixerWidget` partially UI-only |
