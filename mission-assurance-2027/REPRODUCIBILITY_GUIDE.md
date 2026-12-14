# OnTabs Reproducibility Guide

Every verification workflow is executable via standardized `npm` scripts backed by `scripts/verifiabilityEngine.ts` and logged to `mission-assurance-2027/EVIDENCE_LEDGER.jsonl`:

- `npm run verify:fast` — TypeScript check + Music Theory, Security Hardening, Real Instrument Ground Truth + Gap Finder.
- `npm run verify:security` — Security hardening, admin authorization, access state machine, and media validator suites.
- `npm run verify:acoustic` — Neural HDemucs separation + real-instrument pipelines + ground truth suites.
- `npm run verify:e2e` — Headless Playwright browser E2E across all 10 primary routes (`ONTABS_2027_UI_INTERACTION_COVERAGE.json`).
- `npm run verify:full` — Full Vitest regression (`npm test`), production build (`npm run build`), `gap-check`, and metronome jitter/drift benchmark.
- `npm run verify:report` — Regenerates `VERIFIABILITY_REPORT.md` and `EVIDENCE_LEDGER.md` from the append-only ledger.
