// scripts/verifyDirective006E2E.ts — Diretiva 006 em navegador real (Chrome/Playwright).
// Jornadas: MusicXML (importação pela UI), MP3 real com capa grande (pré-checagem por amostra),
// poliglota MP3/HTML rejeitado pela UI, exportação e exclusão de conta com limpeza de arquivos.
// Requer `npm run server` (3001) e `npx vite` (5173). Argumentos: <pasta de saída> <mp3 real> .
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { exportTabToMusicXml } from '../src/engine/musicXmlCodec';
import type { Tab, TabNoteEvent } from '../src/types/domain';

const BASE = process.env.ONTABS_URL ?? 'http://127.0.0.1:5173';
const OUT = path.resolve(process.argv[2] ?? 'docs/engineering/evidence/directive006-e2e');
const REAL_MP3 = process.argv[3];
fs.mkdirSync(OUT, { recursive: true });

async function main() {
  const Q = 60 / 90;
  const notes: TabNoteEvent[] = [
    { timestamp: 0, stringNumber: 6, fret: 0, duration: Q / 2 },
    { timestamp: Q / 2, stringNumber: 6, fret: 3, duration: Q / 2, technique: 'hammer' },
    { timestamp: Q, stringNumber: 5, fret: 0, duration: Q },
    { timestamp: 2 * Q, stringNumber: 4, fret: 2, duration: Q / 3 },
    { timestamp: 2 * Q + Q / 3, stringNumber: 4, fret: 4, duration: Q / 3, technique: 'slide' },
    { timestamp: 2 * Q + 2 * Q / 3, stringNumber: 3, fret: 2, duration: Q / 3, technique: 'bend', bendValue: 0.5 },
    { timestamp: 3 * Q, stringNumber: 2, fret: 3, duration: 2 * Q },
    { timestamp: 3 * Q, stringNumber: 1, fret: 2, duration: 2 * Q },
  ];
  const src: Tab = {
    id: 'fx6', title: 'Frase Drop D 006', artist: 'OnTabs (original)', instrument: 'guitar', tuning: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    bpm: 90, durationSeconds: 8 * Q, difficulty: 'beginner', sections: [], notes, createdAt: '', updatedAt: '', source: 'manual',
  };
  const xmlPath = path.join(OUT, 'fixture_frase_dropd.musicxml');
  fs.writeFileSync(xmlPath, exportTabToMusicXml(src));
  const polyPath = path.join(OUT, 'fixture_poliglota.mp3');
  fs.writeFileSync(polyPath, Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]), Buffer.from('<html><body><script>alert(1)</script></body></html>')]));

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const r: Record<string, unknown> = {};

  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  const email = `e2e006.${Date.now()}@example.com`;
  const reg = await page.evaluate(async (em) => {
    const res = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: em, password: 'Senha-forte-123' }) });
    return { status: res.status, json: await res.json() };
  }, email);
  r.register = reg.status;
  r.registeredRole = reg.json.user?.role;
  r.emailVerificationDelivery = reg.json.emailVerification?.delivery;
  const userId: string = reg.json.user?.id;
  // RT-06: a sessão já está no cookie HttpOnly do navegador (cadastro feito dentro da página)
  const authed = (p: string, init: Record<string, unknown> = {}) => page.evaluate(async ([pp, ii]) => {
    const res = await fetch(pp as string, { ...(ii as object), headers: { 'Content-Type': 'application/json' } });
    let json: unknown = null; try { json = await res.json(); } catch { /* */ }
    return { status: res.status, json };
  }, [p, init] as const);

  // 1. MusicXML pela UI
  await page.goto(`${BASE}/converter`, { waitUntil: 'networkidle' });
  await page.setInputFiles('input[type=file]', xmlPath);
  await page.waitForURL(/\/tab\/tab_mxml_/, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const mxmlId = page.url().split('/').pop()!;
  const saved = (await authed(`/api/tabs/${mxmlId}`)).json as Tab;
  r.musicXmlTabId = mxmlId;
  r.musicXmlTuning = saved.tuning;
  r.musicXmlNotes = saved.notes.length;
  r.musicXmlTechniques = saved.notes.map((n) => n.technique ?? 'normal');
  r.musicXmlBpm = saved.bpm;
  const match = notes.every((o) => saved.notes.some((n) => Math.abs(n.timestamp - o.timestamp) < 1e-4 && n.stringNumber === o.stringNumber && n.fret === o.fret && Math.abs((n.duration ?? 0) - (o.duration ?? 0)) < 1e-4 && (n.technique ?? 'normal') === (o.technique ?? 'normal')));
  r.musicXmlSemanticMatch = match;
  await page.screenshot({ path: path.join(OUT, '01_tab_importada_musicxml.png') });

  // 2. Poliglota MP3/HTML pela UI → erro visível, nada gravado
  await page.goto(`${BASE}/converter`, { waitUntil: 'networkidle' });
  await page.setInputFiles('input[type=file]', polyPath);
  await page.waitForTimeout(2500);
  r.polyglotUiError = await page.evaluate(() => document.body.innerText.match(/poliglota|marcação de documento ativo[^\n]*/i)?.[0] ?? null);
  r.polyglotStayedOnConverter = page.url().includes('/converter');
  await page.screenshot({ path: path.join(OUT, '02_poliglota_rejeitado.png'), fullPage: true });

  // 3. MP3 real com capa > 32 KB: a pré-checagem por amostra não pode rejeitar
  let audioSongId: string | null = null;
  if (REAL_MP3) {
    await page.goto(`${BASE}/converter`, { waitUntil: 'networkidle' });
    const validateStatuses: number[] = [];
    page.on('response', (res) => { if (res.url().includes('/api/media/validate')) validateStatuses.push(res.status()); });
    await page.setInputFiles('input[type=file]', REAL_MP3);
    await page.waitForURL(/\/tab\//, { timeout: 60000 }).catch(() => null);
    r.realMp3Bytes = fs.statSync(REAL_MP3).size;
    r.realMp3ValidateStatuses = validateStatuses;
    r.realMp3ReachedTab = /\/tab\//.test(page.url());
    await page.screenshot({ path: path.join(OUT, '03_mp3_real_com_capa.png') });
    const songs = (await authed('/api/songs?page=1&pageSize=50')).json as { items?: { id: string; audioUrl?: string }[]; songs?: { id: string; audioUrl?: string }[] };
    const list = songs.items ?? songs.songs ?? [];
    audioSongId = list.find((s) => s.audioUrl)?.id ?? null;
    r.realMp3StoredSong = audioSongId;
    r.realMp3AudioStatus = audioSongId ? (await page.evaluate(async (id) => (await fetch(`/api/media/audio/${id}`, {})).status, audioSongId)) : null;
  }
  r.uploadFilesBefore = audioSongId ? fs.readdirSync(path.resolve('uploads/audio')).filter((f) => f.startsWith(audioSongId!)) : [];

  // 4. Exportação e exclusão de conta
  const exp = await authed('/api/account/export');
  const expData = (exp.json as { data: { tablatures: unknown[]; songs: unknown[] } }).data;
  r.exportStatus = exp.status;
  r.exportCounts = { tablatures: expData.tablatures.length, songs: expData.songs.length };
  const del = await authed('/api/account/delete', { method: 'POST', body: JSON.stringify({ password: 'Senha-forte-123', confirm: 'EXCLUIR MINHA CONTA' }) });
  r.deleteStatus = del.status;
  r.deleteResult = del.json;
  r.meAfterDelete = (await authed('/api/auth/me')).status;
  r.tabAfterDelete = (await authed(`/api/tabs/${mxmlId}`)).status;
  r.audioAfterDelete = audioSongId ? (await authed(`/api/media/audio/${audioSongId}`)).status : null;
  r.uploadFilesAfter = audioSongId ? fs.readdirSync(path.resolve('uploads/audio')).filter((f) => f.startsWith(audioSongId!)) : [];
  r.userUploadDirExists = fs.existsSync(path.resolve('uploads', userId));
  const store = fs.readFileSync(path.resolve('data/ontabs-store.json'), 'utf8');
  const parsed = JSON.parse(store);
  delete parsed.auditLog;
  r.userIdInStoreOutsideAudit = JSON.stringify(parsed).includes(userId);
  r.emailInStore = store.includes(email);

  r.pageErrors = errors;
  fs.writeFileSync(path.join(OUT, 'directive006_e2e_report.json'), JSON.stringify(r, null, 2));
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
  const ok = r.registeredRole === 'user' && r.musicXmlSemanticMatch === true && r.musicXmlNotes === notes.length
    && r.polyglotUiError && r.polyglotStayedOnConverter
    && (!REAL_MP3 || (r.realMp3ReachedTab && r.realMp3AudioStatus === 200))
    && r.deleteStatus === 200 && r.meAfterDelete === 401 && r.tabAfterDelete !== 200
    && (r.uploadFilesAfter as string[]).length === 0 && !r.userUploadDirExists && !r.userIdInStoreOutsideAudit && !r.emailInStore
    && errors.length === 0;
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
