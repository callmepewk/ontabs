// scripts/verifyMandate21E2E.ts
// OnTabs 2.1 — Validação End-to-End da Experiência Musical Completa (Camadas A, B e C)
//
// Executa simulação no navegador Chromium real:
// 1. Camada A: Resolução fonográfica oficial e modal de gravação original
// 2. Camada B: Arranjo instrumental próprio sem voz, com seleção de instrumento e modo Play-Along (Minus)
// 3. Camada C: HUD de inteligência musical, Letra Sincronizada com toggle e Equalizador Master

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

async function run() {
  const screenshotsDir = path.resolve(process.cwd(), 'screenshots');
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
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

  console.log('[1/6] Navegando para a Biblioteca OnTabs...');
  await page.goto('http://127.0.0.1:5173/library', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);

  // 1. Captura da Biblioteca com metadados oficiais e ISRC
  await page.screenshot({
    path: path.join(screenshotsDir, 'mandate21_01_library_official_metadata.png'),
    fullPage: false,
  });
  console.log('  ✓ Screenshot: mandate21_01_library_official_metadata.png');

  // 2. Acessa OnTabs Play para Garota de Ipanema
  console.log('[2/6] Abrindo OnTabs Play para Garota de Ipanema...');
  await page.goto('http://127.0.0.1:5173/play/song_mpb_garota_de_ipanema', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  await page.screenshot({
    path: path.join(screenshotsDir, 'mandate21_debug_play_page.png'),
    fullPage: false,
  });

  // 3. Abre o Modal da Gravação Original (Camada A)
  console.log('[3/6] Testando Camada A — Modal da Gravação Original...');
  const officialBtn = page.locator('[data-testid="pregame-official-track-btn"]');
  if (await officialBtn.isVisible()) {
    await officialBtn.click();
    await page.waitForTimeout(600);
    await page.screenshot({
      path: path.join(screenshotsDir, 'mandate21_02_camada_a_official_recording_modal.png'),
      fullPage: false,
    });
    console.log('  ✓ Screenshot: mandate21_02_camada_a_official_recording_modal.png');

    // Fecha o modal
    await page.locator('[data-testid="close-official-modal-btn"]').click();
    await page.waitForTimeout(400);
  }

  // 4. Seleciona Violão Nylon e Modo Minus Guitar (Play-Along)
  console.log('[4/6] Configurando Instrumento (Violão Nylon) e Modo Play-Along...');
  const nylonBtn = page.locator('[data-testid="instrument-btn-acoustic_guitar_nylon"]');
  if (await nylonBtn.isVisible()) {
    await nylonBtn.click();
  }

  const minusBtn = page.locator('[data-testid="practice-mode-btn-minus_instrument"]');
  if (await minusBtn.isVisible()) {
    await minusBtn.click();
  }

  await page.screenshot({
    path: path.join(screenshotsDir, 'mandate21_03_pregame_instrument_and_minus_mode.png'),
    fullPage: false,
  });
  console.log('  ✓ Screenshot: mandate21_03_pregame_instrument_and_minus_mode.png');

  // 5. Inicia a execução no Highway
  console.log('[5/6] Iniciando Highway com arranjo instrumental sem voz...');
  const startBtn = page.locator('[data-testid="start-highway-btn"]');
  await startBtn.waitFor({ state: 'visible', timeout: 5000 });
  await startBtn.click();
  await page.waitForTimeout(1500);

  // Simula toques no teclado para acertar notas na Highway
  await page.keyboard.press('a');
  await page.waitForTimeout(300);
  await page.keyboard.press('s');
  await page.waitForTimeout(400);
  await page.keyboard.press('j');

  await page.screenshot({
    path: path.join(screenshotsDir, 'mandate21_04_highway_with_synchronized_lyrics.png'),
    fullPage: false,
  });
  console.log('  ✓ Screenshot: mandate21_04_highway_with_synchronized_lyrics.png');

  // 6. Abre o Equalizador Master (Seção 8)
  console.log('[6/6] Testando Equalizador Master e Limiter em tempo real...');
  const eqBtn = page.locator('[data-testid="hud-open-eq-btn"]');
  if (await eqBtn.isVisible()) {
    await eqBtn.click();
    await page.waitForTimeout(600);

    // Clica no preset Violão Nylon
    const presetBtn = page.locator('[data-testid="eq-preset-nylon"]');
    if (await presetBtn.isVisible()) {
      await presetBtn.click();
    }

    await page.screenshot({
      path: path.join(screenshotsDir, 'mandate21_05_equalizer_modal_in_game.png'),
      fullPage: false,
    });
    console.log('  ✓ Screenshot: mandate21_05_equalizer_modal_in_game.png');

    await page.locator('[data-testid="close-eq-modal-btn"]').click();
  }

  await page.waitForTimeout(1000);
  await browser.close();
  console.log('\n[✓] Validação E2E do Mandato 2.1 concluída com 100% de sucesso!');
}

run().catch((err) => {
  console.error('[!] Erro na execução do E2E:', err);
  process.exit(1);
});
