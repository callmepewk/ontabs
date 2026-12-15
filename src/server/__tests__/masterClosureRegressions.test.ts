// Diretiva Mestre (ONTABS-MASTER-EVOLUTIONARY-CLOSURE-2026-12-14): regressões dos defeitos achados na
// validação nativa do Windows (2026-12-11) e na reconciliação dos limites de upload.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import crypto from 'node:crypto';
import { Database } from '../db';
import { dispatchApiRequest, uploadsRootDir, parseRequestBody, registrationMode, CONVERT_MAX_BODY_BYTES, MAX_CONCURRENT_LARGE_BODIES, largeBodiesInFlightNow } from '../routes';
import { describeHttpFailure } from '../../services/conversionService';
import { authHeaders, sessionFromHeaders, type TestSession } from './helpers/sessionAuth';
import os from 'node:os';

const DB_PATH = path.join(os.tmpdir(), `ontabs-test-master-closure-${process.pid}-${Date.now()}.json`);
let server: http.Server;
let PORT = 0;
let mdb: Database;
// Diretiva 011: as APIs do produto exigem sessão; os testes de transporte (413/503/UTF-8) rodam autenticados
let AUTH_HDRS = '';

/** Envia um POST bruto em pedaços, como um cliente real, e devolve o que chegou e se a escrita falhou. */
function rawPost(pathname: string, totalBytes: number, declareLength = true): Promise<{ status: number | null; writeError: string | null; raw: string }> {
  return new Promise((resolve) => {
    const sock = net.connect(PORT, '127.0.0.1');
    let raw = '';
    let writeError: string | null = null;
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      const m = /^HTTP\/1\.1 (\d{3})/.exec(raw);
      resolve({ status: m ? Number(m[1]) : null, writeError, raw });
    };
    sock.on('data', (d) => { raw += d.toString('latin1'); });
    sock.on('error', (e: NodeJS.ErrnoException) => { writeError = e.code || e.message; });
    sock.on('close', done);
    sock.setTimeout(20_000, () => { writeError = writeError ?? 'TIMEOUT'; sock.destroy(); });
    const head = `POST ${pathname} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\nContent-Type: application/json\r\n${AUTH_HDRS}`
      + (declareLength ? `Content-Length: ${totalBytes}\r\n` : 'Transfer-Encoding: chunked\r\n') + '\r\n';
    sock.write(head);
    const piece = Buffer.alloc(256 * 1024, 0x61);
    let sent = 0;
    const pump = () => {
      while (sent < totalBytes) {
        const n = Math.min(piece.length, totalBytes - sent);
        const buf = declareLength ? piece.subarray(0, n) : Buffer.concat([Buffer.from(n.toString(16) + '\r\n'), piece.subarray(0, n), Buffer.from('\r\n')]);
        sent += n;
        if (!sock.write(buf)) { sock.once('drain', pump); return; }
      }
      if (!declareLength) sock.write('0\r\n\r\n');
    };
    pump();
  });
}

describe('Diretiva Mestre — regressões da validação nativa', () => {
  beforeAll(async () => {
    if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
    const db = new Database(DB_PATH);
    mdb = db;
    server = http.createServer((req, res) => { void dispatchApiRequest(req, res, db); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => { PORT = (server.address() as net.AddressInfo).port; r(); }));
    const reg = await fetch(`http://127.0.0.1:${PORT}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `transport.${Date.now()}@example.com`, password: 'Senha-forte-123' }) });
    const sess = sessionFromHeaders(reg.headers)!;
    AUTH_HDRS = `Cookie: ${sess.cookie}\r\nX-CSRF-Token: ${sess.csrf}\r\n`;
  });
  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
  });

  it('M-01 · corpo grande demais (Content-Length declarado): o cliente termina de enviar sem erro e recebe 413', async () => {
    const r = await rawPost('/api/setlists', 12 * 1024 * 1024, true);
    expect(r.writeError).toBeNull();
    expect(r.status).toBe(413);
    expect(r.raw).toMatch(/limite|grande demais/i);
  });

  it('M-01b · corpo grande demais sem Content-Length (chunked): idem, sem RST no meio do envio', async () => {
    const r = await rawPost('/api/setlists', 12 * 1024 * 1024, false);
    expect(r.writeError).toBeNull();
    expect(r.status).toBe(413);
  });

  it('M-02 · a conversão aceita corpo acima de 10 MB (áudio de até 30 MB em base64), as demais rotas não', async () => {
    expect(CONVERT_MAX_BODY_BYTES).toBeGreaterThanOrEqual(Math.ceil((30 * 1024 * 1024 * 4) / 3) + 1024 * 1024);
    // 12 MB de lixo: a conversão deve PROCESSAR (e recusar o conteúdo com 400), não barrar pelo tamanho
    const convert = await rawPost('/api/music/convert', 12 * 1024 * 1024, true);
    expect(convert.writeError).toBeNull();
    expect(convert.status).not.toBe(413);
    const other = await rawPost('/api/setlists', 12 * 1024 * 1024, true);
    expect(other.status).toBe(413);
  });

  it('M-03 · caractere UTF-8 partido entre dois pedaços do corpo chega íntegro', async () => {
    const json = Buffer.from(JSON.stringify({ name: 'Canção do Avião' }), 'utf8');
    const cut = json.indexOf(Buffer.from('ç')) + 1; // parte o "ç" (0xC3 0xA7) ao meio
    const fake = Readable.from([json.subarray(0, cut), json.subarray(cut)]) as unknown as http.IncomingMessage;
    const parsed = await parseRequestBody(fake);
    expect(parsed.name).toBe('Canção do Avião');
  });

  it('M-04 · CSP sem \'unsafe-inline\' em script-src, com frame-ancestors, object-src e base-uri', async () => {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/health`);
    const csp = res.headers.get('content-security-policy') ?? '';
    const scriptSrc = /script-src([^;]*)/.exec(csp)?.[1] ?? '';
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
  });

  it('M-05 · mapas de código-fonte nunca são servidos, e o build não os referencia', async () => {
    const res = await fetch(`http://127.0.0.1:${PORT}/assets/index-qualquer.js.map`);
    expect(res.status).toBe(404);
    const vite = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(vite).toMatch(/sourcemap:\s*'hidden'/);
  });

  it('M-11 · envios grandes simultâneos acima do limite recebem 503 + Retry-After (sem RST) e a vaga é liberada', async () => {
    expect(MAX_CONCURRENT_LARGE_BODIES).toBe(2);
    // Dois envios grandes que ficam "pendurados" (cabeçalho de 5 MB, corpo enviado devagar) ocupam as vagas
    const holders = [0, 1].map(() => {
      const sock = net.connect(PORT, '127.0.0.1');
      sock.on('error', () => {});
      sock.write(`POST /api/music/convert HTTP/1.1\r\nHost: x\r\nConnection: close\r\nContent-Type: application/json\r\n${AUTH_HDRS}Content-Length: ${5 * 1024 * 1024}\r\n\r\n`);
      sock.write('{"title":"');
      return sock;
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(largeBodiesInFlightNow()).toBe(2);
    const third = await rawPost('/api/music/convert', 3 * 1024 * 1024, true);
    expect(third.writeError).toBeNull();
    expect(third.status).toBe(503);
    expect(third.raw).toMatch(/Retry-After: 5/i);
    holders.forEach((h) => h.destroy());
    await new Promise((r) => setTimeout(r, 300));
    expect(largeBodiesInFlightNow()).toBe(0);
    const after = await rawPost('/api/music/convert', 3 * 1024 * 1024, true);
    expect(after.status).not.toBe(503);
  });

  it('M-12 · falhas HTTP sem JSON viram mensagens em português', () => {
    expect(describeHttpFailure(503)).toMatch(/ocupado/);
    expect(describeHttpFailure(502)).toMatch(/não respondeu/);
    expect(describeHttpFailure(413)).toMatch(/30 MB/);
  });

  it('M-13 · modo de cadastro: invite exige o código; closed recusa; invite sem código configurado fecha', async () => {
    expect(registrationMode({})).toBe('open');
    expect(registrationMode({ ONTABS_REGISTRATION_MODE: 'invite' })).toBe('closed');
    expect(registrationMode({ ONTABS_REGISTRATION_MODE: 'invite', ONTABS_INVITE_CODE: 'curto' })).toBe('closed');
    const reg = (body: object) => fetch(`http://127.0.0.1:${PORT}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const prev = { m: process.env.ONTABS_REGISTRATION_MODE, c: process.env.ONTABS_INVITE_CODE };
    try {
      process.env.ONTABS_REGISTRATION_MODE = 'invite';
      process.env.ONTABS_INVITE_CODE = 'convite-de-teste-123';
      const mode = await (await fetch(`http://127.0.0.1:${PORT}/api/auth/registration-mode`)).json();
      expect(mode.mode).toBe('invite');
      expect((await reg({ email: `sem.${Date.now()}@example.com`, password: 'Senha-forte-123' })).status).toBe(403);
      expect((await reg({ email: `errado.${Date.now()}@example.com`, password: 'Senha-forte-123', inviteCode: 'chute-qualquer' })).status).toBe(403);
      expect((await reg({ email: `ok.${Date.now()}@example.com`, password: 'Senha-forte-123', inviteCode: 'convite-de-teste-123' })).status).toBe(201);
      process.env.ONTABS_REGISTRATION_MODE = 'closed';
      expect((await reg({ email: `fechado.${Date.now()}@example.com`, password: 'Senha-forte-123', inviteCode: 'convite-de-teste-123' })).status).toBe(403);
    } finally {
      if (prev.m === undefined) delete process.env.ONTABS_REGISTRATION_MODE; else process.env.ONTABS_REGISTRATION_MODE = prev.m;
      if (prev.c === undefined) delete process.env.ONTABS_INVITE_CODE; else process.env.ONTABS_INVITE_CODE = prev.c;
    }
  });

  it('M-14 · apagar a música apaga o áudio enviado (V-03: antes o arquivo ficava no disco para sempre)', async () => {
    const api = async (method: string, p: string, body?: unknown, token?: TestSession | null) => {
      const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method, headers: { 'Content-Type': 'application/json', ...authHeaders(token) }, body: body ? JSON.stringify(body) : undefined });
      const json = await r.json().catch(() => null);
      const session = sessionFromHeaders(r.headers);
      if (session && json) json.token = session; // RT-06: sessão vinda do Set-Cookie
      return { status: r.status, json };
    };
    const reg = await api('POST', '/api/auth/register', { email: `del.${Date.now()}@example.com`, password: 'Senha-forte-123' });
    const pcm = Buffer.alloc(8000);
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(8000, 24); h.writeUInt32LE(16000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
    const conv = await api('POST', '/api/music/convert', { title: 'Apagar', instrument: 'guitar', mediaBase64: Buffer.concat([h, pcm]).toString('base64'), mediaFilename: 'a.wav', notes: [{ timestamp: 0.1, midi: 60, duration: 0.2 }] }, reg.json.token);
    expect(conv.status).toBe(200);
    const audioDir = path.join(uploadsRootDir(), 'audio');
    const songId = conv.json.song.id as string;
    expect(fs.readdirSync(audioDir).some((f) => f.startsWith(songId))).toBe(true);
    const del = await api('DELETE', `/api/songs/${songId}`, undefined, reg.json.token);
    expect(del.status).toBe(200);
    expect(fs.readdirSync(audioDir).some((f) => f.startsWith(songId))).toBe(false);
  });

  it('M-15 · conversão de baixo grava a afinação do baixo, coerente com corda e casa (V-05)', async () => {
    const reg = await fetch(`http://127.0.0.1:${PORT}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `bass.${Date.now()}@example.com`, password: 'Senha-forte-123' }) });
    const r = await fetch(`http://127.0.0.1:${PORT}/api/music/convert`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders(sessionFromHeaders(reg.headers)) },
      body: JSON.stringify({ title: 'Baixo', instrument: 'bass', durationSeconds: 5, bpm: 100, notes: [{ timestamp: 0.5, midi: 28, duration: 0.5 }] }) });
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.song.tuning).toEqual(['E1', 'A1', 'D2', 'G2']);
    expect(j.tab.tuning ?? j.song.tuning).toEqual(['E1', 'A1', 'D2', 'G2']);
    expect(j.tab.notes[0]).toMatchObject({ stringNumber: 4, fret: 0 });
  });

  it('M-16 (D011) · sem conta não há conversão nem dados de visitante: 401 em todas as APIs do produto', async () => {
    // Antes (V-07): visitante convertia e o conteúdo migrava no cadastro. A Diretiva 011 encerrou o modo visitante.
    const base = `http://127.0.0.1:${PORT}`;
    const vis = `vis_${crypto.randomUUID()}`;
    const conv = await fetch(`${base}/api/music/convert`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': vis },
      body: JSON.stringify({ title: 'Sem conta', instrument: 'guitar', durationSeconds: 5, bpm: 100, notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }) });
    expect(conv.status).toBe(401);
    for (const p of ['/api/songs', '/api/setlists', '/api/practice', '/api/tabs/qualquer', '/api/media/audio/qualquer', '/api/account/export']) {
      expect((await fetch(`${base}${p}`, { headers: { 'X-Visitor-Id': vis } })).status).toBe(401);
    }
  });

  it('M-17 · senha errada numa conta suspensa recebe a mesma resposta de qualquer senha errada (V-09)', async () => {
    const base = `http://127.0.0.1:${PORT}`;
    const email = `susp.${Date.now()}@example.com`;
    const reg = await (await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Senha-forte-123' }) })).json();
    mdb.updateUser(reg.user.id, { status: 'suspended' } as never);
    const login = (password: string) => fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const wrong = await login('senha-errada-1');
    expect(wrong.status).toBe(401);
    expect((await wrong.json()).error).toBe('Credenciais inválidas.');
    expect((await login('Senha-forte-123')).status).toBe(403);
  });

  it('M-18 · tab importada sem música ganha uma música própria: aparece na biblioteca e abre no Play (V-06)', async () => {
    const base = `http://127.0.0.1:${PORT}`;
    const regRes = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `imp.${Date.now()}@example.com`, password: 'Senha-forte-123' }) });
    const reg = { ...(await regRes.json()), token: sessionFromHeaders(regRes.headers) };
    const auth = { 'Content-Type': 'application/json', ...authHeaders(reg.token) };
    const tabId = `tab_midi_${Date.now()}`;
    const saved = await (await fetch(`${base}/api/tabs`, { method: 'POST', headers: auth, body: JSON.stringify({ id: tabId, title: 'Importada MIDI', artist: 'Arquivo', instrument: 'bass', bpm: 90,
      notes: [{ timestamp: 0, midi: 28, stringNumber: 4, fret: 0, duration: 1 }] }) })).json();
    expect(saved.songId).toMatch(/^song_/);
    const song = await (await fetch(`${base}/api/songs/${saved.songId}`, { headers: auth })).json();
    expect(song.tabId ?? song.song?.tabId).toBe(tabId);
    const list = await (await fetch(`${base}/api/songs?page=1&pageSize=50`, { headers: auth })).json();
    expect(list.items.some((x: { id: string }) => x.id === saved.songId)).toBe(true);
  });
});

