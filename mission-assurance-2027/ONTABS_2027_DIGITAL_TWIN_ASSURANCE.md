# OnTabs 2027 — Independent Adversarial Digital Twin Assurance (Wave M)

- **Auditor Conversation ID:** `e09ecb70-bf49-4f2d-839a-06cc535cdac6`
- **Verdict:** `APPROVED_WITH_LIMITATIONS`

## 1. Independent Verification Summary
- **Targeted Vitest Suites:** `4 passed (4)` / `13 passed (13)` in `12.53s` (`musicTheoryEngine.test.ts` 3, `realInstrumentGroundTruth.test.ts` 2, `securityHardening.test.ts` 4, `instrumentPipelines.test.ts` 4).
- **Full Regression (Orchestrator Post-Final-Edit):** **`50 passed (50)` test files, `392 passed (392)` tests** in `45.87s`.
- **Production Build:** `tsc -b && vite build` (`163` modules, `7.43s` Twin / `7.33s` orchestrator).
- **Gap Finder:** `PASSED` (`19` backend routes, `16` frontend routes, `41` Music Engine modules, `42` test suites).
- **Per-Stem Scientific Evaluation:**
  - Unlabeled `hdemucs_mix.wav`: `per_stem_si_sdr: "UNKNOWN"` (mixture reconstruction `35.317 dB`, RTF `0.207x`).
  - Controlled out-of-sample mix (VOiCES speech + drums/bass/other): `bass` SI-SDR `21.869 dB`, `vocals` `13.916 dB`, `other` `7.378 dB`, `drums` `-4.768 dB`.
- **Security & Licensing:** Verified `SECURITY_HEADERS`, `timingSafeSecretEqual`, `@ontabs.com` auto-owner removal, `GET /api/setlists/:id` `403` IDOR block, `db.ts` `.corrupt` backup, `@coderline/alphatab@1.9.0` (`MPL-2.0`), and `HDEMUCS_HIGH_MUSDB_PLUS` (`CC BY-NC-SA 4.0` non-commercial weight restriction).

## 2. Explicit Honest Limitations
1. **`HG-01..HG-03` (`HUMAN_GATE_REQUIRED`):** Commercially cleared neural weights / AlphaTab commercial compliance, payment gateway activation, and Git commit/push/merge.
2. **Live Physical Microphone:** Not exercised in headless CI.
3. **Browser vs Node Neural Parity:** `LocalNeuralStemSeparationProvider` is Node-only (`child_process`); browser clients rely on WebAudio/DSP fallback.
4. **Controlled Per-Stem Weaknesses:** `drums` SI-SDR `-4.768 dB` on low-RMS drum window; `vocals` peak `0.999578` (`clipping: true`).
