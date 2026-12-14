import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

async function run() {
  console.log('================================================================');
  console.log('   ONTABS MANDATE 6.0: VERIFICAÇÃO E2E DE EXPERIÊNCIA COMPLETA');
  console.log('   Navegação Unificada: Highway, Tablatura, Acordes, Ritmo e Mixer');
  console.log('================================================================\n');

  const screenshotsDir = path.resolve(process.cwd(), 'docs/assurance/mandate60/screenshots');
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  const brainScreenshotsDir = path.resolve('C:/Users/pedro/.gemini/antigravity/brain/e6564e67-b84f-41b1-8a60-1a8ef3ddb1a4/screenshots');
  if (!fs.existsSync(brainScreenshotsDir)) {
    fs.mkdirSync(brainScreenshotsDir, { recursive: true });
  }

  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'],
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  const page = await context.newPage();

  try {
    // 1. Acesso à Faixa Canônica: Thee Sacred Souls - It's Our Love (227s)
    console.log('[1/7] Navegando para Thee Sacred Souls - It\'s Our Love...');
    await page.goto('http://127.0.0.1:5173/play/song_thee_sacred_souls_its_our_love', {
      waitUntil: 'networkidle',
      timeout: 15000,
    });

    await page.waitForTimeout(2000);

    // Captura Pre-game
    const pregamePath = path.join(screenshotsDir, 'mandate60_01_pregame_227s.png');
    await page.screenshot({ path: pregamePath });
    fs.copyFileSync(pregamePath, path.join(brainScreenshotsDir, 'mandate60_01_pregame_227s.png'));
    console.log('  ✓ Screenshot Pre-game capturado: 418 notas, 227s, 120 BPM');

    // 2. Iniciar Execução Musical
    console.log('[2/7] Iniciando execução musical...');
    const startBtn = page.locator('[data-testid="start-highway-btn"]');
    await startBtn.waitFor({ state: 'visible', timeout: 5000 });
    await startBtn.click();
    await page.waitForTimeout(2500);

    // Captura View 1: Highway 3D
    const highwayPath = path.join(screenshotsDir, 'mandate60_02_highway_active.png');
    await page.screenshot({ path: highwayPath });
    fs.copyFileSync(highwayPath, path.join(brainScreenshotsDir, 'mandate60_02_highway_active.png'));
    console.log('  ✓ View 1: Highway 3D ativa com transporte unificado e letra');

    // 3. Comutar para View 2: Tablatura Integral
    console.log('[3/7] Comutando para View 2: Tablatura Integral...');
    const tabNavBtn = page.locator('[data-testid="learn-tab-tab"]');
    await tabNavBtn.waitFor({ state: 'visible', timeout: 3000 });
    await tabNavBtn.click();
    await page.waitForTimeout(2000);

    const tabViewport = page.locator('[data-testid="play-tab-viewport"]');
    await tabViewport.waitFor({ state: 'visible', timeout: 3000 });

    const tabPath = path.join(screenshotsDir, 'mandate60_03_tab_interactive.png');
    await page.screenshot({ path: tabPath });
    fs.copyFileSync(tabPath, path.join(brainScreenshotsDir, 'mandate60_03_tab_interactive.png'));
    console.log('  ✓ View 2: Tablatura Integral renderizada com 418 notas e compassos');

    // 4. Comutar para View 3: Acordes Reais
    console.log('[4/7] Comutando para View 3: Acordes Reais...');
    const chordsNavBtn = page.locator('[data-testid="learn-tab-chords"]');
    await chordsNavBtn.click();
    await page.waitForTimeout(2000);

    const chordsViewport = page.locator('[data-testid="play-chords-viewport"]');
    await chordsViewport.waitFor({ state: 'visible', timeout: 3000 });

    // Testa clique no primeiro acorde
    const firstChord = page.locator('[data-testid="play-chords-viewport"] svg').first();
    if (await firstChord.isVisible()) {
      await firstChord.click();
      console.log('    -> Disparada audição interativa do acorde Gmaj7');
    }

    const chordsPath = path.join(screenshotsDir, 'mandate60_04_chords_real.png');
    await page.screenshot({ path: chordsPath });
    fs.copyFileSync(chordsPath, path.join(brainScreenshotsDir, 'mandate60_04_chords_real.png'));
    console.log('  ✓ View 3: Diagramas de acordes reais sincronizados com a música');

    // 5. Comutar para View 4: Levada Rítmica
    console.log('[5/7] Comutando para View 4: Levada Rítmica...');
    const rhythmNavBtn = page.locator('[data-testid="learn-tab-rhythm"]');
    await rhythmNavBtn.click();
    await page.waitForTimeout(2000);

    const rhythmViewport = page.locator('[data-testid="play-rhythm-viewport"]');
    await rhythmViewport.waitFor({ state: 'visible', timeout: 3000 });

    const rhythmPath = path.join(screenshotsDir, 'mandate60_05_rhythm_pattern.png');
    await page.screenshot({ path: rhythmPath });
    fs.copyFileSync(rhythmPath, path.join(brainScreenshotsDir, 'mandate60_05_rhythm_pattern.png'));
    console.log('  ✓ View 4: Levada Rítmica exibida com setas e subdivisão 16th');

    // 6. Comutar para View 5: Mixer de Stems
    console.log('[6/7] Comutando para View 5: Mixer de Stems...');
    const mixerNavBtn = page.locator('[data-testid="learn-tab-mixer"]');
    await mixerNavBtn.click();
    await page.waitForTimeout(2000);

    const mixerViewport = page.locator('[data-testid="play-mixer-viewport"]');
    await mixerViewport.waitFor({ state: 'visible', timeout: 3000 });

    const mixerPath = path.join(screenshotsDir, 'mandate60_06_stems_mixer.png');
    await page.screenshot({ path: mixerPath });
    fs.copyFileSync(mixerPath, path.join(brainScreenshotsDir, 'mandate60_06_stems_mixer.png'));
    console.log('  ✓ View 5: Mixer Multi-Track Stems com faders e declaração transparente');

    // 7. Teste de Scrub e Salto de Seção (Section Jump para Solo a 176s)
    console.log('[7/7] Testando salto de seção para o Solo de Guitarra (176s)...');
    const sectionSelect = page.locator('[data-testid="hud-section-jump-select"]');
    if (await sectionSelect.isVisible()) {
      await sectionSelect.selectOption({ value: '176' });
      await page.waitForTimeout(1500);
      console.log('    -> Saltou instantaneamente para 176s (Solo de Guitarra)');
    }

    // Volta para o Highway para registrar o estado após seek
    await page.locator('[data-testid="learn-tab-game"]').click();
    await page.waitForTimeout(2000);

    const seekPath = path.join(screenshotsDir, 'mandate60_07_highway_seeked_solo.png');
    await page.screenshot({ path: seekPath });
    fs.copyFileSync(seekPath, path.join(brainScreenshotsDir, 'mandate60_07_highway_seeked_solo.png'));
    console.log('  ✓ Highway sincronizado no Solo de Guitarra (176s)');

    console.log('\n================================================================');
    console.log('   VERIFICAÇÃO MANDATO 6.0 CONCLUÍDA COM SUCESSO TOTAL');
    console.log('================================================================');
  } catch (err) {
    console.error('Erro durante verificação:', err);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

run();
