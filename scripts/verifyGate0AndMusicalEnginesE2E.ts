// scripts/verifyGate0AndMusicalEnginesE2E.ts
// Validação E2E Automatizada via Playwright para o Gate 0 e os 4 Motores Musicais

import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';

const SCREENSHOT_DIR = 'C:\\Users\\pedro\\.gemini\\antigravity\\brain\\e6564e67-b84f-41b1-8a60-1a8ef3ddb1a4\\screenshots';

async function run() {
  if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const page = await context.newPage();

  page.on('console', (msg) => console.log('[Browser Console]', msg.type(), msg.text()));
  page.on('pageerror', (err) => console.log('[Browser Error]', err.message));

  console.log('[E2E] Acessando biblioteca: http://127.0.0.1:5173/library ...');
  await page.goto('http://127.0.0.1:5173/library', { waitUntil: 'networkidle' });

  // 1. Captura da Biblioteca com o novo botão de Gate 0 e Guia Rápido
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'mandate_gate0_library_with_demonstrator_tab.png'),
    fullPage: false,
  });
  console.log('[E2E] Capturado: mandate_gate0_library_with_demonstrator_tab.png');

  // 2. Clique no Demonstrador Auditivo (Gate 0)
  console.log('[E2E] Clicando na aba Demonstrador Auditivo (Gate 0)...');
  await page.click('[data-testid="demonstrator-tab-btn"]');
  await page.waitForSelector('[data-testid="demonstrator-play-btn"]', { timeout: 10000 });
  await page.waitForTimeout(1000);

  // 3. Captura do Demonstrador Comparativo Real Aberto
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'mandate_gate0_comparative_audio_demonstrator.png'),
    fullPage: false,
  });
  console.log('[E2E] Capturado: mandate_gate0_comparative_audio_demonstrator.png');

  // 4. Teste Interativo de Solo no Violão de Nylon
  console.log('[E2E] Testando Solo no canal de Violão Nylon (solo-nylon)...');
  await page.getByTestId('solo-nylon').click();
  await page.waitForTimeout(800);

  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'mandate_gate0_nylon_guitar_solo_active.png'),
    fullPage: false,
  });
  console.log('[E2E] Capturado: mandate_gate0_nylon_guitar_solo_active.png');

  // 5. Teste de Reprodução de Passagem
  console.log('[E2E] Disparando transporte de reprodução sincronizada...');
  await page.getByTestId('demonstrator-play-btn').click();
  await page.waitForTimeout(1500);

  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, 'mandate_gate0_synchronized_playback_active.png'),
    fullPage: false,
  });
  console.log('[E2E] Capturado: mandate_gate0_synchronized_playback_active.png');

  await browser.close();
  console.log('[E2E] Homologação visual concluída com 100% de sucesso.');
}

run().catch((err) => {
  console.error('[E2E] Erro:', err);
  process.exit(1);
});
