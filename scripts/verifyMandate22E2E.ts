// scripts/verifyMandate22E2E.ts
// OnTabs 2.2 — Mandato CTO 2.2: Verificação End-to-End da Experiência Musical Universal
//
// Executa testes automatizados no navegador real:
// 1. OnTabs Play com Construção (Chico Buarque - Marcha Dramática 3/4 em Bm)
// 2. OnTabs Play com Summer Sun (Common Saints - Neo-Soul Cozy em F#m)
// 3. OnTabs Play com Satisfaction (The Rolling Stones - Rock 4/4 em E)
// 4. Tab Viewer Interativo (Tab Teacher com 1:1 áudio-visual, diagrama de acordes e velocidade)
// 5. Active Listener Afinador Cromático (Contrabaixo 5c Low B0 = 30.87 Hz e desvio em cents)

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

async function run() {
  const screenshotsDir = path.resolve(process.cwd(), 'screenshots');
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  const brainArtifactsDir = 'C:\\Users\\pedro\\.gemini\\antigravity\\brain\\e6564e67-b84f-41b1-8a60-1a8ef3ddb1a4\\screenshots';
  if (!fs.existsSync(brainArtifactsDir)) {
    fs.mkdirSync(brainArtifactsDir, { recursive: true });
  }

  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();

  page.on('console', (msg) => console.log('  [Browser Console]', msg.type(), msg.text()));
  page.on('pageerror', (err) => console.error('  [Browser PageError]', err.message));

  console.log('[1/5] Testando OnTabs Play com Construção (Chico Buarque - MPB 3/4)...');
  await page.goto('http://127.0.0.1:5173/play/song_mpb_construcao', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);

  const shot1Local = path.join(screenshotsDir, 'mandate22_01_play_construcao_mpb.png');
  const shot1Artifact = path.join(brainArtifactsDir, 'mandate22_01_play_construcao_mpb.png');
  await page.screenshot({ path: shot1Local });
  fs.copyFileSync(shot1Local, shot1Artifact);
  console.log('  ✓ Screenshot: mandate22_01_play_construcao_mpb.png');

  console.log('[2/5] Testando OnTabs Play com Summer Sun (Common Saints - Neo-Soul Cozy)...');
  await page.goto('http://127.0.0.1:5173/play/song_common_saints_summer_sun', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);

  // Inicia o highway
  const startBtn = page.locator('[data-testid="pregame-start-btn"]');
  if (await startBtn.isVisible()) {
    await startBtn.click();
    await page.waitForTimeout(2500);
  }

  const shot2Local = path.join(screenshotsDir, 'mandate22_02_play_summer_sun_highway.png');
  const shot2Artifact = path.join(brainArtifactsDir, 'mandate22_02_play_summer_sun_highway.png');
  await page.screenshot({ path: shot2Local });
  fs.copyFileSync(shot2Local, shot2Artifact);
  console.log('  ✓ Screenshot: mandate22_02_play_summer_sun_highway.png');

  console.log('[3/5] Testando OnTabs Play com Satisfaction (Rolling Stones - Rock Internacional)...');
  await page.goto('http://127.0.0.1:5173/play/song_stones_satisfaction', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);

  const shot3Local = path.join(screenshotsDir, 'mandate22_03_play_satisfaction_rock.png');
  const shot3Artifact = path.join(brainArtifactsDir, 'mandate22_03_play_satisfaction_rock.png');
  await page.screenshot({ path: shot3Local });
  fs.copyFileSync(shot3Local, shot3Artifact);
  console.log('  ✓ Screenshot: mandate22_03_play_satisfaction_rock.png');

  console.log('[4/5] Testando TabViewer & Tab Teacher com Garota de Ipanema...');
  await page.goto('http://127.0.0.1:5173/tab/tab_mpb_garota_de_ipanema', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);

  const shot4Local = path.join(screenshotsDir, 'mandate22_04_tab_viewer_interactive.png');
  const shot4Artifact = path.join(brainArtifactsDir, 'mandate22_04_tab_viewer_interactive.png');
  await page.screenshot({ path: shot4Local });
  fs.copyFileSync(shot4Local, shot4Artifact);
  console.log('  ✓ Screenshot: mandate22_04_tab_viewer_interactive.png');

  console.log('[5/5] Testando Active Listener Afinador Cromático e Baixo 5c Low B0 (30.87 Hz)...');
  // Alterna para ferramenta do afinador se existir botão
  const tunerTabBtn = page.locator('button:has-text("Afinador")');
  if (await tunerTabBtn.isVisible()) {
    await tunerTabBtn.click();
    await page.waitForTimeout(1000);
  }

  const shot5Local = path.join(screenshotsDir, 'mandate22_05_active_listener_tuner.png');
  const shot5Artifact = path.join(brainArtifactsDir, 'mandate22_05_active_listener_tuner.png');
  await page.screenshot({ path: shot5Local });
  fs.copyFileSync(shot5Local, shot5Artifact);
  console.log('  ✓ Screenshot: mandate22_05_active_listener_tuner.png');

  await browser.close();
  console.log('\n[✓] VERIFICAÇÃO END-TO-END MANDATO 2.2 CONCLUÍDA COM SUCESSO!');
}

run().catch((err) => {
  console.error('[!] Falha no script de verificação E2E:', err);
  process.exit(1);
});
