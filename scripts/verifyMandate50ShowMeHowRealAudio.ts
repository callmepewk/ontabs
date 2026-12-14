// scripts/verifyMandate50ShowMeHowRealAudio.ts
// OnTabs Mandato 5.0 — Validação do Áudio Real Autêntico no Show Me How

import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

async function main() {
  console.log('================================================================');
  console.log('MANDATO CTO 5.0: TESTE DE ÁUDIO REAL DE SHOW ME HOW NO NAVEGADOR');
  console.log('================================================================\n');

  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'],
  });

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const networkRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('audio') || req.url().includes('wav') || req.url().includes('soundfonts')) {
      networkRequests.push(`${req.method()} ${req.url()}`);
    }
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.text().includes('AudioEngine') || msg.text().includes('audio')) {
      console.log('  [Chrome Console]', msg.type(), msg.text());
    }
  });

  console.log('[1/3] Acessando /play/song_men_i_trust_show_me_how...');
  await page.goto('http://127.0.0.1:5173/play/song_men_i_trust_show_me_how', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  // Inicia Highway
  console.log('[2/3] Aguardando botão de início...');
  const startBtn = page.locator('[data-testid="start-highway-btn"]');
  await page.waitForFunction(() => {
    const btn = document.querySelector('[data-testid="start-highway-btn"]') as HTMLButtonElement | null;
    return btn && !btn.disabled;
  }, { timeout: 15000 });

  await startBtn.click();
  await page.waitForTimeout(3000);

  // Extrai evidências de runtime do navegador
  const runtimeData = await page.evaluate(() => {
    const hasCanvas = document.querySelector('.otp-highway canvas') !== null;
    const lyricsText = document.querySelector('.otp-lyrics-widget')?.textContent?.trim() || '';
    const hudTitle = document.querySelector('.otp-hud h3')?.textContent || '';
    return { hasCanvas, lyricsText, hudTitle };
  });

  console.log('[3/3] Dados de execução:');
  console.log('  Highway Canvas montado:', runtimeData.hasCanvas);
  console.log('  HUD Título:', runtimeData.hudTitle);
  console.log('  Letra Sincronizada:', runtimeData.lyricsText);
  console.log('  Requisições de Áudio / SoundFonts capturadas:');
  networkRequests.forEach(r => console.log('    ->', r));

  const screenshotPath = path.resolve(process.cwd(), 'docs', 'assurance', 'mandate50', 'mandate50_show_me_how_real_audio.png');
  await page.screenshot({ path: screenshotPath, fullPage: true });
  console.log(`\n✓ Screenshot de alta fidelidade salvo em: ${screenshotPath}`);

  await browser.close();
}

main().catch(console.error);
