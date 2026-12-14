// scripts/audit/uploadLimitsE2E.ts — camadas 03/04/05/06/09: limite de upload de áudio ponta a ponta, em Chrome real.
// 1) WAV de ~29,8 MB: aceito (convert 200), gravado com o mesmo tamanho, tocado no Play.
// 2) WAV de ~30,3 MB: recusado no navegador com mensagem clara, SEM requisição ao servidor.
// 3) Mesmo arquivo de 30,3 MB enviado direto à API (contornando o navegador): o servidor recusa (validador), sem 413/RST.
// Mede o pico de memória (RSS) do backend durante o upload grande, se ONTABS_BACKEND_PID for informado.
// Uso: ONTABS_URL=http://127.0.0.1:3001 [ONTABS_BACKEND_PID=…] npx tsx scripts/audit/uploadLimitsE2E.ts <pasta de saída>
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.ONTABS_URL ?? 'http://127.0.0.1:3001';
const OUT = path.resolve(process.argv[2] ?? 'docs/engineering/evidence/upload-limits');
fs.mkdirSync(OUT, { recursive: true });
const MB = 1024 * 1024;

function wav(file: string, targetBytes: number): string {
  const sr = 44100, frames = Math.floor((targetBytes - 44) / 4), data = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i++) {
    const t = i / sr, f = [196, 246.94, 293.66, 392][Math.floor(t / 2) % 4];
    const v = Math.round(Math.sin(2 * Math.PI * f * t) * Math.exp(-2 * (t % 2)) * 9000);
    data.writeInt16LE(v, i * 4); data.writeInt16LE(v, i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
  return file;
}
function rssKb(pid: string): number {
  try { return Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1] ?? 0); } catch { return 0; }
}

async function main() {
  const r: Record<string, unknown> = {};
  const ok29 = wav(path.join(os.tmpdir(), 'ontabs_upload_29_8mb.wav'), Math.floor(29.8 * MB));
  const big = wav(path.join(os.tmpdir(), 'ontabs_upload_30_3mb.wav'), Math.floor(30.3 * MB));
  r.files = { accepted: fs.statSync(ok29).size, rejected: fs.statSync(big).size, limit: 30 * MB };
  const pid = process.env.ONTABS_BACKEND_PID;
  let peak = 0; const base = pid ? rssKb(pid) : 0;
  const timer = pid ? setInterval(() => { peak = Math.max(peak, rssKb(pid)); }, 100) : null;

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(`${BASE}/`);
  const reg = await page.evaluate(async () => (await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `upl.${Date.now()}@example.com`, password: 'Senha-forte-123' }) })).json());
  // RT-06: a sessão já está no cookie HttpOnly do navegador (cadastro feito dentro da página)

  // 1) 29,8 MB pelo navegador
  await page.goto(`${BASE}/converter`, { waitUntil: 'networkidle' });
  const t0 = Date.now();
  const convertResp = page.waitForResponse((res) => res.url().includes('/api/music/convert'), { timeout: 300000 }).catch(() => null);
  await page.setInputFiles('input[type=file]', ok29);
  const resp = await convertResp;
  r.acceptedConvertStatus = resp?.status() ?? null;
  r.acceptedRequestBytes = Number(resp?.request().headers()['content-length'] ?? 0) || (resp ? (await resp.request().postDataBuffer())?.length ?? null : null);
  await page.waitForURL(/\/tab\//, { timeout: 300000 }).catch(() => null);
  r.acceptedSeconds = Math.round((Date.now() - t0) / 100) / 10;
  const tabId = page.url().split('/').pop()!;
  const tab = await page.evaluate(async (id) => (await fetch(`/api/tabs/${id}`, {})).json(), tabId);
  const media = await page.evaluate(async (songId) => {
    const res = await fetch(`/api/media/audio/${songId}`, {});
    return { status: res.status, bytes: (await res.arrayBuffer()).byteLength, type: res.headers.get('content-type') };
  }, tab.songId);
  r.storedMedia = media;
  await page.goto(`${BASE}/play/${tab.songId}`, { waitUntil: 'networkidle' });
  r.playSourcePill = await page.locator('[data-testid=audio-source-pill]').first().textContent({ timeout: 30000 }).catch(() => null);

  // 2) 30,3 MB pelo navegador: recusa local, sem requisição
  let convertCalls = 0;
  page.on('request', (q) => { if (q.url().includes('/api/music/convert')) convertCalls++; });
  await page.goto(`${BASE}/converter`, { waitUntil: 'networkidle' });
  await page.setInputFiles('input[type=file]', big);
  await page.waitForTimeout(2500);
  const text = await page.evaluate(() => document.body.innerText);
  r.rejectedMessage = text.match(/[^\n]*excede o limite[^\n]*/)?.[0] ?? null;
  r.rejectedConvertCalls = convertCalls;
  await page.screenshot({ path: path.join(OUT, 'upload_30_3mb_recusado.png'), fullPage: false });

  // 3) 30,3 MB direto na API (atacante que pula o navegador)
  const b64 = fs.readFileSync(big).toString('base64');
  // RT-06: fora do navegador, o atacante autenticado usa o cookie de sessão + o anti-CSRF da própria sessão
  const jar = await ctx.cookies();
  const sessionCookie = jar.filter((c) => c.name === 'ontabs_session' || c.name === 'ontabs_csrf').map((c) => `${c.name}=${c.value}`).join('; ');
  const csrf = jar.find((c) => c.name === 'ontabs_csrf')?.value ?? '';
  const direct = await fetch(`${BASE}/api/music/convert`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: sessionCookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ title: 'grande', instrument: 'guitar', durationSeconds: 170, bpm: 100, notes: [], mediaBase64: b64, mediaFilename: 'grande.wav' }),
  }).then(async (x) => ({ status: x.status, body: (await x.text()).slice(0, 200) })).catch((e) => ({ status: -1, body: String(e) }));
  r.directApiOversize = direct;

  if (timer) clearInterval(timer);
  r.backendRssKb = pid ? { before: base, peak, deltaMb: Math.round((peak - base) / 1024) } : 'não medido (ONTABS_BACKEND_PID ausente)';
  r.pageErrors = errors;
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'upload_limits_report.json'), JSON.stringify(r, null, 2));
  console.log(JSON.stringify(r, null, 2));
  const ok = r.acceptedConvertStatus === 200 && media.status === 200 && media.bytes === fs.statSync(ok29).size
    && /Gravação enviada/.test(String(r.playSourcePill)) && !!r.rejectedMessage && convertCalls === 0
    && direct.status === 400 && errors.length === 0;
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
