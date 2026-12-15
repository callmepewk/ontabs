// Diretiva 007 — rodada adversarial: regressões dos achados RT-01, RT-03, RT-04 e RT-05.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Database } from '../db';
import { dispatchApiRequest } from '../routes';
import { resolveClientAddress } from '../requestGuards';
import os from 'node:os';

// Porta 0: o sistema escolhe uma porta livre. Portas fixas colidiam entre arquivos que o Vitest roda em paralelo (EADDRINUSE na validação nativa do Windows, 2026-12-11).
let PORT = 0;
let BASE = '';
const DB_PATH = path.join(os.tmpdir(), `ontabs-test-redteam-007-${process.pid}-${Date.now()}.json`);
const DIST = path.resolve(process.cwd(), 'dist');
const ROOT = process.cwd();

describe('RT-03 · páginas e arquivos estáticos saem com cabeçalhos de segurança (antes: só a API)', () => {
  let server: http.Server;
  let createdDist = false;
  beforeAll(async () => {
    if (!fs.existsSync(path.join(DIST, 'index.html'))) {
      fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });
      fs.writeFileSync(path.join(DIST, 'index.html'), '<!doctype html><title>t</title>');
      fs.writeFileSync(path.join(DIST, 'assets', 'app.js'), 'void 0;');
      createdDist = true;
    }
    const db = new Database(DB_PATH);
    server = http.createServer((req, res) => { void dispatchApiRequest(req, res, db); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => { PORT = (server.address() as import('node:net').AddressInfo).port; BASE = `http://127.0.0.1:${PORT}`; r(); }));
  });
  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    fs.rmSync(DB_PATH, { force: true });
    if (createdDist) fs.rmSync(DIST, { recursive: true, force: true });
  });

  for (const p of ['/', '/library', '/tab/qualquer']) {
    it(`GET ${p} (SPA) tem CSP, X-Frame-Options e nosniff`, async () => {
      const res = await fetch(`${BASE}${p}`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    });
  }
  it('arquivo de assets também', async () => {
    const asset = fs.readdirSync(path.join(DIST, 'assets')).find((f) => f.endsWith('.js'))!;
    const res = await fetch(`${BASE}/assets/${asset}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toBeTruthy();
  });
});

describe('RT-01 (revisto na Diretiva Mestre §9) · duplo clique publica pelo túnel, mas nunca o servidor de desenvolvimento', () => {
  const ps = fs.readFileSync(path.join(ROOT, 'scripts', 'start_tunnel.ps1'), 'utf8');
  it('o túnel aponta para o backend (build de produção), nunca para o Vite (5173), e o Vite nem é iniciado', () => {
    expect(ps).toMatch(/'--url', "http:\/\/127\.0\.0\.1:\$Port"/);
    expect(ps).not.toMatch(/5173/);
    expect(ps).not.toMatch(/npm run dev/);
  });
  it('o túnel é o padrão; -LocalOnly é a exceção explícita', () => {
    expect(ps).toMatch(/\[switch\]\$LocalOnly/);
    expect(ps).not.toMatch(/\[switch\]\$Public/);
    const tunnelStart = ps.indexOf("@('tunnel', '--no-autoupdate'");
    expect(tunnelStart).toBeGreaterThan(0);
    expect(ps.lastIndexOf('if ($LocalOnly) {', tunnelStart)).toBeGreaterThan(0);
  });
  it('confiança de proxy restrita à máquina local, sem opt-in de hosts do Vite', () => {
    expect(ps).not.toMatch(/\$env:ONTABS_EXPOSE_DEV\s*=/);
    expect(ps).toMatch(/\$env:ONTABS_TRUSTED_PROXIES = '127\.0\.0\.1,::1'/);
  });
  it('processos filhos num Job Object com encerramento ao fechar (sem órfãos) e recusa de porta ocupada', () => {
    expect(ps).toMatch(/LimitFlags = 0x2000/);
    expect(ps).toMatch(/AssignProcessToJobObject/);
    expect(ps).toMatch(/já está em uso por/);
  });
  it('arquivo com BOM UTF-8 (o PowerShell 5.1 lê .ps1 sem BOM como ANSI e quebra strings com "—")', () => {
    const raw = fs.readFileSync(path.join(ROOT, 'scripts', 'start_tunnel.ps1'));
    expect([...raw.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });
});

describe('RT-05 · atrás do túnel, cada visitante tem o próprio limite (antes: todos dividiam o IP 127.0.0.1)', () => {
  it('com o proxy local confiável, o IP real do X-Forwarded-For é usado; sem a configuração, não', () => {
    const env = { ONTABS_TRUSTED_PROXIES: '127.0.0.1,::1' };
    expect(resolveClientAddress('127.0.0.1', '203.0.113.5', env)).toBe('203.0.113.5');
    expect(resolveClientAddress('::1', '198.51.100.9', env)).toBe('198.51.100.9');
    expect(resolveClientAddress('127.0.0.1', '203.0.113.5', {})).toBe('127.0.0.1');
  });
});

describe('RT-04 · dependência de produção vulnerável atualizada', () => {
  it('react-router ≥ 7.18.3 (antes 6.30.4: ReDoS alto + open redirect)', () => {
    const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', 'react-router', 'package.json'), 'utf8')).version as string;
    const [maj, min, pat] = v.split('.').map(Number);
    expect(maj > 7 || (maj === 7 && (min > 18 || (min === 18 && pat >= 3)))).toBe(true);
  });
});
