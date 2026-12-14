import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';

const ARTIFACT_DIR = 'C:/Users/pedro/.gemini/antigravity/brain/e6564e67-b84f-41b1-8a60-1a8ef3ddb1a4/screenshots';
const BASE_URL = 'http://localhost:5173';

async function run() {
  if (!fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }

  console.log('Iniciando navegador com Playwright (msedge)...');
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 950 },
  });
  const page = await context.newPage();

  console.log('[1/4] Summer Sun (Common Saints) — Tablatura 230s e 632 Notas...');
  await page.goto(`${BASE_URL}/tab/tab_common_saints_summer_sun`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mandate_summer_sun_230s_full.png') });
  console.log('✓ Screenshot capturado: mandate_summer_sun_230s_full.png');

  console.log('[2/4] Active Listener: Afinador Cromático, Goertzel Chroma e Reconhecimento de Acordes...');
  // Clica no botão "Afinador & Ouvinte Ativo"
  const tunerBtn = page.getByRole('button', { name: /Afinador & Ouvinte Ativo|🎙️/i });
  if (await tunerBtn.count() > 0) {
    await tunerBtn.click();
    await page.waitForTimeout(1000);
  }
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mandate_active_listener_tuner_and_chords.png') });
  console.log('✓ Screenshot capturado: mandate_active_listener_tuner_and_chords.png');

  console.log('[3/4] Active Listener: Prática Guiada Nota a Nota...');
  const practiceBtn = page.getByRole('button', { name: /Prática Guiada/i });
  if (await practiceBtn.count() > 0) {
    await practiceBtn.click();
    await page.waitForTimeout(800);
  }
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mandate_active_listener_practice_mode.png') });
  console.log('✓ Screenshot capturado: mandate_active_listener_practice_mode.png');

  console.log('[4/4] Stems Mixer & Equalizador Paramétrico...');
  const stemsBtn = page.getByRole('button', { name: /Equalizador|Stems/i });
  if (await stemsBtn.count() > 0) {
    await stemsBtn.first().click();
    await page.waitForTimeout(800);
  }
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mandate_stems_and_eq.png') });
  console.log('✓ Screenshot capturado: mandate_stems_and_eq.png');

  await browser.close();
  console.log('Todas as evidências visuais de alta fidelidade foram capturadas com sucesso!');
}

run().catch((err) => {
  console.error('Erro na execução E2E:', err);
  process.exit(1);
});
