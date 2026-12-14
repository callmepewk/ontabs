# OnTabs Architecture Intelligence — Reusable Asset Registry (Wave 5)

Discovery performed read-only across `ontabs-app`, `JIMI`, `ENGINEERING`, and `LEGAL-DSS` (`blackCulture` excluded; `OPPORTUNITY_MACHINE` and `LCRS` not present on disk).

## Summary of Discovered Assets (25 Assets)
- **Highest Cross-Project Verified Reuse (`3` projects):**
  1. `AST-TEL-001` (`ENGINEERING_OBSERVABILITY_FABRIC` / `lifecycle_coordinator.py`) — `ENGINEERING`, `JIMI`, `LEGAL-DSS` (`REUSE_AS_IS`).
  2. `AST-SEC-001` (`AEGIS` Security & Policy Architecture) — `ENGINEERING`, `JIMI`, `LEGAL-DSS` (`REUSE_WITH_ADAPTER`).
  3. `AST-VER-001` (`Scientific Formulation Registry`) — `JIMI`, `ENGINEERING`, `ontabs-app` (`REUSE_WITH_ADAPTER`).
  4. `AST-VER-002` (`Gap Finder` Assurance Pattern) — `ENGINEERING`, `ontabs-app`, `LEGAL-DSS` (`REUSE_WITH_ADAPTER`).
- **High-Value Cross-Project `REUSE_AS_IS` Candidates for OnTabs:**
  - `AST-SEC-002`: `LEGAL-DSS/infra/net/fetch-seguro.ts` & `rate-limit.ts` (anti-SSRF DNS-rebinding defense for future URL audio connectors).
  - `AST-DAT-001`: `LEGAL-DSS/infra/db/pragmas.ts` (SQLite WAL hardening when OnTabs migrates beyond flat JSON).
  - `AST-TEL-002`: `ENGINEERING/.../windows_memory_governor.py` (RAM-aware worker scheduling for HDemucs inference).
- **OnTabs Proprietary Core Exportable to Other Projects:**
  - `AST-MUS-001` (`musicTheoryEngine.ts`), `AST-DSP-001` (`audioSourceTruth.ts`, `harmonicSieve.ts`), `AST-AUD-001` (`neuralStemWorker.py`, `evaluatePerStemQuality.py`), `AST-API-001` (zero-framework hardened HTTP server).
