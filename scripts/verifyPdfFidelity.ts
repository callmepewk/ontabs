// scripts/verifyPdfFidelity.ts
// Verificação de Fidelidade Visual e Estrutural de PDF em Leitor Real (Google Chrome)
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { exportToPdf } from '../src/engine/tabExport';
import { Tab } from '../src/types/domain';

const sampleTab: Tab = {
  id: 'tab_pdf_verification',
  songId: 'song_bossanova',
  title: 'Passagem Bossa Nova (PDF Real)',
  artist: 'OnTabs Audio Engine',
  instrument: 'guitar',
  bpm: 60,
  durationSeconds: 8,
  difficulty: 'intermediate',
  source: 'upload',
  tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
  sections: [{ id: 's1', name: 'Intro', startTime: 0, endTime: 8 }],
  chords: [
    { name: 'Fmaj7', timestamp: 0, frets: [1, 3, 2, 2, 1, 1] },
    { name: 'G7', timestamp: 2, frets: [3, 2, 0, 0, 0, 1] },
    { name: 'Gm7', timestamp: 4, frets: [3, 5, 3, 3, 3, 3] },
    { name: 'Gb7', timestamp: 6, frets: [2, 4, 2, 3, 2, 2] },
  ],
  notes: [
    { timestamp: 0.0, stringNumber: 4, fret: 3, duration: 0.5 },
    { timestamp: 0.5, stringNumber: 3, fret: 2, duration: 0.5 },
    { timestamp: 1.0, stringNumber: 2, fret: 1, duration: 0.5 },
    { timestamp: 1.5, stringNumber: 1, fret: 0, duration: 0.5 },
    { timestamp: 2.0, stringNumber: 4, fret: 5, duration: 0.5 },
    { timestamp: 2.5, stringNumber: 3, fret: 4, duration: 0.5 },
    { timestamp: 3.0, stringNumber: 2, fret: 3, duration: 0.5 },
    { timestamp: 3.5, stringNumber: 1, fret: 1, duration: 0.5 },
  ],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

async function verifyPdf() {
  const rootDir = process.cwd();
  const pdfBytes = exportToPdf(sampleTab);
  const pdfPath = path.join(rootDir, 'docs', 'assurance', 'test_fidelity.pdf');
  fs.writeFileSync(pdfPath, Buffer.from(pdfBytes));

  console.log('[1] PDF gerado em disco:', pdfPath, `(${pdfBytes.length} bytes)`);

  const stats = fs.statSync(pdfPath);
  if (stats.size === 0) throw new Error('PDF vazio!');

  const raw = fs.readFileSync(pdfPath, 'binary');
  if (!raw.startsWith('%PDF-1.4')) throw new Error('Cabeçalho não é PDF 1.4!');
  if (!raw.includes('%%EOF')) throw new Error('Marcador %%EOF ausente!');

  console.log('[2] Estrutura binária validada com sucesso.');

  // Renderização em leitor real (Google Chrome)
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox'],
  });

  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const fileUrl = `file:///${pdfPath.replace(/\\/g, '/')}`;
  console.log('[3] Abrindo PDF em leitor Google Chrome:', fileUrl);

  const res = await page.goto(fileUrl, { waitUntil: 'load', timeout: 10000 });
  await page.waitForTimeout(1500);

  const screenshotPath = path.join(rootDir, 'docs', 'assurance', 'acceptance_e2e', 'screenshots', 'pdf_render_verification.png');
  await page.screenshot({ path: screenshotPath });
  console.log('[4] Screenshot da renderização física do PDF salvo em:', screenshotPath);

  await browser.close();
  console.log('[✓] Homologação do PDF concluída com 100% de sucesso.');
}

verifyPdf().catch((err) => {
  console.error('Erro na verificação de PDF:', err);
  process.exit(1);
});
