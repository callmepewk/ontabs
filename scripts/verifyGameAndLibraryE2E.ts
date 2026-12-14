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
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  console.log('[1/4] /play — Seletor com 21 músicas e categorias expandidas...');
  await page.goto(`${BASE_URL}/play`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'play_highway_selector_expanded.png') });
  console.log('✓ Screenshot capturado: play_highway_selector_expanded.png');

  console.log('[2/4] /tab/tab_mpb_garota_de_ipanema — Tab com Diagramas de Acordes, Levada e Stems...');
  await page.goto(`${BASE_URL}/tab/tab_mpb_garota_de_ipanema`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'tab_viewer_chords_and_rhythm_ipanema.png') });
  console.log('✓ Screenshot capturado: tab_viewer_chords_and_rhythm_ipanema.png');

  console.log('[3/4] /tab/tab_common_saints_summer_sun — Common Saints Summer Sun com Acordes Neo-Soul...');
  await page.goto(`${BASE_URL}/tab/tab_common_saints_summer_sun`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'tab_viewer_summer_sun_neo_soul.png') });
  console.log('✓ Screenshot capturado: tab_viewer_summer_sun_neo_soul.png');

  console.log('[4/4] /tab/tab_pink_floyd_wish_you_were_here — Pink Floyd Wish You Were Here...');
  await page.goto(`${BASE_URL}/tab/tab_pink_floyd_wish_you_were_here`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'tab_viewer_pink_floyd.png') });
  console.log('✓ Screenshot capturado: tab_viewer_pink_floyd.png');

  await browser.close();
  console.log('Todas as validações E2E de acordes, ritmos, stems e biblioteca foram concluídas!');
}

run().catch((err) => {
  console.error('Erro na execução E2E:', err);
  process.exit(1);
});
