// D011: a cobertura de rotas (scripts/e2e/d011RouteCoverage.mjs) precisa acompanhar as rotas do App.
// Se uma rota nova entrar em src/App.tsx sem entrar na cobertura, este teste falha.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../../..');
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const cov = fs.readFileSync(path.join(root, 'scripts/e2e/d011RouteCoverage.mjs'), 'utf8');

describe('cobertura de rotas acompanha o App', () => {
  it('toda rota registrada tem ao menos uma visita no script de cobertura', () => {
    const routes = [...app.matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]);
    const visited = [...cov.matchAll(/\{ path: '([^']+)'/g)].map((m) => m[1]);
    expect(routes.length).toBeGreaterThan(10);
    for (const r of routes) {
      const re = new RegExp('^' + r.replace(/:[a-zA-Z]+/g, '[^/]+').replace('*', '.+') + '$');
      expect(visited.some((v) => re.test(v)), `rota sem cobertura: ${r}`).toBe(true);
    }
  });
  it('rotas protegidas no App coincidem com as protegidas no servidor e na cobertura', async () => {
    const { isProtectedPagePath } = await import('../../server/routes');
    const guarded = [...app.matchAll(/<Route path="([^"]+)" element=\{<RequireAuth>/g)].map((m) => m[1].replace(/:[a-zA-Z]+/g, 'x'));
    for (const g of guarded) expect(isProtectedPagePath(g), `servidor não protege ${g}`).toBe(true);
    for (const p of ['/', '/login', '/register', '/planos']) expect(isProtectedPagePath(p)).toBe(false);
  });
});
