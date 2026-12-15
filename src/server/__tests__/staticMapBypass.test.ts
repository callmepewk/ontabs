// RT-04 (Red Team D008): no Windows, "x.js.map." e "x.js.map::$DATA" abrem o mesmo arquivo que "x.js.map".
// Aqui um dist/ de mentira numa pasta temporária: nenhuma variante pode devolver o mapa.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Database } from '../db';
import { dispatchApiRequest } from '../routes';

const MAP_MARK = 'CONTEUDO_SECRETO_DO_MAPA';
let server: http.Server;
let base = '';
let prevCwd = '';
let dir = '';

describe('RT-04 · mapas de código-fonte não escapam por variantes de caminho', () => {
  beforeAll(async () => {
    prevCwd = process.cwd();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-test-static-'));
    fs.mkdirSync(path.join(dir, 'dist', 'assets'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'dist', 'index.html'), '<!doctype html><title>spa</title>');
    fs.writeFileSync(path.join(dir, 'dist', 'assets', 'app.js'), 'console.log(1)');
    fs.writeFileSync(path.join(dir, 'dist', 'assets', 'app.js.map'), MAP_MARK);
    process.chdir(dir);
    const db = new Database(path.join(dir, 'db.json'));
    server = http.createServer((req, res) => { void dispatchApiRequest(req, res, db); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    process.chdir(prevCwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('arquivo normal continua servido', async () => {
    const r = await fetch(`${base}/assets/app.js`);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('console.log(1)');
  });

  for (const v of ['/assets/app.js.map', '/assets/app.js.MAP', '/assets/app.js.map.', '/assets/app.js.map%2e', '/assets/app.js.map::$DATA',
    '/assets/app.js.map%3A%3A%24DATA', '/assets/app.js.map%20', '/assets/app.js%2emap', '/assets/app.js.map/', '/assets//app.js.map']) {
    it(`não devolve o mapa: ${v}`, async () => {
      const r = await fetch(`${base}${v}`);
      expect(await r.text()).not.toContain(MAP_MARK);
      // no Windows essas formas abririam o arquivo do mapa: a recusa precisa vir antes de qualquer leitura de disco
      expect(r.status).toBe(404);
    });
  }
});
