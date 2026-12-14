// scripts/verifyDirective007ClosureE2E.ts — Diretiva 007 (fechamento) em navegador real (Chrome/Playwright).
// 1) Play toca o ÁUDIO ENVIADO pelo usuário (antes: tratado como sintético) e diz a origem do som;
// 2) Tela da tab: sem painel/mapa que não funcionavam, afinação real no rodapé, verificação honesta;
// 3) Ouvinte Ativo: falha de microfone vira mensagem em português acionável (antes: texto cru do navegador);
// 4) Página inicial e biblioteca não anunciam bateria/sax inexistentes.
// Requer o backend (3001) servindo o build, ou `npx vite` (5173): defina ONTABS_URL. Argumentos: <pasta de saída> [áudio].
// Sem áudio informado, gera um WAV estéreo de ~9,5 MB: o corpo em base64 (~12,7 MB) passa do antigo teto de 10 MB
// (Diretiva Mestre: antes, áudio acima de ~7,4 MB recebia 413 apesar do limite anunciado de 30 MB).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const BASE = process.env.ONTABS_URL ?? 'http://127.0.0.1:5173';
const OUT = path.resolve(process.argv[2] ?? process.env.ONTABS_E2E_EVIDENCE_DIR ?? 'docs/engineering/evidence/directive007-closure-e2e');
fs.mkdirSync(OUT, { recursive: true });
const MP3 = process.argv[3] ?? writeSyntheticWav(path.join(os.tmpdir(), 'ontabs_e2e_upload_stereo_9mb.wav'), 54);

/** WAV estéreo 16 bits 44,1 kHz com uma progressão C–G–Am–F (sinal sintético, não é gravação). */
function writeSyntheticWav(file: string, seconds: number): string {
  const sr = 44100, n = sr * seconds, data = Buffer.alloc(n * 4);
  const chords = [[261.63, 329.63, 392.0], [196.0, 246.94, 293.66], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63]];
  for (let i = 0; i < n; i++) {
    const t = i / sr, ch = chords[Math.floor(t / 2) % 4], env = Math.exp(-3 * (t % 2));
    let v = 0;
    for (const f of ch) v += Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t);
    const s16 = Math.max(-32767, Math.min(32767, Math.round(v * env * 5000)));
    data.writeInt16LE(s16, i * 4); data.writeInt16LE(s16, i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
  return file;
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }); // sem permissão de microfone
  // Coletor de violações de CSP no próprio navegador (Diretiva Mestre: CSP sem 'unsafe-inline' em script-src)
  await context.addInitScript(() => {
    (window as any).__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e: any) => (window as any).__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const page = await context.newPage();
  const cspViolations: string[] = [];
  const collectCsp = async () => { try { cspViolations.push(...(await page.evaluate(() => (window as any).__cspViolations ?? []))); } catch { /* navegação */ } };
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const r: Record<string, unknown> = {};
  // Inspeção de console e de rede (Diretiva Mestre §8)
  const consoleErrors: string[] = [];
  const httpFailures: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
  page.on('response', (res) => { if (res.status() >= 400) httpFailures.push(`${res.status()} ${res.request().method()} ${new URL(res.url()).pathname}`); });
  page.on('requestfailed', (q) => httpFailures.push(`FAILED ${q.method()} ${new URL(q.url()).pathname} ${q.failure()?.errorText ?? ''}`));
  r.uploadFile = path.basename(MP3);
  r.uploadBytes = fs.statSync(MP3).size;

  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  const home = await page.evaluate(() => document.body.innerText);
  r.homeMentionsDrums = /Bateria|Groove Grid/.test(home);
  r.homeMentionsSax = /Saxofone/.test(home);
  r.homeClaimsIndependentOracles = /oráculos independentes/.test(home);

  const reg = await page.evaluate(async () => (await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `e2e007c.${Date.now()}@example.com`, password: 'Senha-forte-123' }) })).json());
  // RT-06: a sessão já está no cookie HttpOnly do navegador (cadastro feito dentro da página)

  await page.goto(`${BASE}/library`, { waitUntil: 'networkidle' });
  const lib = await page.evaluate(() => document.body.innerText);
  r.libraryOffersDrumsOrSax = /\bBateria\b|\bSaxofone\b/.test(lib);

  // 1) upload de MP3 real → tab → Play
  await page.goto(`${BASE}/converter`, { waitUntil: 'networkidle' });
  const convertResp = page.waitForResponse((res) => res.url().includes('/api/music/convert'), { timeout: 120000 }).catch(() => null);
  await page.setInputFiles('input[type=file]', MP3);
  r.convertStatus = (await convertResp)?.status() ?? null;
  await page.waitForURL(/\/tab\//, { timeout: 120000 });
  await page.waitForTimeout(1200);
  const tabId = page.url().split('/').pop()!;
  const tab = await page.evaluate(async (id) => (await fetch(`/api/tabs/${id}`, {})).json(), tabId);
  r.uploadedTabNotes = tab.notes?.length ?? 0;
  r.songId = tab.songId;

  // 2) tela da tab — a partitura (alphaTab) precisa ser desenhada sob a CSP
  await page.locator('.alpha-tab-viewer-container svg, .alpha-tab-viewer-container canvas').first().waitFor({ timeout: 30000 }).catch(() => null);
  r.alphaTabGlyphs = await page.locator('.alpha-tab-viewer-container svg *, .alpha-tab-viewer-container canvas').count();
  await collectCsp();
  // 2) tela da tab
  const tabText = await page.evaluate(() => document.body.innerText);
  r.tabHasFakeAdapter = /Toque do Seu Jeito/.test(tabText);
  r.tabHasFakeArrangementMap = /Mapa de Duas Guitarras/.test(tabText);
  r.tabFooterTuning = tabText.match(/Afinação \(grave → aguda\):\s*([^\n]+)/)?.[1] ?? null;
  r.tabVerificationLabel = tabText.match(/Verificação automática da tablatura:[^\n]*/)?.[0] ?? null;
  r.tabClaimsPhysicalValidation = /Validação Física/.test(tabText);
  await page.screenshot({ path: path.join(OUT, '01_tab_apos_fechamento.png'), fullPage: true });

  // 3) Ouvinte Ativo sem permissão de microfone
  await page.getByText('Ouvinte Ativo & Afinador').first().click();
  await page.getByText('Ativar Microfone').first().click();
  await page.waitForTimeout(1500);
  r.micErrorMessage = await page.locator('[data-testid=mic-error]').textContent().catch(() => null);
  r.listenerLimitsShown = (await page.locator('[data-testid=listener-limits]').count()) > 0;
  await page.screenshot({ path: path.join(OUT, '02_ouvinte_sem_microfone.png'), fullPage: true });

  await collectCsp();
  // 1b) Play com o áudio enviado
  await page.goto(`${BASE}/play/${tab.songId}`, { waitUntil: 'networkidle' });
  await page.locator('[data-testid=audio-source-label]').first().waitFor({ timeout: 30000 }).catch(() => null);
  r.playAudioSourceLabel = await page.locator('[data-testid=audio-source-label]').first().textContent().catch(() => null);
  r.playAudioSourcePill = await page.locator('[data-testid=audio-source-pill]').first().textContent().catch(() => null);
  const playText = await page.evaluate(() => document.body.innerText);
  r.playPageExcerpt = playText.slice(0, 300);
  r.playClaimsStudioMultitrack = /MULTI-TRACK ESTÚDIO|Faixas master isoladas/.test(playText);
  await page.screenshot({ path: path.join(OUT, '03_play_com_audio_enviado.png'), fullPage: true });

  await collectCsp();
  r.cspViolations = cspViolations;
  r.pageErrors = errors;
  r.consoleErrors = consoleErrors;
  // 403/404 esperados: nenhum. O microfone negado não gera requisição HTTP.
  r.httpFailures = httpFailures;
  fs.writeFileSync(path.join(OUT, 'directive007_closure_e2e_report.json'), JSON.stringify(r, null, 2));
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
  const ok = !r.homeMentionsDrums && !r.homeMentionsSax && !r.homeClaimsIndependentOracles && !r.libraryOffersDrumsOrSax
    && !r.tabHasFakeAdapter && !r.tabHasFakeArrangementMap && !r.tabClaimsPhysicalValidation
    && String(r.tabFooterTuning).includes('E2 A2 D3 G3 B3 E4') && r.tabVerificationLabel
    && /microfone/i.test(String(r.micErrorMessage)) && !/Permission|denied/i.test(String(r.micErrorMessage)) && r.listenerLimitsShown
    && /arquivo de áudio carregado/.test(String(r.playAudioSourceLabel)) && /Gravação enviada/.test(String(r.playAudioSourcePill)) && !r.playClaimsStudioMultitrack && errors.length === 0
    && r.convertStatus === 200 && httpFailures.length === 0
    && cspViolations.length === 0 && Number(r.alphaTabGlyphs) > 20;
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
