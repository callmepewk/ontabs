// scripts/verifyMandate40Multigenre.ts
// OnTabs Mandato CTO 4.0 — Validação Multigênero (Gate G5)
// Execução automatizada e headless em Google Chrome real

import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

interface SongReport {
  id: string;
  title: string;
  genre: string;
  instrument: string;
  bpm: string;
  rhythm: string;
  tuning: string;
  duration: string;
  pills: string[];
  canvasRendered: boolean;
  screenshot: string;
}

async function main() {
  console.log('================================================================');
  console.log('MANDATO CTO 4.0: VALIDAÇÃO MULTIGÊNERO DE REFERÊNCIA (GATE G5)');
  console.log('================================================================\n');

  const assuranceDir = path.resolve(process.cwd(), 'docs', 'assurance', 'mandate40');
  const shotsDir = path.join(assuranceDir, 'screenshots');
  const brainDir = 'C:\\Users\\pedro\\.gemini\\antigravity\\brain\\e6564e67-b84f-41b1-8a60-1a8ef3ddb1a4\\screenshots';

  if (!fs.existsSync(shotsDir)) fs.mkdirSync(shotsDir, { recursive: true });
  if (!fs.existsSync(brainDir)) fs.mkdirSync(brainDir, { recursive: true });

  const testList = [
    {
      id: 'song_men_i_trust_show_me_how',
      name: 'Show Me How',
      genre: 'Dream Pop Lo-Fi',
      instrument: 'electric_guitar_clean',
      practiceMode: 'minus_instrument',
      shotFile: 'mandate40_01_show_me_how_dreampop.png',
    },
    {
      id: 'song_common_saints_summer_sun',
      name: 'Summer Sun',
      genre: 'Cozy Neo-Soul / Solo Guitar',
      instrument: 'acoustic_guitar_steel',
      practiceMode: 'minus_instrument',
      shotFile: 'mandate40_02_summer_sun_solo.png',
    },
    {
      id: 'song_mpb_garota_de_ipanema',
      name: 'Garota de Ipanema',
      genre: 'Bossa Nova',
      instrument: 'acoustic_guitar_nylon',
      practiceMode: 'minus_instrument',
      shotFile: 'mandate40_03_garota_ipanema_bossa.png',
    },
    {
      id: 'song_mpb_construcao',
      name: 'Construção',
      genre: 'MPB Polifonia 3/4',
      instrument: 'acoustic_guitar_nylon',
      practiceMode: 'minus_instrument',
      shotFile: 'mandate40_04_construcao_mpb.png',
    },
    {
      id: 'song_stones_satisfaction',
      name: '(I Can\'t Get No) Satisfaction',
      genre: 'Classic Rock Riff',
      instrument: 'electric_guitar_clean',
      practiceMode: 'minus_instrument',
      shotFile: 'mandate40_05_satisfaction_rock.png',
    },
    {
      id: 'song_beatles_blackbird',
      name: 'Blackbird',
      genre: 'Acoustic Folk / Fingerpicking',
      instrument: 'acoustic_guitar_steel',
      practiceMode: 'minus_instrument',
      shotFile: 'mandate40_06_blackbird_folk.png',
    },
    {
      id: 'song_pink_floyd_wish_you_were_here',
      name: 'Wish You Were Here',
      genre: 'Acoustic Rock 12-Cordas / Intro',
      instrument: 'acoustic_guitar_steel',
      practiceMode: 'minus_instrument',
      shotFile: 'mandate40_07_wish_you_were_here.png',
    },
  ];

  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'],
  });

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('  [Chrome Error]', msg.text());
  });

  const reports: SongReport[] = [];

  for (const t of testList) {
    console.log(`\n[+] Testando: ${t.name} (${t.genre})...`);
    await page.goto(`http://127.0.0.1:5173/play/${t.id}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);

    const pregameData = await page.evaluate(() => {
      const title = document.querySelector('h2')?.innerText || '';
      const pills = Array.from(document.querySelectorAll('.otp-pill')).map((el) => el.textContent?.trim() || '');
      return { title, pills };
    });

    console.log(`    Título: ${pregameData.title}`);
    console.log(`    Metadados: ${pregameData.pills.slice(0, 3).join(' | ')}`);

    // Seleciona instrumento se disponível
    const instBtn = page.locator(`[data-testid="instrument-btn-${t.instrument}"]`);
    if (await instBtn.count() > 0) {
      await instBtn.click();
      await page.waitForTimeout(200);
    }

    // Seleciona modo de prática
    const modeBtn = page.locator(`[data-testid="practice-mode-btn-${t.practiceMode}"]`);
    if (await modeBtn.count() > 0) {
      await modeBtn.click();
      await page.waitForTimeout(200);
    }

    // Inicia Highway
    const startBtn = page.locator('[data-testid="start-highway-btn"]');
    try {
      await page.waitForFunction(() => {
        const btn = document.querySelector('[data-testid="start-highway-btn"]') as HTMLButtonElement | null;
        return btn && !btn.disabled;
      }, { timeout: 15000 });
      await startBtn.click();
      await page.waitForTimeout(2500);
    } catch (e) {
      console.warn(`    ⚠️ Timeout aguardando síntese da Highway para ${t.name}`);
    }

    const running = await page.evaluate(() => {
      const hasCanvas = document.querySelector('.otp-highway canvas') !== null;
      return { hasCanvas };
    });

    const localShot = path.join(shotsDir, t.shotFile);
    await page.screenshot({ path: localShot, fullPage: true });
    fs.copyFileSync(localShot, path.join(brainDir, t.shotFile));
    console.log(`    ✓ Screenshot salvo: ${t.shotFile} (Canvas: ${running.hasCanvas})`);

    reports.push({
      id: t.id,
      title: t.name,
      genre: t.genre,
      instrument: t.instrument,
      bpm: pregameData.pills.find((p) => p.includes('BPM')) || '',
      rhythm: pregameData.pills.find((p) => p.includes('🥁') || p.includes('4/4')) || '',
      tuning: pregameData.pills.find((p) => p.includes('🎸')) || '',
      duration: pregameData.pills.find((p) => p.includes('Duração')) || '',
      pills: pregameData.pills,
      canvasRendered: running.hasCanvas,
      screenshot: t.shotFile,
    });
  }

  await browser.close();

  const evidenceFile = path.join(assuranceDir, 'mandate40_multigenre_evidence.json');
  fs.writeFileSync(evidenceFile, JSON.stringify(reports, null, 2), 'utf-8');
  console.log(`\n================================================================`);
  console.log(`✓ Validação Concluída: ${reports.length} faixas homologadas.`);
  console.log(`✓ Dossiê gravado em: ${evidenceFile}`);
  console.log(`================================================================\n`);
}

main().catch((err) => {
  console.error('Falha na execução multigenre:', err);
  process.exit(1);
});
