import { describe, it, expect, beforeAll } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Database } from '../db';
import { dispatchApiRequest } from '../routes';
import { LocalNeuralStemSeparationProvider } from '../../engine/stemSeparation';
import { authHeaders } from './helpers/sessionAuth';

async function callApi(
  db: Database,
  method: string,
  urlPath: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.OutgoingHttpHeaders; json: any }> {
  const rawBody = body !== undefined ? JSON.stringify(body) : '';
  const req = new (class extends (await import('node:stream')).Readable {
    _read() {
      if (rawBody) this.push(rawBody);
      this.push(null);
    }
  })() as unknown as http.IncomingMessage;
  req.method = method;
  req.url = urlPath;
  // como no Node real, nomes de cabeçalho chegam em minúsculas
  req.headers = { host: 'localhost', ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])) };

  let status = 200;
  let resHeaders: http.OutgoingHttpHeaders = {};
  const chunks: Buffer[] = [];
  const pending: http.OutgoingHttpHeaders = {};
  const res = {
    headersSent: false,
    writableEnded: false,
    setHeader(name: string, value: any) { pending[name.toLowerCase()] = value; return this; },
    once() { return this; },
    writeHead(code: number, hdrs: http.OutgoingHttpHeaders) {
      status = code;
      resHeaders = { ...pending, ...(hdrs || {}) };
      return this;
    },
    end(chunk?: any) {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      (this as any)._resolve?.();
    },
  } as unknown as http.ServerResponse;

  await new Promise<void>((resolve) => {
    (res as any)._resolve = resolve;
    dispatchApiRequest(req, res, db);
  });

  const text = Buffer.concat(chunks).toString('utf8');
  const json = text ? JSON.parse(text) : null;
  // RT-06: sessão vinda do Set-Cookie (o corpo real não traz mais o segredo)
  const setCookie = ([] as string[]).concat((resHeaders['set-cookie'] as string[] | string | undefined) ?? []);
  const tok = /ontabs_session=([a-f0-9]{64})/.exec(setCookie.join(';'));
  const csrf = /ontabs_csrf=([a-f0-9]{64})/.exec(setCookie.join(';'));
  if (json && tok && csrf) json.token = { cookie: `ontabs_session=${tok[1]}; ontabs_csrf=${csrf[1]}`, csrf: csrf[1] };
  return { status, headers: resHeaders, json };
}

describe('Phase 7 Security Hardening & Isolation', () => {
  let db: Database;

  beforeAll(() => {
    const tmpFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-sec-')), 'store.json');
    db = new Database(tmpFile);
  });

  it('prevents @ontabs.com public registration from escalating to owner role', async () => {
    const res = await callApi(db, 'POST', '/api/auth/register', {
      email: 'attacker@ontabs.com',
      password: 'Password123!',
      name: 'Attacker',
    });
    expect(res.status).toBe(201);
    expect(res.json.user.role).toBe('user');
  });

  it('includes security headers on JSON responses', async () => {
    const res = await callApi(db, 'GET', '/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['X-Content-Type-Options'] ?? res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['X-Frame-Options'] ?? res.headers['x-frame-options']).toBe('DENY');
    const csp = String(res.headers['Content-Security-Policy'] ?? res.headers['content-security-policy'] ?? '');
    expect(csp).toContain("default-src 'self'");
  });

  it('blocks IDOR on GET /api/setlists/:id between accounts; anonymous (any X-Visitor-Id) gets 401', async () => {
    // Diretiva 011: antes o isolamento era entre "visitantes"; agora sem conta não há setlist (401)
    expect((await callApi(db, 'POST', '/api/setlists', { name: 'x' }, { 'x-visitor-id': 'visitor_alice_123' })).status).toBe(401);
    const alice = await callApi(db, 'POST', '/api/auth/register', { email: 'alice.sl@example.com', password: 'Password123!', name: 'Alice' });
    const bob = await callApi(db, 'POST', '/api/auth/register', { email: 'bob.sl@example.com', password: 'Password123!', name: 'Bob' });
    const created = await callApi(db, 'POST', '/api/setlists', { name: 'Private Setlist' }, { ...authHeaders(alice.json.token) });
    expect(created.status).toBe(201);
    const bobRead = await callApi(db, 'GET', `/api/setlists/${created.json.id}`, undefined, { ...authHeaders(bob.json.token) });
    expect(bobRead.status).toBe(403);
    expect((await callApi(db, 'GET', `/api/setlists/${created.json.id}`, undefined, {})).status).toBe(401);
  });

  it('blocks IDOR overwrite of another user\'s (or catalog) tablature on POST /api/tabs', async () => {
    const alice = await callApi(db, 'POST', '/api/auth/register', { email: 'alice.tabs@example.com', password: 'Password123!', name: 'Alice' });
    const bob = await callApi(db, 'POST', '/api/auth/register', { email: 'bob.tabs@example.com', password: 'Password123!', name: 'Bob' });
    const aliceAuth = { ...authHeaders(alice.json.token) };
    const bobAuth = { ...authHeaders(bob.json.token) };
    const tab = { id: 'tab_idor_probe', title: 'Alice Tab', artist: 'A', instrument: 'guitar', tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], bpm: 100, durationSeconds: 10, difficulty: 'easy', sections: [], notes: [], createdAt: '', updatedAt: '', source: 'manual' };
    const created = await callApi(db, 'POST', '/api/tabs', tab, aliceAuth);
    expect(created.status).toBe(200);

    const hijack = await callApi(db, 'POST', '/api/tabs', { ...tab, title: 'pwned' }, bobAuth);
    expect(hijack.status).toBe(403);
    const after = await callApi(db, 'GET', '/api/tabs/tab_idor_probe', undefined, aliceAuth);
    expect(after.json.title).toBe('Alice Tab');

    // o dono continua podendo atualizar
    const own = await callApi(db, 'POST', '/api/tabs', { ...tab, title: 'Alice v2' }, aliceAuth);
    expect(own.status).toBe(200);
  });

  it('rejects missing audio file before invoking Python neural worker', async () => {
    const provider = new LocalNeuralStemSeparationProvider();
    const res = await provider.separateStems('Z:/nonexistent/traversal/../../evil.wav');
    expect(res.status).toBe('FAIL');
  });
});
