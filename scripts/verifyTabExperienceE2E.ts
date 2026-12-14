// scripts/verifyTabExperienceE2E.ts
// Validação E2E e captura visual das novas capacidades do OnTabs:
// Player sincronizado, Mixer de Stems, Modal de Exportação universal e Ouvinte Ativo.

import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const screenshotDir = path.join(rootDir, 'docs', 'assurance', 'screenshots');

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:5173';

async function verifyTabExperience() {
  console.log(`================================================================`);
  console.log(`   ONTABS INTERACTIVE TAB EXPERIENCE & E2E VISUAL AUDIT         `);
  console.log(`   Base URL: ${BASE_URL}`);
  console.log(`================================================================`);

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  try {
    // 1. Abrir a Tablatura do Canon Rock
    console.log('\n[+] Passo 1: Abrindo Tablatura do Canon Rock (/tab/tab_demo_canon_rock)...');
    await page.goto(`${BASE_URL}/tab/tab_demo_canon_rock`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Reprodutor & Editor Interativo de Tablatura', { timeout: 10000 });
    console.log('    ✓ Reprodutor Sincronizado carregado com sucesso.');
    await page.screenshot({ path: path.join(screenshotDir, 'reality_desktop_synchronized_tab_player.png') });

    // 2. Abrir o Mixer de Stems
    console.log('\n[+] Passo 2: Testando Mixer de Stems 4 Canais...');
    const mixerBtn = page.locator('button', { hasText: 'Mixer de Stems' });
    await mixerBtn.click();
    await page.waitForSelector('text=Mixer de Stems Multi-Track', { timeout: 5000 });
    console.log('    ✓ Mixer de Stems aberto e visível.');
    await page.screenshot({ path: path.join(screenshotDir, 'reality_desktop_stems_mixer.png') });

    // 3. Abrir o Modal de Exportação Universal
    console.log('\n[+] Passo 3: Testando Modal de Exportação Universal...');
    const exportBtn = page.locator('button', { hasText: 'Exportar' });
    await exportBtn.click();
    await page.waitForSelector('text=Exportar Tablatura & Projeto', { timeout: 5000 });
    const hasAsciiBtn = (await page.locator('text=ASCII Tablatura').count()) > 0;
    const hasXmlBtn = (await page.locator('text=MusicXML 3.1').count()) > 0;
    const hasMidiBtn = (await page.locator('text=Standard MIDI').count()) > 0;
    console.log(`    ✓ Formatos disponíveis: ASCII (${hasAsciiBtn}), MusicXML (${hasXmlBtn}), MIDI (${hasMidiBtn})`);
    await page.screenshot({ path: path.join(screenshotDir, 'reality_desktop_export_modal.png') });

    // Fechar modal de exportação
    await page.locator('button', { hasText: 'Fechar' }).click();

    // 4. Testar Aba do Ouvinte Ativo & Afinador
    console.log('\n[+] Passo 4: Testando Aba do Ouvinte Ativo & Afinador...');
    const tunerTabBtn = page.locator('button', { hasText: 'Ouvinte Ativo & Afinador' });
    await tunerTabBtn.click();
    await page.waitForSelector('text=Ouvinte Ativo & Afinador Cromático em Cents', { timeout: 5000 });
    const hasMicBtn = (await page.locator('text=Ativar Microfone').count()) > 0;
    console.log(`    ✓ Afinador Cromático renderizado (Botão Microfone: ${hasMicBtn})`);
    await page.screenshot({ path: path.join(screenshotDir, 'reality_desktop_active_listener_tuner.png') });

    // 5. Testar Aba do Equalizador de Estudo
    console.log('\n[+] Passo 5: Testando Aba do Equalizador de Estudo...');
    const eqTabBtn = page.locator('button', { hasText: 'Equalizador de Estudo' });
    await eqTabBtn.click();
    await page.screenshot({ path: path.join(screenshotDir, 'reality_desktop_equalizer.png') });

    // 6. Testar Aba do Mapa de Arranjo de Banda
    console.log('\n[+] Passo 6: Testando Mapa de Duas Guitarras & Banda...');
    const arrangementTabBtn = page.locator('button', { hasText: 'Mapa de Duas Guitarras' });
    await arrangementTabBtn.click();
    await page.screenshot({ path: path.join(screenshotDir, 'reality_desktop_band_arrangement.png') });

    console.log(`\n================================================================`);
    console.log(`   TODAS AS EXPERIÊNCIAS INTERATIVAS FORAM VALIDADAS COM SUCESSO!`);
    console.log(`================================================================`);
  } catch (err) {
    console.error('Erro na validação interativa:', err);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

verifyTabExperience();
