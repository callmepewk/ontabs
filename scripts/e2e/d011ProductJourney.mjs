// scripts/e2e/d011ProductJourney.mjs
// Diretiva 011 — jornada REAL do produto, como usuário, no navegador real, contra o servidor real em execução.
//
// Uso:  node scripts/e2e/d011ProductJourney.mjs --base http://127.0.0.1:3000 --out <pasta-de-evidências>
//       [--chrome <caminho do Chrome/Edge>] [--headed]
//
// Não cria nem apaga contas reais: usa a conta demo pública (demo@ontabs.local / 1234), provisionada pelo próprio
// servidor. O que a jornada cria (uma música convertida) fica na conta demo, que tem teto de 20 músicas; a música
// criada é excluída no final pela própria interface/API da conta demo.
//
// Cada passo grava: status (PASS/FAIL), evidência objetiva (valores medidos) e captura de tela. Saída:
//   <out>/journey.json  (máquina)   <out>/*.png  (capturas)   <out>/downloads/*  (arquivos exportados)
// Código de saída: 0 se todos os passos passaram; 1 se algum falhou; 2 se o servidor não respondeu.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const BASE = (arg('--base', process.env.ONTABS_BASE || 'http://127.0.0.1:3000')).replace(/\/$/, '');
const OUT = path.resolve(arg('--out', 'artifacts/e2e/d011_journey'));
const HEADED = args.includes('--headed');
const CHROME = arg('--chrome', process.env.ONTABS_E2E_CHROME || process.env.CHROME_PATH || '');
const DEMO = { email: 'demo@ontabs.local', password: '1234' };
fs.mkdirSync(path.join(OUT, 'downloads'), { recursive: true });

const { chromium } = require('playwright');

const steps = [];
const startedAt = new Date().toISOString();
let shotN = 0;
async function shot(page, name) {
  const file = `${String(++shotN).padStart(2, '0')}_${name}.png`;
  await page.screenshot({ path: path.join(OUT, file), fullPage: false }).catch(() => {});
  return file;
}
async function step(id, title, fn) {
  const t0 = Date.now();
  try {
    const evidence = (await fn()) || {};
    steps.push({ id, title, status: 'PASS', ms: Date.now() - t0, evidence });
    console.log(`PASS ${id} ${title}`);
    return evidence;
  } catch (err) {
    steps.push({ id, title, status: 'FAIL', ms: Date.now() - t0, error: String(err?.message || err) });
    console.log(`FAIL ${id} ${title}: ${err?.message || err}`);
    return null;
  }
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

// WAV sintético mas MUSICAL: arpejo C4–E4–G4–C5 (0,5 s cada), corda dedilhada com harmônicos
function arpeggioWav() {
  const sr = 22050, midis = [60, 64, 67, 72], per = 0.5;
  const n = Math.round(sr * per * midis.length);
  const pcm = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const k = Math.floor(i / (sr * per)); const local = i - k * sr * per; const t = local / sr;
    const f = 440 * 2 ** ((midis[k] - 69) / 12);
    const env = Math.min(1, local / 110) * Math.exp(-t * 3);
    const v = env * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t) + 0.2 * Math.sin(6 * Math.PI * f * t));
    pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 12000))), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
const WAV = path.join(OUT, 'arpejo_C4_E4_G4_C5.wav');
fs.writeFileSync(WAV, arpeggioWav());

// Casos do Red Team (F-01/F-02/F-08), a 44,1 kHz: baixo grave, acordes batidos e silêncio
function wavFromEvents(sr, seconds, events) {
  const n = Math.round(sr * seconds);
  const x = new Float32Array(n);
  for (const e of events) {
    const f = 440 * 2 ** ((e.m - 69) / 12); const s0 = Math.round(e.t * sr);
    for (let i = 0; i < e.dur * sr && s0 + i < n; i++) {
      const t = i / sr; const env = Math.min(1, i / 60) * Math.exp(-t * e.decay);
      let v = 0; [1, 0.5, 0.3, 0.2].forEach((a, k) => (v += a * Math.sin(2 * Math.PI * f * (k + 1) * t)));
      x[s0 + i] += e.amp * env * v;
    }
  }
  const pcm = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
const BASS_WAV = path.join(OUT, 'baixo_E1_A1.wav');
fs.writeFileSync(BASS_WAV, wavFromEvents(44100, 3.4, [{ m: 28, t: 0.1, dur: 1.5, decay: 1, amp: 0.3 }, { m: 33, t: 1.7, dur: 1.5, decay: 1, amp: 0.3 }]));
const strum = (t0, ms) => ms.map((m, j) => ({ m, t: t0 + j * 0.015, dur: 1.9, decay: 1.5, amp: 0.12 }));
const STRUM_WAV = path.join(OUT, 'acordes_batidos_C_Am_G.wav');
fs.writeFileSync(STRUM_WAV, wavFromEvents(44100, 6.2, [...strum(0.1, [48, 52, 55, 60, 64]), ...strum(2.1, [45, 52, 57, 60, 64]), ...strum(4.1, [43, 47, 50, 55, 59, 67])]));
// Red Team rodada 2: timbre de corda (Karplus-Strong), notas repetidas no baixo e acorde de Ré aberto
function ksWav(sr, seconds, events, seed = 3) {
  const n = Math.round(sr * seconds); const x = new Float32Array(n);
  let s0 = seed; const rnd = () => { s0 = (s0 * 1103515245 + 12345) & 0x7fffffff; return s0 / 0x7fffffff; };
  for (const e of events) {
    const N = Math.max(2, Math.round(sr / (440 * 2 ** ((e.m - 69) / 12)))); const buf = new Float32Array(N);
    for (let i = 0; i < N; i++) buf[i] = rnd() * 2 - 1;
    const st = Math.round(e.t * sr); const len = Math.round(e.d * sr); let idx = 0;
    for (let i = 0; i < len && st + i < n; i++) { const a = buf[idx]; const b = buf[(idx + 1) % N]; buf[idx] = 0.996 * 0.5 * (a + b); idx = (idx + 1) % N; x[st + i] += 0.25 * a * (i > len - 300 ? (len - i) / 300 : 1); }
  }
  const pcm = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
const BASS_LINE = [28, 28, 31, 33, 35, 33, 31, 28];
const BASS_LINE_WAV = path.join(OUT, 'baixo_linha_corda_E1_E1_G1_A1_B1_A1_G1_E1.wav');
fs.writeFileSync(BASS_LINE_WAV, ksWav(44100, 2.8, BASS_LINE.map((m, i) => ({ m, t: 0.1 + i * 0.3, d: 0.3 }))));
const OPEN_D_WAV = path.join(OUT, 'acorde_re_aberto_corda.wav');
fs.writeFileSync(OPEN_D_WAV, ksWav(44100, 2.2, [50, 57, 62, 66].map((m, j) => ({ m, t: 0.1 + j * 0.012, d: 1.8 }))));
const SILENCE_WAV = path.join(OUT, 'silencio.wav');
fs.writeFileSync(SILENCE_WAV, wavFromEvents(44100, 2, []));

// Instrumentação de áudio: todo nó ligado ao alto-falante (destination) também alimenta um AnalyserNode.
// Assim medimos o SINAL que sai para o dispositivo de saída (RMS), não só "um evento foi disparado".
const AUDIO_PROBE = `(() => {
  const P = (window.__ontabsAudio = { contexts: 0, connectionsToOutput: 0, peakRms: 0, samples: 0, analysers: [] });
  const orig = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = orig.call(this, dest, ...rest);
    try {
      if (dest && typeof AudioDestinationNode !== 'undefined' && dest instanceof AudioDestinationNode) {
        P.connectionsToOutput++;
        const ctx = this.context;
        if (!ctx.__probe) { ctx.__probe = ctx.createAnalyser(); ctx.__probe.fftSize = 2048; P.analysers.push(ctx.__probe); P.contexts++; }
        orig.call(this, ctx.__probe);
      }
    } catch (e) {}
    return r;
  };
  const buf = new Float32Array(2048);
  setInterval(() => {
    for (const a of P.analysers) {
      a.getFloatTimeDomainData(buf);
      let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      const rms = Math.sqrt(s / buf.length);
      P.samples++; if (rms > P.peakRms) P.peakRms = rms;
    }
  }, 20);
  P.reset = () => { P.peakRms = 0; P.samples = 0; };
})();`;

async function main() {
  try {
    const r = await fetch(BASE + '/api/health');
    if (!r.ok) throw new Error('status ' + r.status);
  } catch (e) {
    console.error(`Servidor não responde em ${BASE}: ${e.message}`);
    fs.writeFileSync(path.join(OUT, 'journey.json'), JSON.stringify({ base: BASE, startedAt, error: 'SERVER_UNREACHABLE' }, null, 2));
    process.exit(2);
  }

  const launch = { headless: !HEADED, args: ['--autoplay-policy=no-user-gesture-required'] };
  // QA pelo túnel quando o DNS deste PC ainda não conhece o nome novo: o launcher passa o IP do DNS público
  if (process.env.ONTABS_E2E_HOST_RULES) launch.args.push(`--host-resolver-rules=${process.env.ONTABS_E2E_HOST_RULES}`);
  if (CHROME) launch.executablePath = CHROME;
  else if (fs.existsSync('/usr/bin/google-chrome')) launch.executablePath = '/usr/bin/google-chrome';
  else launch.channel = process.platform === 'win32' ? 'msedge' : undefined;
  const browser = await chromium.launch(launch);
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true }); // contexto limpo
  await context.addInitScript(AUDIO_PROBE);
  const page = await context.newPage();
  const pageErrors = [];
  const failedRequests = [];
  const apiLog = [];
  page.on('pageerror', (e) => pageErrors.push({ url: page.url(), message: e.message }));
  page.on('response', (r) => {
    const u = r.url();
    if (u.startsWith(BASE + '/api/')) apiLog.push({ method: r.request().method(), path: u.slice(BASE.length), status: r.status() });
    if (r.status() >= 500) failedRequests.push({ url: u, status: r.status() });
  });
  const api = (p, init) => page.evaluate(async ([p, init]) => { const r = await fetch(p, init); let body = null; try { body = await r.json(); } catch { /* sem corpo */ } return { status: r.status, body }; }, [p, init || {}]);
  const playerTime = async () => Number(await page.getAttribute('[data-testid=synchronized-tab-player]', 'data-current-time'));
  const audio = () => page.evaluate(() => ({ peakRms: window.__ontabsAudio.peakRms, outputs: window.__ontabsAudio.connectionsToOutput, contexts: window.__ontabsAudio.contexts }));
  const resetAudio = () => page.evaluate(() => window.__ontabsAudio.reset());

  // ── 1. Autenticação: anônimo bloqueado no navegador e na API ──────────────────────────────────────────────
  await step('AUTH-01', 'Visitante anônimo abrindo /library vai para o login (servidor + interface)', async () => {
    await page.goto(BASE + '/library', { waitUntil: 'networkidle' });
    must(/\/login\?next=%2Flibrary/.test(page.url()), 'URL final: ' + page.url());
    return { finalUrl: page.url().slice(BASE.length), screenshot: await shot(page, 'anon_library_redirect') };
  });
  await step('AUTH-02', 'Refresh em rota protegida continua bloqueado; APIs de produto respondem 401 sem sessão', async () => {
    await page.goto(BASE + '/tab/tab_demo_progressao_c_g_am_f', { waitUntil: 'networkidle' });
    must(page.url().includes('/login'), 'tab sem sessão abriu: ' + page.url());
    await page.reload({ waitUntil: 'networkidle' });
    must(page.url().includes('/login'), 'refresh abriu: ' + page.url());
    const res = {};
    for (const p of ['/api/songs', '/api/tabs/tab_demo_progressao_c_g_am_f', '/api/setlists', '/api/practice', '/api/account/export']) res[p] = (await api(p)).status;
    must(Object.values(res).every((s) => s === 401), 'esperado 401 em todas: ' + JSON.stringify(res));
    return { statusAnon: res };
  });

  // ── 2. Login com a conta demo ──────────────────────────────────────────────────────────────────────────────
  await step('AUTH-03', 'Login com a conta demo pelo formulário (botão "Preencher") e volta para a página pedida', async () => {
    await page.goto(BASE + '/login?next=%2Flibrary', { waitUntil: 'networkidle' });
    await page.click('[data-testid=fill-demo-account]');
    await page.click('button[type=submit]');
    await page.waitForURL(/\/library/, { timeout: 15000 });
    const me = await api('/api/auth/me');
    must(me.status === 200, '/api/auth/me ' + me.status);
    const u = me.body.user || me.body;
    must(u.email === DEMO.email, 'usuário: ' + u.email);
    must(u.role === 'user', 'papel: ' + u.role);
    const cookies = (await context.cookies()).map((c) => ({ name: c.name, httpOnly: c.httpOnly }));
    const sess = cookies.find((c) => c.name === 'ontabs_session');
    must(sess && sess.httpOnly, 'cookie de sessão HttpOnly ausente');
    return { user: { email: u.email, role: u.role }, cookies, screenshot: await shot(page, 'demo_logged_library') };
  });
  await step('AUTH-04', 'Conta demo não acessa funções de administrador nem operações restritas', async () => {
    const r = {
      adminMetrics: (await api('/api/admin/metrics')).status,
      adminAudit: (await api('/api/admin/audit')).status,
      deleteAccount: (await api('/api/account/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status,
      selectPlan: (await api('/api/plans/select', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planCode: 'premium' }) })).status,
    };
    must([r.adminMetrics, r.adminAudit].every((s) => s === 403 || s === 404), 'admin: ' + JSON.stringify(r));
    must(r.deleteAccount === 403 && r.selectPlan === 403, 'restrições demo: ' + JSON.stringify(r));
    return { status: r };
  });

  // ── 3. Páginas principais: identidade própria, sem teclado genérico, sem erros ──────────────────────────────
  await step('NAV-01', 'Navegação pelas páginas principais (biblioteca, conversor, play, repertórios, configurações, planos)', async () => {
    const pages = [
      ['/library', /Biblioteca/i], ['/converter', /Convert/i], ['/play', /Play/i], ['/setlists', /Repert/i], ['/settings', /Configura/i], ['/planos', /Plano/i],
    ];
    const out = [];
    for (const [p, re] of pages) {
      const before = pageErrors.length;
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      const h1 = (await page.locator('h1').first().textContent().catch(() => '')) || '';
      const highway = await page.locator('canvas, [data-testid*=highway]').count();
      out.push({ path: p, h1: h1.trim().slice(0, 80), url: page.url().slice(BASE.length), errors: pageErrors.length - before, highwayElements: highway, screenshot: await shot(page, 'page' + p.replace(/\//g, '_')) });
      must(re.test(h1) || re.test(await page.title()), `${p}: título "${h1}"`);
      must(pageErrors.length === before, `${p}: erro de JavaScript`);
      must(!page.url().includes('/login'), `${p}: mandou para o login com sessão ativa`);
    }
    const lib = await api('/api/songs?pageSize=100');
    const titles = (Array.isArray(lib.body) ? lib.body : lib.body?.items || lib.body?.songs || []).map((s) => s.title);
    must(titles.some((t) => /Progressão C–G–Am–F/.test(t)), 'exemplos da demo ausentes: ' + titles.join(' | '));
    return { pages: out, demoLibrary: titles };
  });

  // ── 4. Conversão real de áudio ───────────────────────────────────────────────────────────────────────────
  let convertedTabId = null; let convertedSongId = null; let firstNoteString = null;
  await step('CONV-01', 'Upload de áudio (WAV, arpejo C4–E4–G4–C5) e conversão local até a tablatura', async () => {
    await page.goto(BASE + '/converter', { waitUntil: 'networkidle' });
    await page.setInputFiles('input[type=file]', WAV);
    await page.waitForURL(/\/tab\//, { timeout: 60000 });
    convertedTabId = decodeURIComponent(page.url().split('/tab/')[1].split(/[?#]/)[0]);
    const t = await api('/api/tabs/' + encodeURIComponent(convertedTabId));
    must(t.status === 200, 'tab convertida: ' + t.status);
    const tab = t.body.tab || t.body;
    convertedSongId = tab.songId;
    const tuning = [40, 45, 50, 55, 59, 64];
    const notes = (tab.notes || []).filter((n) => !n.isRest).map((n) => ({ t: n.timestamp, string: n.stringNumber, fret: n.fret, midi: tuning[6 - n.stringNumber] + n.fret }));
    firstNoteString = notes[0]?.string ?? null;
    must(notes.length === 4, `esperado 4 notas, veio ${notes.length}: ${JSON.stringify(notes)}`);
    must(JSON.stringify(notes.map((n) => n.midi)) === '[60,64,67,72]', 'alturas: ' + notes.map((n) => n.midi));
    notes.forEach((n, i) => must(Math.abs(n.t - i * 0.5) < 0.08, `início da nota ${i}: ${n.t}`));
    await page.waitForSelector('[data-testid=synchronized-tab-player]');
    return { tabId: convertedTabId, notes, chords: (tab.chords || []).map((c) => c.name), bpm: tab.bpm, screenshot: await shot(page, 'converted_tab') };
  });

  const extraSongs = [];
  const convertFile = async (file, instrumentLabel) => {
    await page.goto(BASE + '/converter', { waitUntil: 'networkidle' });
    if (instrumentLabel) await page.click(`button:has-text("${instrumentLabel}")`);
    await page.setInputFiles('input[type=file]', file);
    await page.waitForURL(/\/tab\//, { timeout: 60000 });
    const id = decodeURIComponent(page.url().split('/tab/')[1].split(/[?#]/)[0]);
    const t = await api('/api/tabs/' + encodeURIComponent(id));
    const tab = t.body.tab || t.body;
    extraSongs.push(tab.songId);
    return tab;
  };
  await step('CONV-02', 'Baixo: E1 e A1 sustentados (44,1 kHz, com harmônicos) viram exatamente 2 notas no baixo', async () => {
    const tab = await convertFile(BASS_WAV, 'Baixo');
    const tuning = [28, 33, 38, 43];
    const notes = (tab.notes || []).filter((n) => !n.isRest).map((n) => ({ t: n.timestamp, string: n.stringNumber, fret: n.fret, midi: tuning[4 - n.stringNumber] + n.fret }));
    must(tab.instrument === 'bass', 'instrumento: ' + tab.instrument);
    must(JSON.stringify(notes.map((n) => n.midi)) === '[28,33]', 'notas: ' + JSON.stringify(notes));
    return { notes, screenshot: await shot(page, 'converted_bass') };
  });
  await step('CONV-03', 'Acordes batidos (C, Am, G): nenhuma nota inventada; viram cifras e a tela avisa o limite', async () => {
    const tab = await convertFile(STRUM_WAV, null);
    const notes = (tab.notes || []).filter((n) => !n.isRest);
    const chords = (tab.chords || []).map((c) => c.name);
    must(notes.length === 0, 'notas inventadas: ' + JSON.stringify(notes.map((n) => [n.stringNumber, n.fret])));
    must(JSON.stringify(chords) === '["C","Am","G"]', 'acordes: ' + JSON.stringify(chords));
    await page.waitForSelector('[data-testid=transcription-notice]');
    const notice = await page.textContent('[data-testid=transcription-notice]');
    must(/uma nota por vez/.test(notice) && /não/.test(notice), 'aviso: ' + notice);
    return { chords, analysis: tab.analysis, notice: notice.trim().slice(0, 300), screenshot: await shot(page, 'converted_strum') };
  });
  await step('CONV-05', 'Baixo com timbre de corda: linha com nota repetida (E1 E1 G1 A1 B1 A1 G1 E1) sai exata, sem harmônicos inventados', async () => {
    const tab = await convertFile(BASS_LINE_WAV, 'Baixo');
    const tuning = [28, 33, 38, 43];
    const got = (tab.notes || []).filter((n) => !n.isRest).map((n) => tuning[4 - n.stringNumber] + n.fret);
    must(JSON.stringify(got) === JSON.stringify(BASS_LINE), 'notas: ' + JSON.stringify(got));
    return { notes: got };
  });
  await step('CONV-06', 'Acorde de Ré aberto (timbre de corda): nenhuma nota grave inventada; vira a cifra D', async () => {
    const tab = await convertFile(OPEN_D_WAV, null);
    const notes = (tab.notes || []).filter((n) => !n.isRest);
    const chords = (tab.chords || []).map((c) => c.name);
    must(notes.length === 0, 'notas inventadas: ' + JSON.stringify(notes.map((n) => [n.stringNumber, n.fret])));
    must(JSON.stringify(chords) === '["D"]', 'acordes: ' + JSON.stringify(chords));
    return { chords, analysis: tab.analysis };
  });
  await step('CONV-04', 'Silêncio: mensagem clara, nenhuma música criada', async () => {
    const before = (await api('/api/songs?pageSize=100')).body.total;
    await page.goto(BASE + '/converter', { waitUntil: 'networkidle' });
    await page.setInputFiles('input[type=file]', SILENCE_WAV);
    await page.waitForSelector('text=Nenhuma nota pôde ser transcrita', { timeout: 30000 });
    must(page.url().includes('/converter'), 'saiu do conversor: ' + page.url());
    const after = (await api('/api/songs?pageSize=100')).body.total;
    must(after === before, `músicas antes ${before}, depois ${after}`);
    return { songsBefore: before, songsAfter: after, screenshot: await shot(page, 'converted_silence') };
  });
  await step('CONV-CLEAN', 'Remove as músicas criadas nos casos de conversão', async () => {
    for (const id of extraSongs.filter(Boolean)) {
      const r = await api('/api/songs/' + encodeURIComponent(id), { method: 'DELETE' });
      must(r.status === 200 || r.status === 204, 'DELETE ' + id + ' ' + r.status);
    }
    return { deleted: extraSongs };
  });
  await page.goto(BASE + '/tab/' + encodeURIComponent(convertedTabId), { waitUntil: 'networkidle' });

  // ── 5. Tablatura: braço, edição de nota e de acorde, salvar, refresh ────────────────────────────────────────
  await step('TAB-01', 'Tablatura convertida mostra notas no braço (corda/casa) e o clique numa casa identifica a nota e soa', async () => {
    must(convertedTabId, 'sem tab convertida');
    await page.waitForSelector('[data-testid=fretboard]');
    await resetAudio();
    await page.click('[data-testid=fret-cell-s2-f1]');
    await page.waitForTimeout(400);
    const identified = await page.textContent('[data-testid=fretboard-identified]');
    must(/C4/.test(identified) && /corda 2/.test(identified) && /casa 1/.test(identified), 'identificação: ' + identified);
    const a = await audio();
    must(a.peakRms > 0.005, 'sem sinal de áudio na saída: ' + JSON.stringify(a));
    return { identified, audio: a, screenshot: await shot(page, 'fretboard_click') };
  });

  let editedFret = null;
  await step('EDIT-01', 'Edição: muda a casa de uma nota e a cifra de um acorde; adiciona acorde; salva', async () => {
    await page.click('[data-testid=toggle-editor-mode-btn]');
    await page.click('[data-testid=notation-mode-editor-btn]');
    // identifica acordes a partir das notas (o conversor já faz; o botão refaz e prova que a função existe na UI)
    await page.click('[data-testid=identify-chords-btn]');
    const notice = await page.textContent('[data-testid=chord-notice]');
    const chordNames = await page.$$eval('[data-testid=chord-item]', (els) => els.map((e) => e.getAttribute('data-chord-name')));
    must(chordNames.length >= 1 && chordNames[0] === 'C', 'acordes identificados: ' + JSON.stringify(chordNames));
    // nota 0 (C4) → casa 3 na mesma corda
    await page.click('[data-testid=grid-note][data-note-index="0"]');
    await page.fill('[data-testid=note-fret-input]', '3');
    editedFret = 3;
    // acorde 0: C → Cadd? usamos uma cifra simples e verificável: Am
    await page.click('[data-testid=chord-item] >> nth=0');
    await page.fill('[data-testid=chord-name-input]', 'Am');
    await page.press('[data-testid=chord-name-input]', 'Enter');
    await page.waitForSelector('[data-testid=chord-item][data-chord-name="Am"]');
    await page.click('[data-testid=add-chord-btn]');
    await page.click('[data-testid=save-tab-btn]');
    await page.waitForSelector('[data-testid=save-tab-btn]:has-text("Salvo")', { timeout: 10000 });
    must((await page.locator('[data-testid=save-error]').count()) === 0, 'erro ao salvar');
    return { identifyNotice: notice, chordsBeforeEdit: chordNames, screenshot: await shot(page, 'edited_saved') };
  });

  await step('PERSIST-01', 'Depois do refresh do navegador, a nota e os acordes editados continuam (UI e servidor)', async () => {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid=synchronized-tab-player]');
    const t = await api('/api/tabs/' + encodeURIComponent(convertedTabId));
    const tab = t.body.tab || t.body;
    const n0 = [...tab.notes].sort((a, b) => a.timestamp - b.timestamp)[0];
    must(n0.fret === editedFret && n0.stringNumber === firstNoteString, 'nota 0 no servidor: ' + JSON.stringify(n0));
    const names = (tab.chords || []).map((c) => c.name);
    must(names[0] === 'Am', 'acorde 0 no servidor: ' + JSON.stringify(names));
    must(names.length >= 2, 'acorde adicionado não persistiu: ' + JSON.stringify(names));
    const uiChords = await page.$$eval('[data-testid=chord-item]', (els) => els.map((e) => e.getAttribute('data-chord-name')));
    must(uiChords[0] === 'Am', 'acorde na tela após refresh: ' + JSON.stringify(uiChords));
    return { serverNote0: n0, serverChords: names, uiChords, screenshot: await shot(page, 'after_refresh') };
  });

  // ── 6. Reprodução: áudio real, pausa, retomada, tempo, sincronia ────────────────────────────────────────────
  await step('PLAY-01', 'Play na tablatura da demo: sai áudio, o cursor anda e o braço mostra a nota que está tocando', async () => {
    await page.goto(BASE + '/tab/tab_demo_progressao_c_g_am_f', { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid=play-pause-btn]');
    const tab = (await api('/api/tabs/tab_demo_progressao_c_g_am_f')).body;
    const notes = (tab.tab || tab).notes;
    await resetAudio();
    await page.click('[data-testid=play-pause-btn]');
    await page.waitForTimeout(1600);
    const t1 = await playerTime();
    const active = await page.$$eval('[data-testid=fretboard-active-note]', (els) => els.map((e) => ({ s: Number(e.getAttribute('data-string')), f: Number(e.getAttribute('data-fret')) })));
    const tNow = await playerTime();
    const sounding = notes.filter((n) => n.timestamp <= tNow + 0.05 && n.timestamp + (n.duration || 0.25) >= tNow - 0.12).map((n) => ({ s: n.stringNumber, f: n.fret }));
    const a = await audio();
    must(a.peakRms > 0.01, 'sem áudio na saída durante o play: ' + JSON.stringify(a));
    must(t1 > 1.0 && t1 < 2.5, 'cursor não andou como esperado: ' + t1);
    must(active.length >= 1, 'braço sem nota ativa durante o play');
    must(active.some((x) => sounding.some((y) => y.s === x.s && y.f === x.f)), `sincronia: braço ${JSON.stringify(active)} × tab ${JSON.stringify(sounding)} em t=${tNow}`);
    return { cursorAfter1600ms: t1, fretboardActive: active, tabSoundingAtT: sounding, audio: a, screenshot: await shot(page, 'playing_sync') };
  });
  await step('PLAY-02', 'Pausa congela o cursor e silencia; retomar continua do mesmo ponto', async () => {
    await page.click('[data-testid=play-pause-btn]');
    const p0 = await playerTime();
    await page.waitForTimeout(1500); // deixa o som das notas em decaimento terminar
    await resetAudio();
    await page.waitForTimeout(600);
    const p1 = await playerTime();
    const silent = await audio();
    must(Math.abs(p1 - p0) < 0.01, `cursor andou pausado: ${p0} → ${p1}`);
    must(silent.peakRms < 0.003, 'áudio continuou na pausa: ' + silent.peakRms);
    await page.click('[data-testid=play-pause-btn]');
    await page.waitForTimeout(600);
    const p2 = await playerTime();
    must(p2 > p1 + 0.3 && p2 < p1 + 1.0, `retomada: ${p1} → ${p2}`);
    return { pausedAt: p0, afterWait: p1, silentPeakRms: silent.peakRms, resumedTo: p2 };
  });
  await step('PLAY-03', 'Mudança de tempo: 0,5x faz o cursor andar na metade da velocidade, sem saltar', async () => {
    const a0 = await playerTime();
    await page.selectOption('[data-testid=speed-select]', '0.5');
    const a1 = await playerTime();
    await page.waitForTimeout(2000);
    const a2 = await playerTime();
    const rate = (a2 - a1) / 2.0;
    must(Math.abs(a1 - a0) < 0.15, `salto ao trocar a velocidade: ${a0} → ${a1}`);
    must(rate > 0.38 && rate < 0.62, 'taxa medida a 0,5x: ' + rate.toFixed(3));
    await page.click('[data-testid=play-pause-btn]');
    return { measuredRate: Number(rate.toFixed(3)), jumpOnChange: Number((a1 - a0).toFixed(3)) };
  });
  await step('PLAY-04', 'Loop: com o loop ligado, o cursor volta ao início do trecho', async () => {
    await page.selectOption('[data-testid=speed-select]', '1');
    await page.click('[data-testid=loop-toggle-btn]');
    const range = await page.evaluate(() => null);
    void range;
    await page.click('[data-testid=play-pause-btn]');
    let wrapped = false; let prev = await playerTime(); const seen = [];
    for (let i = 0; i < 100 && !wrapped; i++) {
      await page.waitForTimeout(100);
      const t = await playerTime(); seen.push(t);
      if (t + 0.5 < prev) wrapped = true;
      prev = t;
    }
    await page.click('[data-testid=play-pause-btn]');
    must(wrapped, 'cursor não voltou com o loop ligado (últimos: ' + seen.slice(-5).join(', ') + ')');
    return { wrapped, tail: seen.slice(-8) };
  });

  await step('PLAY-05', 'Volume do instrumento é real: em 0 % o play não gera sinal; em 100 % volta a soar', async () => {
    await page.selectOption('[data-testid=speed-select]', '1');
    await page.click('button:has-text("Volume")');
    await page.fill('[data-testid=tab-volume]', '0');
    // o analisador guarda os últimos ~46 ms: espera esvaziar o que soou antes de zerar o volume
    await page.waitForTimeout(200);
    await resetAudio();
    await page.click('[data-testid=play-pause-btn]');
    await page.waitForTimeout(1200);
    const muted = await audio();
    await page.fill('[data-testid=tab-volume]', '1');
    await resetAudio();
    await page.waitForTimeout(1200);
    const loud = await audio();
    await page.click('[data-testid=play-pause-btn]');
    must(muted.peakRms < 0.002, 'som com volume 0: ' + muted.peakRms);
    must(loud.peakRms > 0.01, 'sem som com volume 100%: ' + loud.peakRms);
    return { rmsAt0: muted.peakRms, rmsAt100: loud.peakRms };
  });

  // ── 7. Exportação ─────────────────────────────────────────────────────────────────────────────────────────
  await step('EXPORT-01', 'Exporta a tablatura editada (.txt e .mid) e o arquivo contém a edição', async () => {
    await page.goto(BASE + '/tab/' + encodeURIComponent(convertedTabId), { waitUntil: 'networkidle' });
    await page.click('[data-testid=export-tab-btn]');
    const [txt] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Baixar .txt")')]);
    const txtPath = path.join(OUT, 'downloads', txt.suggestedFilename());
    await txt.saveAs(txtPath);
    const content = fs.readFileSync(txtPath, 'utf8');
    const lineFor = { 1: 'E4', 2: 'B3', 3: 'G3', 4: 'D3', 5: 'A2', 6: 'E2' }[firstNoteString];
    const line = content.split('\n').find((l) => new RegExp('^' + lineFor + '\\s*\\|').test(l.trim()));
    must(line && /^[^|]*\|-*3/.test(line.trim()), `a casa editada (3) não abre a linha da corda ${lineFor}: ${line}`);
    let midiBytes = null;
    const midiBtn = page.locator('button:has-text("Baixar .mid")').first();
    if (await midiBtn.count()) {
      const [mid] = await Promise.all([page.waitForEvent('download'), midiBtn.click()]);
      const midPath = path.join(OUT, 'downloads', mid.suggestedFilename());
      await mid.saveAs(midPath);
      const b = fs.readFileSync(midPath);
      must(b.subarray(0, 4).toString() === 'MThd', 'MIDI sem cabeçalho MThd');
      midiBytes = b.length;
    }
    must(midiBytes && midiBytes > 30, 'exportação MIDI não gerou arquivo');
    const [xml] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Baixar .musicxml")')]);
    const xmlPath = path.join(OUT, 'downloads', xml.suggestedFilename());
    await xml.saveAs(xmlPath);
    const x = fs.readFileSync(xmlPath, 'utf8');
    must(/<score-partwise/.test(x) && /<fret>3<\/fret>/.test(x), 'MusicXML sem a casa editada');
    return { txtFile: path.basename(txtPath), txtHead: content.split('\n').slice(0, 9).join('\n'), midiBytes, screenshot: await shot(page, 'export_modal') };
  });

  // ── 8. OnTabs Play com braço do instrumento (não o teclado genérico) ─────────────────────────────────────────
  await step('PLAYPAGE-01', 'OnTabs Play de uma música abre o braço do instrumento por padrão e toca', async () => {
    await page.goto(BASE + '/play/song_demo_riff_pentatonica_em', { waitUntil: 'networkidle' });
    const start = page.locator('[data-testid=start-highway-btn]');
    if (await start.count()) await start.click();
    await page.waitForSelector('[data-testid=play-fretboard-viewport]', { timeout: 15000 });
    await resetAudio();
    await page.click('[data-testid=fret-cell-s1-f3]');
    await page.waitForTimeout(400);
    const a = await audio();
    const identified = await page.textContent('[data-testid=fretboard-identified]').catch(() => '');
    must(/G4/.test(identified || ''), 'nota identificada: ' + identified);
    must(a.peakRms > 0.005, 'sem áudio: ' + JSON.stringify(a));
    return { identified, audio: a, screenshot: await shot(page, 'play_fretboard') };
  });

  // ── 8b. Repertórios: criar, adicionar faixa, persistir após refresh, excluir ─────────────────────────────────
  await step('SETLIST-01', 'Repertório: cria, adiciona uma faixa da biblioteca, confere após refresh e exclui', async () => {
    const name = `Ensaio E2E ${Date.now()}`;
    await page.goto(BASE + '/setlists', { waitUntil: 'networkidle' });
    await page.click('button:has-text("+ Novo Repertório")');
    await page.fill('input[placeholder^="Ex.: Show Festival"]', name);
    await page.click('button:has-text("Salvar Repertório")');
    await page.waitForSelector(`text=${name}`, { timeout: 10000 });
    await page.click(`text=${name}`);
    await page.selectOption('#library-song-select', 'song_demo_baixo_i_v_vi_iv');
    await page.fill('input[placeholder^="Ex.: Capo 2"]', 'Entrada do baixo');
    await page.click('button:has-text("+ Adicionar Faixa")');
    await page.waitForSelector('text=Entrada do baixo', { timeout: 10000 });
    await page.reload({ waitUntil: 'networkidle' });
    const lists = (await api('/api/setlists')).body;
    const arr = Array.isArray(lists) ? lists : lists.items || lists.setlists || [];
    const mine = arr.find((l) => l.name === name);
    must(mine, 'repertório não persistiu');
    must((mine.items || []).some((it) => it.songId === 'song_demo_baixo_i_v_vi_iv' && it.stageNotes === 'Entrada do baixo'), 'faixa não persistiu: ' + JSON.stringify(mine.items));
    await page.click(`text=${name}`);
    const shotFile = await shot(page, 'setlist_saved');
    const del = await api('/api/setlists/' + encodeURIComponent(mine.id), { method: 'DELETE' });
    must(del.status === 200 || del.status === 204, 'excluir repertório: ' + del.status);
    return { setlistId: mine.id, items: mine.items.length, deleted: del.status, screenshot: shotFile };
  });

  // ── 9. Limpeza da conta demo e logout ─────────────────────────────────────────────────────────────────────
  await step('CLEAN-01', 'Remove a música criada pela jornada (a conta demo volta ao estado anterior)', async () => {
    if (!convertedSongId) return { skipped: 'nada criado' };
    const r = await api('/api/songs/' + encodeURIComponent(convertedSongId), { method: 'DELETE' });
    must(r.status === 200 || r.status === 204, 'DELETE ' + r.status);
    return { deleted: convertedSongId };
  });
  await step('AUTH-05', 'Sair da conta pela interface e confirmar que as páginas e APIs voltam a ser bloqueadas', async () => {
    await page.goto(BASE + '/settings', { waitUntil: 'networkidle' });
    await page.click('[data-testid=logout-btn] >> nth=0');
    await page.waitForURL(/\/login/, { timeout: 10000 });
    await page.goto(BASE + '/library', { waitUntil: 'networkidle' });
    must(page.url().includes('/login'), 'depois de sair abriu: ' + page.url());
    const s = (await api('/api/songs')).status;
    must(s === 401, '/api/songs depois de sair: ' + s);
    return { afterLogoutUrl: page.url().slice(BASE.length), songsStatus: s, screenshot: await shot(page, 'after_logout') };
  });

  await browser.close();
  const failed = steps.filter((s) => s.status !== 'PASS');
  const report = {
    base: BASE, startedAt, finishedAt: new Date().toISOString(), node: process.version, platform: process.platform,
    passed: steps.length - failed.length, failed: failed.length, steps, pageErrors, serverErrors: failedRequests, apiCalls: apiLog.length,
  };
  fs.writeFileSync(path.join(OUT, 'journey.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(OUT, 'api_log.json'), JSON.stringify(apiLog, null, 2));
  console.log(`\n${report.passed}/${steps.length} passos OK — evidências em ${OUT}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
