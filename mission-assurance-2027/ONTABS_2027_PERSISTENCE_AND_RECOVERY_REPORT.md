# OnTabs 2027 — Persistence & Recovery Report

- **Active Persistence:** Atomic JSON store at `data/ontabs-store.json` (`src/server/db.ts`) using PID/timestamp/random `.tmp` + retry `renameSync`.
- **Hardening Applied (`VERIFIED`):** `Database.init()` now preserves corrupted store files to `ontabs-store.json.corrupt.<timestamp>` before initializing an empty fallback schema, eliminating silent data loss on parse failure.
- **SQLite Decision (`DEFERRED`):** Keeping atomic JSON for current single-node local-first scale avoids native SQLite build toolchain friction while preserving zero-dependency portability; SQLite migration remains a clean future step if library sizes exceed tens of thousands of records.
