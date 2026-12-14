# OnTabs Free-First Infrastructure, Vercel & Scalability Report (Wave 7)

## 1. Vercel CLI Inspection
- **Installed Version:** `Vercel CLI 59.25.0`
- **Auth Status (`vercel whoami`):** `Error: The specified token is not valid. Use vercel login to generate a new token.` → **`HUMAN_GATE_REQUIRED`** (`HG-04`: `vercel login` / project link / deploy).
- **Prepared Config:** `vercel.json` configured for Vite static SPA (`npm run build` → `dist/`, SPA rewrites, security headers).

## 2. Free-First Architecture & Hard Technical Limits
- **What Vercel Hobby (Free Tier) CAN Host (`$0/mo`):**
  - Static React/Vite frontend (`dist/`), client-side WebAudio/DSP, MusicTheoryEngine, AlphaTab SVG rendering, and lightweight JSON APIs.
- **What Vercel Serverless CANNOT Host (Do NOT assume free tier supports this):**
  - `HDEMUCS_HIGH_MUSDB_PLUS` (`scripts/neuralStemWorker.py` requires Python 3.14, PyTorch, ~1.1 GB peak RAM, and 1.7–3.5s CPU per 8–12s audio — exceeding serverless bundle size & execution/memory limits).
- **Recommended Free-First Hybrid Topology:**
  1. **Frontend:** Vercel Hobby (`$0/mo`) or GitHub Pages.
  2. **CI/CD:** GitHub Actions (`.github/workflows/ontabs-ci.yml`, `2,000 free min/mo` on private / unlimited on public repos).
  3. **Heavy Neural Audio:** Local desktop Node/Python worker (`$0`) or self-hosted GPU/CPU worker (or HuggingFace Spaces / dedicated worker node when scaling to SaaS).

## 3. Scalability Classification
- **Client Engines (`MusicTheoryEngine`, `AudioEngine`, `AlphaTabViewer`):** `SCALABLE_VERIFIED` (runs on user browser CPU).
- **Backend Store (`data/ontabs-store.json`) & In-Memory Rate Limiter:** `LOCAL_ONLY` / `SCALABLE_WITH_CHANGES` (migrate to SQLite WAL via `LEGAL-DSS/infra/db/pragmas.ts` for single-node scale, or Postgres/Redis for multi-instance).
- **Neural Separation (`HDEMUCS_HIGH_MUSDB_PLUS`):** `LOCAL_ONLY` (`CC BY-NC-SA 4.0` weights + CPU RAM footprint).
