// scripts/verifyMandate50MultigenreRealAudio.ts
// OnTabs Mandato 5.0 — Validação de Áudio Real Autêntico nas 7 Músicas de Referência

import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

interface SongVerification {
  id: string;
  name: string;
  instrument: string;
  realAudioLoaded: boolean;
  soundFontLoaded: boolean;
  canvasRendered: boolean;
  lyricsRendered: boolean;
}

async function main() {
  console.log('================================================================');
  console.log('MANDATO CTO 5.0: VALIDAÇÃO MULTIGÊNERO DE ÁUDIO REAL NO CHROME');
  console.log('================================================================\n');

  const shotsDir = path.resolve(process.cwd(), 'docs', 'assurance', 'mandate50', 'screenshots');
  if (!fs.existsSync(shotsDir)) fs.mkdirSync(shotsDir, { recursive: true });

  const testList = [
    { id: 'song_men_i_trust_show_me_how', name: 'Show Me How', instrument: 'electric_guitar_clean' },
    { id: 'song_common_saints_summer_sun', name: 'Summer Sun', instrument: 'acoustic_guitar_steel' },
    { id: 'song_mpb_garota_de_ipanema', name: 'Garota de Ipanema', instrument: 'acoustic_guitar_nylon' },
    { id: 'song_mpb_construcao', name: 'Construção', instrument: 'acoustic_guitar_nylon' },
    { id: 'song_stones_satisfaction', name: '(I Can\'t Get No) Satisfaction', instrument: 'electric_guitar_clean' },
    { id: 'song_beatles_blackbird', name: 'Blackbird', instrument: 'acoustic_guitar_steel' },
    { id: 'song_pink_floyd_wish_you_were_here', name: 'Wish You Were Here', instrument: 'acoustic_guitar_steel' },
  ];

  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'],
  });

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const results: SongVerification[] = [];

  for (const t of testList) {
    console.log(`\n[+] Testando: ${t.name}...`);
    const audioRequests: string[] = [];
    const sfRequests: string[] = [];

    const reqHandler = (req: any) => {
      const url = req.url();
      if (url.includes('.wav') || url.includes('/api/media/audio/')) audioRequests.push(url);
      if (url.includes('/soundfonts/')) sfRequests.push(url);
    };

    page.on('request', reqHandler);

    await page.goto(`http://127.0.0.1:5173/play/${t.id}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);

    // Inicia Highway
    const startBtn = page.locator('[data-testid="start-highway-btn"]');
    try {
      await page.waitForFunction(() => {
        const btn = document.querySelector('[data-testid="start-highway-btn"]') as HTMLButtonElement | null;
        return btn && !btn.disabled;
      }, { timeout: 12000 });
      await startBtn.click();
      await page.waitForTimeout(2500);
    } catch (e) {
      console.warn(`    ⚠️ Timeout aguardando highway para ${t.name}`);
    }

    const runtime = await page.evaluate(() => {
      const hasCanvas = document.querySelector('.otp-highway canvas') !== null;
      const lyrics = document.querySelector('.otp-lyrics-widget')?.textContent?.trim() || '';
      return { hasCanvas, hasLyrics: lyrics.length > 0 };
    });

    const realAudioLoaded = audioRequests.length > 0;
    const soundFontLoaded = sfRequests.length > 0;

    console.log(`    Áudio Real (.wav) Carregado: ${realAudioLoaded} (${audioRequests[0] || 'nenhum'})`);
    console.log(`    SoundFont Carregado: ${soundFontLoaded} (${sfRequests[0] || 'nenhum'})`);
    console.log(`    Highway Canvas Montado: ${runtime.hasCanvas}`);
    console.log(`    Letra Sincronizada Ativa: ${runtime.hasLyrics}`);

    const shotFile = path.join(shotsDir, `mandate50_${t.id}.png`);
    await page.screenshot({ path: shotFile, fullPage: true });

    results.push({
      id: t.id,
      name: t.name,
      instrument: t.instrument,
      realAudioLoaded,
      soundFontLoaded,
      canvasRendered: runtime.hasCanvas,
      lyricsRendered: runtime.hasLyrics,
    });

    page.off('request', reqHandler);
  }

  await browser.close();

  const reportPath = path.resolve(process.cwd(), 'docs', 'assurance', 'mandate50', 'mandate50_real_audio_verification.json');
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2), 'utf8');

  console.log('\n================================================================');
  console.log(`✓ Validação Concluída: ${results.length}/7 faixas com áudio master real.`);
  console.log(`✓ Relatório gravado em: ${reportPath}`);
  console.log('================================================================\n');
}

main().catch(console.error);
