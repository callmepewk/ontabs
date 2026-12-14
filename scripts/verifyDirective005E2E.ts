// scripts/verifyDirective005E2E.ts — Diretiva 005: jornadas I (ASCII), K/L (publicação) e A (MIDI) em navegador real.
// Requer `npm run server` (3001) e `npx vite` (5173). CHROME_PATH opcional.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { exportToAsciiTab, exportToMidi } from '../src/engine/tabExport';
import type { Tab } from '../src/types/domain';

const BASE = process.env.ONTABS_URL ?? 'http://127.0.0.1:5173';
const OUT = path.resolve(process.argv[2] ?? 'docs/engineering/evidence/directive005-e2e');
fs.mkdirSync(OUT, { recursive: true });

async function main() {
  const dropD: Tab = {
    id: 'fx', title: 'Riff Drop D', artist: 'OnTabs', instrument: 'guitar', tuning: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    bpm: 100, durationSeconds: 6, difficulty: 'beginner', sections: [], createdAt: '', updatedAt: '', source: 'manual',
    notes: [0, 0.5, 1, 1.5].flatMap((t, i) => [{ timestamp: t, stringNumber: 6, fret: i % 2 ? 3 : 0 }, { timestamp: t, stringNumber: 5, fret: i % 2 ? 3 : 0 }]),
  };
  const asciiPath = path.join(OUT, 'fixture_riff_dropd.txt');
  fs.writeFileSync(asciiPath, exportToAsciiTab(dropD));
  const midiPath = path.join(OUT, 'fixture_riff_dropd.mid');
  fs.writeFileSync(midiPath, exportToMidi(dropD));

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const r: Record<string, unknown> = {};

  // K/L — visitante anônimo: biblioteca e obra em quarentena
  await page.goto(`${BASE}/library`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(OUT, '01_biblioteca_anonima.png') });
  r.anonymousSongsApi = await page.evaluate(async () => (await (await fetch('/api/songs?page=1&pageSize=50')).json()).total);
  r.anonymousCatalogApi = await page.evaluate(async () => (await (await fetch('/api/catalog')).json()).assets.map((a: { title: string; publicationPolicy: { status: string } }) => `${a.title} [${a.publicationPolicy.status}]`));
  r.quarantinedSongStatus = await page.evaluate(async () => (await fetch('/api/songs/song_mpb_carinhoso')).status);
  r.quarantinedSongReason = await page.evaluate(async () => (await (await fetch('/api/songs/song_mpb_carinhoso')).json()).publicationPolicy?.reason);
  await page.goto(`${BASE}/tab/tab_mpb_carinhoso`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  r.quarantinedTabPageText = await page.locator('[data-testid=content-unavailable-reason]').textContent().catch(() => null);
  await page.screenshot({ path: path.join(OUT, '02_obra_em_quarentena.png') });

  // Sessão
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  const reg = await page.evaluate(async () => {
    const res = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `e2e005.${Date.now()}@example.com`, password: 'Senha-forte-123' }) });
    return { status: res.status, json: await res.json() };
  });
  r.register = reg.status;
  r.registeredRole = reg.json.user?.role;
  // RT-06: a sessão já está no cookie HttpOnly do navegador (cadastro feito dentro da página)

  // I — ASCII
  await page.goto(`${BASE}/converter`, { waitUntil: 'networkidle' });
  await page.setInputFiles('input[type=file]', asciiPath);
  await page.waitForURL(/\/tab\/tab_ascii_/, { timeout: 15000 });
  await page.waitForTimeout(1500);
  r.asciiTabUrl = page.url().replace(BASE, '');
  const asciiId = String(r.asciiTabUrl).split('/').pop();
  const asciiSaved = await page.evaluate(async (id) => (await fetch(`/api/tabs/${id}`, {})).json(), asciiId);
  r.asciiTuning = asciiSaved.tuning;
  r.asciiNotes = asciiSaved.notes.length;
  r.asciiProvenance = asciiSaved.provenance;
  await page.screenshot({ path: path.join(OUT, '03_tab_importada_ascii.png') });

  // A — MIDI (regressão)
  await page.goto(`${BASE}/converter`, { waitUntil: 'networkidle' });
  await page.setInputFiles('input[type=file]', midiPath);
  await page.waitForURL(/\/tab\/tab_midi_/, { timeout: 15000 });
  r.midiTabUrl = page.url().replace(BASE, '');

  r.pageErrors = errors;
  fs.writeFileSync(path.join(OUT, 'directive005_e2e_report.json'), JSON.stringify(r, null, 2));
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
  const ok = r.quarantinedSongStatus === 451 && String(r.quarantinedTabPageText).includes('2077') && r.registeredRole === 'user' && JSON.stringify(r.asciiTuning) === JSON.stringify(dropD.tuning) && r.asciiNotes === 8 && errors.length === 0;
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
