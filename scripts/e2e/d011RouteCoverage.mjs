// scripts/e2e/d011RouteCoverage.mjs
// Diretiva 011 — cobertura de TODAS as rotas registradas em src/App.tsx, como visitante e como conta demo.
// Para cada rota: destino final (bloqueio/redirect), título da página, erros de JavaScript, respostas 5xx,
// e se a "highway" de teclas aparece fora do lugar (ela só é legítima no OnTabs Play, como modo opcional).
//
// Uso: node scripts/e2e/d011RouteCoverage.mjs --base http://127.0.0.1:3000 --out <pasta> [--chrome <exe>]
// Saída: <out>/route_coverage.json e capturas. Código 0 = tudo conforme; 1 = alguma rota fora do esperado.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const BASE = arg('--base', process.env.ONTABS_BASE || 'http://127.0.0.1:3000').replace(/\/$/, '');
const OUT = path.resolve(arg('--out', 'artifacts/e2e/d011_routes'));
const CHROME = arg('--chrome', process.env.ONTABS_E2E_CHROME || process.env.CHROME_PATH || '');
fs.mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');

// Rotas de src/App.tsx (src/components/__tests__/routeCoverageList.test.ts confere que esta lista acompanha o App)
const ROUTES = [
  { path: '/', auth: 'public', identity: /OnTabs|tablatura|música/i },
  { path: '/login', auth: 'public', identity: /Entrar|Login/i },
  { path: '/register', auth: 'public', identity: /Criar|Cadastr|Conta|Comece/i },
  { path: '/planos', auth: 'public', identity: /Plano/i },
  { path: '/converter', auth: 'protected', identity: /Convert/i },
  { path: '/app/importar', auth: 'protected', identity: /Convert/i },
  { path: '/play', auth: 'protected', identity: /Play/i },
  { path: '/play/song_demo_progressao_c_g_am_f', auth: 'protected', identity: /Progress|Play/i },
  { path: '/library', auth: 'protected', identity: /Biblioteca/i },
  { path: '/app/biblioteca', auth: 'protected', identity: /Biblioteca/i },
  { path: '/setlists', auth: 'protected', identity: /Repert/i },
  { path: '/app/setlists', auth: 'protected', identity: /Repert/i },
  { path: '/tab/tab_demo_progressao_c_g_am_f', auth: 'protected', identity: /Progress/i, expectFretboard: true },
  { path: '/app/tab/tab_demo_baixo_i_v_vi_iv', auth: 'protected', identity: /baixo/i, expectFretboard: true },
  { path: '/settings', auth: 'protected', identity: /Configura/i },
  { path: '/configuracoes', auth: 'protected', identity: /Configura/i },
  { path: '/rota-que-nao-existe', auth: 'public', identity: /não encontrada|404/i },
];

const launch = { headless: true };
if (CHROME) launch.executablePath = CHROME; else if (fs.existsSync('/usr/bin/google-chrome')) launch.executablePath = '/usr/bin/google-chrome'; else if (process.platform === 'win32') launch.channel = 'msedge';
const browser = await chromium.launch(launch);
const results = [];

async function visit(ctx, who) {
  const page = await ctx.newPage();
  for (const r of ROUTES) {
    const errors = []; const fiveXX = [];
    const onErr = (e) => errors.push(e.message);
    const onResp = (res) => { if (res.status() >= 500) fiveXX.push(`${res.status()} ${res.url().slice(BASE.length)}`); };
    page.on('pageerror', onErr); page.on('response', onResp);
    await page.goto(BASE + r.path, { waitUntil: 'networkidle' }).catch((e) => errors.push('goto: ' + e.message));
    await page.waitForTimeout(r.expectFretboard ? 1200 : 300);
    const finalPath = page.url().slice(BASE.length);
    const text = ((await page.locator('h1, h2').allTextContents().catch(() => [])).join(' | ') + ' ' + (await page.title())).slice(0, 200);
    const highway = await page.locator('.otp-highway').count();
    const fretboard = await page.locator('[data-testid=fretboard]').count();
    const blocked = finalPath.startsWith('/login');
    let expected; let ok;
    if (who === 'anon' && r.auth === 'protected') { expected = 'redirect /login'; ok = blocked && finalPath.includes('next='); }
    else if (who === 'demo' && (r.path === '/login' || r.path === '/register')) { expected = 'logged-in user goes to /library'; ok = finalPath.startsWith('/library'); }
    else { expected = 'page opens'; ok = (r.auth === 'public' || !blocked) && r.identity.test(text); }
    if (who === 'demo' && r.expectFretboard) ok = ok && fretboard > 0;
    ok = ok && errors.length === 0 && fiveXX.length === 0 && highway === 0;
    const shotName = `${who}${r.path.replace(/[^a-z0-9]+/gi, '_')}.png`;
    await page.screenshot({ path: path.join(OUT, shotName) }).catch(() => {});
    results.push({ who, route: r.path, auth: r.auth, expected, finalPath, identity: text.trim(), fretboard, highwayLanes: highway, jsErrors: errors, serverErrors: fiveXX, status: ok ? 'PASS' : 'FAIL', screenshot: shotName });
    console.log(`${ok ? 'PASS' : 'FAIL'} [${who}] ${r.path} → ${finalPath}${fretboard ? ' (braço)' : ''}`);
    page.off('pageerror', onErr); page.off('response', onResp);
  }
  await page.close();
}

const anon = await browser.newContext();
await visit(anon, 'anon');
await anon.close();

const demo = await browser.newContext();
const lp = await demo.newPage();
await lp.goto(BASE + '/login', { waitUntil: 'networkidle' });
await lp.click('[data-testid=fill-demo-account]');
await lp.click('button[type=submit]');
await lp.waitForURL(/\/library/, { timeout: 15000 });
await lp.close();
await visit(demo, 'demo');
await demo.close();
await browser.close();

const failed = results.filter((r) => r.status !== 'PASS');
fs.writeFileSync(path.join(OUT, 'route_coverage.json'), JSON.stringify({ base: BASE, at: new Date().toISOString(), total: results.length, failed: failed.length, results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} verificações de rota conformes`);
process.exit(failed.length ? 1 : 0);
