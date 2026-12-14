// scripts/verifyMidiImportJourneyE2E.ts — Diretiva 004, Jornadas A/G/H (entrada simbólica MIDI)
// Navegador real: Converter → upload .mid → tab salva no backend → visualizador da tab.
// Requer: `npm run server` (3001) e `npx vite` (5173). CHROME_PATH opcional.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { exportToMidi } from '../src/engine/tabExport';
import type { Tab } from '../src/types/domain';

const BASE = process.env.ONTABS_URL ?? 'http://127.0.0.1:5173';
const OUT = path.resolve(process.argv[2] ?? 'docs/engineering/evidence/midi-import-e2e');
fs.mkdirSync(OUT, { recursive: true });

async function main() {
  // Fixture: escala de Sol maior (G2..G3) escrita como Tab e exportada pelo próprio OnTabs
  const scale = [43, 45, 47, 48, 50, 52, 54, 55];
  const fixture: Tab = {
    id: 'fixture', title: 'Escala Sol maior', artist: 'OnTabs', instrument: 'guitar',
    tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], bpm: 100, durationSeconds: 6, difficulty: 'beginner',
    sections: [], createdAt: '', updatedAt: '', source: 'manual',
    notes: scale.map((m, i) => {
      const s = m < 45 ? 6 : m < 50 ? 5 : m < 55 ? 4 : 3;
      const base = { 6: 40, 5: 45, 4: 50, 3: 55 }[s]!;
      return { timestamp: i * 0.6, stringNumber: s, fret: m - base, duration: 0.5 };
    }),
  };
  const midiPath = path.join(OUT, 'fixture_escala_sol.mid');
  fs.writeFileSync(midiPath, exportToMidi(fixture));
  const badPath = path.join(OUT, 'fixture_corrompido.mid');
  fs.writeFileSync(badPath, Buffer.from('MThd\0\0\0\x06\0\0\0\x01', 'binary'));

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const report: Record<string, unknown> = {};

  // Sessão real via API (registro), token no localStorage do app
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  const email = `midi.e2e.${Date.now()}@example.com`;
  const reg = await page.evaluate(async (email) => {
    const r = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Password123!', name: 'E2E' }) });
    return { status: r.status, json: await r.json() };
  }, email);
  report.register = reg.status;
  // RT-06: a sessão já está no cookie HttpOnly do navegador (cadastro feito dentro da página)

  // Caso inválido primeiro (Jornada H)
  await page.goto(`${BASE}/converter`, { waitUntil: 'networkidle' });
  await page.setInputFiles('input[type=file]', badPath);
  await page.waitForTimeout(800);
  report.invalidFileMessage = await page.locator('text=/Arquivo MIDI inválido/').first().textContent().catch(() => null);
  await page.screenshot({ path: path.join(OUT, '01_converter_midi_invalido.png') });

  // Caso válido (Jornadas A/G)
  await page.setInputFiles('input[type=file]', midiPath);
  await page.waitForURL(/\/tab\//, { timeout: 15000 });
  report.navigatedTo = page.url().replace(BASE, '');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, '02_tab_importada_do_midi.png'), fullPage: false });

  report.scaleStrummingLabel = await page.locator('[data-testid=strumming-provenance]').first().textContent().catch(() => null);

  const tabId = report.navigatedTo.toString().split('/').pop()!;
  const saved = await page.evaluate(async (id) => (await fetch(`/api/tabs/${id}`, {})).json(), tabId);
  const tm = [40, 45, 50, 55, 59, 64];
  const pitches = (saved.notes as { stringNumber: number; fret: number }[]).map((n) => tm[6 - n.stringNumber] + n.fret);
  report.savedNotes = saved.notes.length;
  report.savedPitches = pitches;
  report.pitchesMatchFixture = JSON.stringify(pitches) === JSON.stringify(scale);
  // Jornada B: acordes batidos (G maior, 6 cordas) → a levada deve ser MEDIDA, não sugerida
  const sixteenth = 60 / 100 / 4;
  const gShape = [[6, 3], [5, 2], [4, 0], [3, 0], [2, 0], [1, 3]];
  const strumSlots = [0, 4, 6, 10, 12, 14];
  const chordTab: Tab = { ...fixture, id: 'fixture_chords', title: 'Acordes batidos', notes: [] };
  for (let bar = 0; bar < 4; bar++) for (const slot of strumSlots) for (const [st, fr] of gShape)
    chordTab.notes.push({ timestamp: (bar * 16 + slot) * sixteenth, stringNumber: st, fret: fr, duration: sixteenth * 1.8 });
  const chordPath = path.join(OUT, 'fixture_acordes_batidos.mid');
  fs.writeFileSync(chordPath, exportToMidi(chordTab));
  await page.goto(`${BASE}/converter`, { waitUntil: 'networkidle' });
  await page.setInputFiles('input[type=file]', chordPath);
  await page.waitForURL(/\/tab\/tab_midi/, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const badge = page.locator('[data-testid=strumming-provenance]').first();
  await badge.scrollIntoViewIfNeeded().catch(() => null);
  report.chordStrummingLabel = await badge.textContent().catch(() => null);
  report.chordStrummingName = await page.locator('text=/Levada medida na tab/').first().textContent().catch(() => null);
  await page.screenshot({ path: path.join(OUT, '03_levada_medida_na_tab.png') });

  report.pageErrors = errors;
  fs.writeFileSync(path.join(OUT, 'midi_import_e2e_report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
  if (!report.pitchesMatchFixture || !report.invalidFileMessage || !String(report.chordStrummingLabel).includes('medida')) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
