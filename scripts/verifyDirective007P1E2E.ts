// scripts/verifyDirective007P1E2E.ts — Diretiva 007 · P1: correções musicais vistas na tela (Chrome/Playwright).
// 1) Prática guiada mostra a posição REAL da tab em Drop D (antes: "C4 · Livre" para toda nota);
// 2) Acorde sem casas mostra as notas e "diagrama indisponível" (antes: desenho fixo de Lá menor);
// 3) Sem evidência, a levada aparece como "não identificada" (antes: preset de gênero pelo título).
// Requer `npm run server` (3001) e `npx vite` (5173).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.ONTABS_URL ?? 'http://127.0.0.1:5173';
const OUT = path.resolve(process.argv[2] ?? 'docs/engineering/evidence/directive007-p1-e2e');
fs.mkdirSync(OUT, { recursive: true });

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const r: Record<string, unknown> = {};

  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  const reg = await page.evaluate(async () => {
    const res = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `e2e007.${Date.now()}@example.com`, password: 'Senha-forte-123' }) });
    return res.json();
  });
  // RT-06: a sessão já está no cookie HttpOnly do navegador (cadastro feito dentro da página)
  const tabId = `tab_e2e007_${Date.now()}`;
  const saved = await page.evaluate(async (id) => {
    const res = await fetch('/api/tabs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id, title: 'Riff de teste 007 (Drop D)', artist: 'OnTabs (original)', instrument: 'guitar', tuning: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'],
        bpm: 90, durationSeconds: 8, difficulty: 'beginner', sections: [], source: 'manual',
        chords: [{ name: 'C#m', timestamp: 0 }, { name: 'D', timestamp: 2, frets: ['x', 'x', 0, 2, 3, 2] }],
        notes: [{ timestamp: 0, stringNumber: 6, fret: 0, duration: 0.5 }, { timestamp: 0.5, stringNumber: 5, fret: 2, duration: 0.5 }, { timestamp: 1, stringNumber: 4, fret: 4, duration: 0.5 }],
      }),
    });
    return res.status;
  }, tabId);
  r.tabSaveStatus = saved;

  await page.goto(`${BASE}/tab/${tabId}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  r.strummingUnknown = await page.locator('[data-testid=strumming-unknown]').textContent().catch(() => null);
  r.chordUnavailable = await page.locator('[data-testid=chord-diagram-unavailable]').first().textContent().catch(() => null);
  r.chordDiagramsTotal = await page.locator('[title^="Tocar acorde"]').count();
  await page.getByText('Ouvinte Ativo & Afinador').first().click();
  await page.waitForTimeout(500);
  await page.getByText('Prática Guiada Nota a Nota').first().click();
  await page.waitForTimeout(500);
  const bodyText = await page.evaluate(() => document.body.innerText);
  r.guidedPosition = bodyText.match(/Posição:\s*([^\n]+)/)?.[1] ?? null;
  r.guidedHasD2 = /\bD2\b/.test(bodyText);
  r.guidedHasLivre = /Posição:\s*Livre/.test(bodyText);
  await page.screenshot({ path: path.join(OUT, '01_pratica_guiada_drop_d.png'), fullPage: true });
  r.pageErrors = errors;
  fs.writeFileSync(path.join(OUT, 'directive007_p1_e2e_report.json'), JSON.stringify(r, null, 2));
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
  const ok = saved === 200 && String(r.guidedPosition).includes('Corda 6, Casa 0') && r.guidedHasD2 && !r.guidedHasLivre
    && String(r.chordUnavailable).includes('C# · E · G#') && String(r.chordUnavailable).includes('diagrama indisponível')
    && String(r.strummingUnknown).includes('não identificada') && errors.length === 0;
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
