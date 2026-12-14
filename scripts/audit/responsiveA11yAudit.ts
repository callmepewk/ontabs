// scripts/audit/responsiveA11yAudit.ts — camada 03 (Frontend e UX): responsividade e acessibilidade, em Chrome real.
// Para cada tela × largura: rolagem horizontal da página, elementos visíveis que vazam da tela (fora de contêineres
// com rolagem própria), alvos de toque < 24 px no celular e violações axe-core (WCAG 2.1 A/AA).
// Uso: ONTABS_URL=http://127.0.0.1:3001 npx tsx scripts/audit/responsiveA11yAudit.ts <pasta de saída>
import { chromium, type Page } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const BASE = process.env.ONTABS_URL ?? 'http://127.0.0.1:3001';
const OUT = path.resolve(process.argv[2] ?? 'docs/engineering/evidence/responsive-a11y');
fs.mkdirSync(OUT, { recursive: true });
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const VIEWPORTS = [{ name: 'mobile', width: 360, height: 740 }, { name: 'tablet', width: 768, height: 1024 }, { name: 'desktop', width: 1280, height: 900 }];

async function measure(page: Page, mobile: boolean) {
  return page.evaluate((isMobile) => {
    const vw = document.documentElement.clientWidth;
    const scrollsX = (el: Element | null) => {
      for (let e = el; e && e !== document.body; e = e.parentElement) {
        const ox = getComputedStyle(e).overflowX;
        if ((ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') && e.scrollWidth > e.clientWidth + 1) return true;
      }
      return false;
    };
    const label = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.getAttribute('data-testid') ? `[data-testid=${e.getAttribute('data-testid')}]` : ''} "${(e.textContent || '').trim().slice(0, 40)}"`;
    const offenders: string[] = [];
    for (const e of Array.from(document.body.querySelectorAll('*'))) {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none' || cs.position === 'fixed') continue;
      if (r.right > vw + 2 && !scrollsX(e.parentElement)) {
        // registra só o elemento mais externo que vaza
        if (!e.parentElement || e.parentElement.getBoundingClientRect().right <= vw + 2 || scrollsX(e.parentElement.parentElement)) offenders.push(`${label(e)} right=${Math.round(r.right)}`);
      }
    }
    // Controles interativos recortados por um ancestral com overflow oculto ficam inalcançáveis (não rolam)
    const clipped: string[] = [];
    for (const e of Array.from(document.querySelectorAll('button, a[href], input, select'))) {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === 'hidden' || cs.overflowX === 'clip') {
          const ar = a.getBoundingClientRect();
          if (r.left >= ar.right - 1 || r.right > ar.right + 2) { clipped.push(label(e)); }
          break;
        }
      }
    }
    let smallTargets = 0;
    const smallSamples: string[] = [];
    if (isMobile) {
      for (const e of Array.from(document.querySelectorAll('button, a[href], input, select, [role=button]'))) {
        const r = e.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24)) { smallTargets++; if (smallSamples.length < 5) smallSamples.push(label(e)); }
      }
    }
    return { vw, pageOverflowX: document.documentElement.scrollWidth - vw, offenders: offenders.slice(0, 8), offenderCount: offenders.length, clippedControls: clipped.slice(0, 8), clippedCount: clipped.length, smallTargets, smallSamples };
  }, mobile);
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const setup = await browser.newPage();
  await setup.goto(`${BASE}/`);
  const reg = await setup.evaluate(async () => (await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `audit.${Date.now()}@example.com`, password: 'Senha-forte-123' }) })).json());
  const conv = await setup.evaluate(async (t) => (await fetch('/api/music/convert', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Auditoria', artist: 'OnTabs', instrument: 'guitar', durationSeconds: 8, bpm: 100, notes: [0.5, 1, 1.5, 2, 2.5, 3].map((t, i) => ({ timestamp: t, midi: 52 + i * 2, duration: 0.4 })) }) })).json());
  // RT-06: a sessão é o cookie HttpOnly emitido no cadastro; é copiado para os contextos das rotas autenticadas
  const sessionCookies = (await setup.context().cookies()).filter((c) => c.name === 'ontabs_session' || c.name === 'ontabs_csrf');
  if (!reg.user || sessionCookies.length < 2) throw new Error('cadastro da auditoria não emitiu a sessão');
  await setup.close();
  const routes: { path: string; auth: boolean }[] = [
    { path: '/', auth: false }, { path: '/login', auth: false }, { path: '/register', auth: false }, { path: '/planos', auth: false },
    { path: '/converter', auth: true }, { path: '/library', auth: true }, { path: '/setlists', auth: true }, { path: '/settings', auth: true },
    { path: `/tab/${conv.tab.id}`, auth: true }, { path: `/play/${conv.song.id}`, auth: true },
  ];
  const results: any[] = [];
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.name === 'mobile', hasTouch: vp.name !== 'desktop', bypassCSP: true }); // só para injetar o axe; a CSP do app não muda
    // o tsx/esbuild injeta __name() nas funções serializadas para o navegador
    await ctx.addInitScript('window.__name = (f) => f;');
    for (const r of routes) {
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
      await page.goto(`${BASE}/`);
      await ctx.clearCookies();
      if (r.auth) await ctx.addCookies(sessionCookies);
      await page.goto(`${BASE}${r.path}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      const m = await measure(page, vp.name === 'mobile');
      await page.addScriptTag({ content: AXE });
      const axe = await page.evaluate(async () => {
        const res = await (window as any).axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return res.violations.map((v: any) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(' ') }));
      });
      const slug = r.path.split('/')[1] || 'home';
      if (vp.name === 'mobile') await page.screenshot({ path: path.join(OUT, `${vp.name}_${slug}.png`), fullPage: true });
      results.push({ viewport: vp.name, route: r.path.replace(/\/[^/]*_\w{6,}$/, '/:id'), ...m, axe, errors });
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
  const summary = {
    at: new Date().toISOString(), base: BASE,
    pagesWithHorizontalScroll: results.filter((x) => x.pageOverflowX > 2).map((x) => `${x.viewport} ${x.route} (+${x.pageOverflowX}px)`),
    pagesWithOffenders: results.filter((x) => x.offenderCount > 0).map((x) => `${x.viewport} ${x.route}: ${x.offenderCount}`),
    axeSeriousOrCritical: results.flatMap((x) => x.axe.filter((v: any) => v.impact === 'serious' || v.impact === 'critical').map((v: any) => `${x.viewport} ${x.route}: ${v.id} (${v.nodes})`)),
    clippedControls: results.filter((x) => x.clippedCount > 0).map((x) => `${x.viewport} ${x.route}: ${x.clippedControls.join(', ')}`),
    pageErrors: results.flatMap((x) => x.errors.map((e: string) => `${x.viewport} ${x.route}: ${e}`)),
  };
  fs.writeFileSync(path.join(OUT, 'responsive_a11y_report.json'), JSON.stringify({ summary, results }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  const ok = summary.pagesWithHorizontalScroll.length === 0 && summary.clippedControls.length === 0 && summary.axeSeriousOrCritical.length === 0 && summary.pageErrors.length === 0;
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
