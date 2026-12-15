// Diretiva 008 — RT-06 (sessão por cookie HttpOnly + anti-CSRF), HD-07 (limite de músicas do plano) e
// HD-10 (cadastro por convite com o Quick Tunnel). Cada caso tenta QUEBRAR a propriedade, não só confirmá-la.
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Database, hashToken } from '../db';
import { dispatchApiRequest, registrationMode } from '../routes';
import { hashPassword, createSessionForUser } from '../auth';
import { isHttpsRequest, SESSION_ABSOLUTE_TTL_MS } from '../sessionCookies';
import { authHeaders, cookieOnly, sessionFromHeaders, sessionForUser } from './helpers/sessionAuth';

let server: http.Server;
let BASE = '';
let db: Database;
let dir = '';
const PASSWORD = 'Senha-forte-123';
const savedEnv = { ...process.env };

async function call(method: string, p: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json, headers: res.headers, session: sessionFromHeaders(res.headers) };
}

function seedUser(id: string, opts: { plan?: 'free' | 'pro'; trialExpired?: boolean; status?: string } = {}) {
  const now = new Date();
  const past = new Date(now.getTime() - 30 * 86400_000).toISOString();
  const { hash, salt } = hashPassword(PASSWORD);
  db.createUser({
    id, email: `${id}@example.com`, name: id, role: 'user', passwordHash: hash, salt, status: opts.status ?? 'active',
    trialStartedAt: opts.trialExpired ? past : now.toISOString(),
    trialEndsAt: opts.trialExpired ? past : new Date(now.getTime() + 7 * 86400_000).toISOString(),
    trialConsumed: true, subscriptionStatus: 'none', planCode: opts.plan ?? 'pro', analysesThisMonth: 0,
    createdAt: now.toISOString(), updatedAt: now.toISOString(),
  } as never);
}

const NOTES = [{ timestamp: 0.5, midi: 60, duration: 0.5 }];

describe('Diretiva 008 — sessão HttpOnly, CSRF, limite de músicas e convite', () => {
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-d008-'));
    process.env.ONTABS_UPLOADS_DIR = path.join(dir, 'uploads');
    db = new Database(path.join(dir, 'store.json'));
    server = http.createServer((req, res) => { void dispatchApiRequest(req, res, db); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    BASE = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    process.env = { ...savedEnv };
    fs.rmSync(dir, { recursive: true, force: true });
  });
  afterEach(() => {
    for (const k of ['ONTABS_PUBLIC_TUNNEL', 'ONTABS_REGISTRATION_MODE', 'ONTABS_INVITE_CODE', 'ONTABS_TRUSTED_PROXIES']) delete process.env[k];
  });

  it('S-01 · login entrega a sessão SÓ como cookie HttpOnly + SameSite=Strict; o corpo não traz o segredo', async () => {
    seedUser('usr_s01');
    const r = await call('POST', '/api/auth/login', { email: 'usr_s01@example.com', password: PASSWORD });
    expect(r.status).toBe(200);
    expect(r.json.token).toBeUndefined();
    expect(JSON.stringify(r.json)).not.toMatch(/ontabs_session/);
    const cookies = r.headers.getSetCookie();
    const sess = cookies.find((c) => c.startsWith('ontabs_session='))!;
    const csrf = cookies.find((c) => c.startsWith('ontabs_csrf='))!;
    expect(sess).toMatch(/HttpOnly/);
    expect(sess).toMatch(/SameSite=Strict/);
    expect(sess).toMatch(/Path=\//);
    expect(csrf).not.toMatch(/HttpOnly/); // a página precisa ler o anti-CSRF (não é o segredo da sessão)
    expect(r.json.csrfToken).toBe(r.session!.csrf);
    // o segredo da sessão é diferente do anti-CSRF e não fica em claro no banco
    const token = /ontabs_session=([a-f0-9]{64})/.exec(sess)![1];
    expect(token).not.toBe(r.session!.csrf);
    const raw = fs.readFileSync(path.join(dir, 'store.json'), 'utf8');
    expect(raw).not.toContain(token);
    expect(raw).not.toContain(r.session!.csrf);
    expect(raw).toContain(hashToken(token));
  });

  it('S-02 · Authorization: Bearer não autentica mais, nem com um token válido', async () => {
    seedUser('usr_s02');
    const s = createSessionForUser(db, 'usr_s02');
    expect((await call('GET', '/api/auth/me', undefined, { Authorization: `Bearer ${s.token}` })).status).toBe(401);
    expect((await call('GET', '/api/auth/me', undefined, authHeaders(sessionForUser(db, 'usr_s02')))).status).toBe(200);
  });

  it('S-03 · requisição forjada (cookie sem X-CSRF-Token, ou com token de OUTRA sessão) é recusada com 403', async () => {
    seedUser('usr_s03a');
    seedUser('usr_s03b');
    const a = sessionForUser(db, 'usr_s03a');
    const b = sessionForUser(db, 'usr_s03b');
    const forged = await call('POST', '/api/setlists', { name: 'forjada' }, cookieOnly(a));
    expect(forged.status).toBe(403);
    expect((await call('POST', '/api/setlists', { name: 'x' }, { Cookie: a.cookie, 'X-CSRF-Token': b.csrf })).status).toBe(403);
    expect((await call('POST', '/api/setlists', { name: 'x' }, { Cookie: a.cookie, 'X-CSRF-Token': 'f'.repeat(64) })).status).toBe(403);
    expect((await call('DELETE', '/api/songs/qualquer', undefined, cookieOnly(a))).status).toBe(403);
    expect((await call('POST', '/api/account/delete', { password: PASSWORD, confirm: 'EXCLUIR MINHA CONTA' }, cookieOnly(a))).status).toBe(403);
    expect(db.findUserById('usr_s03a')).not.toBeNull();
    // leitura com o cookie continua funcionando (GET não altera estado)
    expect((await call('GET', '/api/auth/me', undefined, cookieOnly(a))).status).toBe(200);
    // com o anti-CSRF certo, a mesma escrita passa
    expect((await call('POST', '/api/setlists', { name: 'legítima' }, authHeaders(a))).status).toBe(201);
  });

  it('S-04 · Origin de outro site é recusado mesmo com sessão e anti-CSRF válidos; mesma origem passa', async () => {
    seedUser('usr_s04');
    const s = sessionForUser(db, 'usr_s04');
    const host = new URL(BASE).host;
    expect((await call('POST', '/api/setlists', { name: 'x' }, { ...authHeaders(s), Origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('POST', '/api/setlists', { name: 'x' }, { ...authHeaders(s), Origin: 'null' })).status).toBe(403);
    expect((await call('POST', '/api/auth/login', { email: 'usr_s04@example.com', password: PASSWORD }, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('POST', '/api/setlists', { name: 'x' }, { ...authHeaders(s), Origin: `http://${host}` })).status).toBe(201);
  });

  it('S-05 · logout encerra a sessão no servidor e apaga os cookies; o cookie antigo deixa de valer', async () => {
    seedUser('usr_s05');
    const login = await call('POST', '/api/auth/login', { email: 'usr_s05@example.com', password: PASSWORD });
    const s = login.session!;
    const out = await call('POST', '/api/auth/logout', {}, authHeaders(s));
    expect(out.status).toBe(200);
    for (const c of out.headers.getSetCookie()) expect(c).toMatch(/Max-Age=0/);
    expect((await call('GET', '/api/auth/me', undefined, cookieOnly(s))).status).toBe(401);
  });

  it('S-06 · sessão expirada, sessão anterior à migração (sem anti-CSRF) e conta suspensa não autenticam', async () => {
    seedUser('usr_s06');
    const s = createSessionForUser(db, 'usr_s06');
    const rec = db.findSession(s.token)!;
    rec.expiresAt = new Date(Date.now() - 1000).toISOString();
    expect((await call('GET', '/api/auth/me', undefined, { Cookie: `ontabs_session=${s.token}` })).status).toBe(401);
    // sessão antiga, como as emitidas para o localStorage antes do RT-06
    const legacy = crypto.randomBytes(32).toString('hex');
    db.createSession({ token: legacy, userId: 'usr_s06', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86400_000).toISOString() });
    expect((await call('GET', '/api/auth/me', undefined, { Cookie: `ontabs_session=${legacy}` })).status).toBe(401);
    seedUser('usr_s06s', { status: 'suspended' });
    expect((await call('GET', '/api/auth/me', undefined, cookieOnly(sessionForUser(db, 'usr_s06s')))).status).toBe(401);
  });

  it('S-07 · renovação deslizante: o uso estende a validade e reemite o cookie, sem passar do teto de 30 dias', async () => {
    seedUser('usr_s07');
    const s = createSessionForUser(db, 'usr_s07');
    const rec = db.findSession(s.token)!;
    rec.lastRenewedAt = new Date(Date.now() - 2 * 3600_000).toISOString();
    const before = new Date(rec.expiresAt).getTime();
    const r = await call('GET', '/api/auth/me', undefined, { Cookie: `ontabs_session=${s.token}; ontabs_csrf=${s.csrfToken}` });
    expect(r.status).toBe(200);
    expect(r.headers.getSetCookie().some((c) => c.startsWith('ontabs_session=') && /HttpOnly/.test(c))).toBe(true);
    expect(new Date(db.findSession(s.token)!.expiresAt).getTime()).toBeGreaterThan(before);
    // sessão criada há quase 30 dias: não é estendida além do teto absoluto
    const old = createSessionForUser(db, 'usr_s07');
    const oldRec = db.findSession(old.token)!;
    const created = Date.now() - SESSION_ABSOLUTE_TTL_MS + 3600_000;
    oldRec.createdAt = new Date(created).toISOString();
    oldRec.lastRenewedAt = new Date(Date.now() - 2 * 3600_000).toISOString();
    oldRec.expiresAt = new Date(Date.now() + 1800_000).toISOString();
    await call('GET', '/api/auth/me', undefined, { Cookie: `ontabs_session=${old.token}; ontabs_csrf=${old.csrfToken}` });
    expect(new Date(db.findSession(old.token)!.expiresAt).getTime()).toBeLessThanOrEqual(created + SESSION_ABSOLUTE_TTL_MS);
  });

  it('S-08 · novo login no mesmo navegador encerra a sessão anterior (sem fixação de sessão)', async () => {
    seedUser('usr_s08');
    const first = (await call('POST', '/api/auth/login', { email: 'usr_s08@example.com', password: PASSWORD })).session!;
    const second = await call('POST', '/api/auth/login', { email: 'usr_s08@example.com', password: PASSWORD }, { Cookie: first.cookie });
    expect(second.status).toBe(200);
    expect((await call('GET', '/api/auth/me', undefined, cookieOnly(first))).status).toBe(401);
    expect((await call('GET', '/api/auth/me', undefined, cookieOnly(second.session!))).status).toBe(200);
  });

  it('S-09 · Secure só quando a conexão vem do túnel (proxy confiável + https); cabeçalho forjado não liga', () => {
    const mk = (remote: string, proto?: string) => ({ socket: { remoteAddress: remote }, headers: proto ? { 'x-forwarded-proto': proto } : {} }) as unknown as http.IncomingMessage;
    const env = { ONTABS_TRUSTED_PROXIES: '127.0.0.1,::1' } as NodeJS.ProcessEnv;
    expect(isHttpsRequest(mk('127.0.0.1', 'https'), env)).toBe(true);
    expect(isHttpsRequest(mk('203.0.113.9', 'https'), env)).toBe(false);
    expect(isHttpsRequest(mk('127.0.0.1'), env)).toBe(false);
    expect(isHttpsRequest(mk('127.0.0.1', 'https'), {} as NodeJS.ProcessEnv)).toBe(false);
  });

  it('S-10 · isolamento: a sessão de um usuário não lê nem apaga a música de outro; sem cookie, 401', async () => {
    seedUser('usr_s10a');
    seedUser('usr_s10b');
    const a = sessionForUser(db, 'usr_s10a');
    const b = sessionForUser(db, 'usr_s10b');
    const conv = await call('POST', '/api/music/convert', { title: 'Da A', notes: NOTES }, authHeaders(a));
    expect(conv.status).toBe(200);
    const songId = conv.json.song.id;
    expect((await call('GET', `/api/songs/${songId}`, undefined, authHeaders(b))).status).toBe(403);
    await call('DELETE', `/api/songs/${songId}`, undefined, authHeaders(b));
    expect(db.getSong(songId)).not.toBeNull();
    // Diretiva 011: sem cookie de sessão não há conversão (antes: visitante convertia)
    const vis = await call('POST', '/api/music/convert', { title: 'Visitante', notes: NOTES }, { 'X-Visitor-Id': `vis_${crypto.randomUUID().replace(/-/g, '')}` });
    expect(vis.status).toBe(401);
  });

  it('HD07-01 · plano Free (1 música): a 2ª conversão é recusada ANTES de consumir a cota; apagar libera a vaga', async () => {
    seedUser('usr_free', { plan: 'free', trialExpired: true });
    const s = sessionForUser(db, 'usr_free');
    const first = await call('POST', '/api/music/convert', { title: 'Primeira', notes: NOTES }, authHeaders(s));
    expect(first.status).toBe(200);
    const usedAfterFirst = db.findUserById('usr_free')!.analysesThisMonth;
    const second = await call('POST', '/api/music/convert', { title: 'Segunda', notes: NOTES }, authHeaders(s));
    expect(second.status).toBe(403);
    expect(second.json.reasonCode).toBe('SONG_LIMIT_REACHED');
    expect(second.json.limit).toBe(1);
    expect(db.findUserById('usr_free')!.analysesThisMonth).toBe(usedAfterFirst);
    // importar tablatura (cria música) também respeita o limite
    const imp = await call('POST', '/api/tabs', { id: `tab_imp_${Date.now()}`, title: 'Importada', instrument: 'guitar', notes: [] }, authHeaders(s));
    expect(imp.status).toBe(403);
    // nada existente foi apagado; apagar a música libera a vaga
    expect(db.countSongsByUser('usr_free')).toBe(1);
    expect((await call('DELETE', `/api/songs/${first.json.song.id}`, undefined, authHeaders(s))).status).toBe(200);
    expect((await call('POST', '/api/music/convert', { title: 'Depois', notes: NOTES }, authHeaders(s))).status).toBe(200);
  });

  it('HD07-02 · o limite aplicado é o mesmo publicado em /api/plans', async () => {
    const plans = (await call('GET', '/api/plans')).json;
    const list = Array.isArray(plans) ? plans : plans.plans;
    const free = list.find((p: { code: string }) => p.code === 'free');
    expect(free.maxSongs).toBe(1);
    expect(JSON.stringify(list)).not.toMatch(/ilimitad/i);
  });

  it('HD10-01 · com o Quick Tunnel o cadastro é por convite: "open" não vale, sem código fica fechado, sem bypass', async () => {
    process.env.ONTABS_PUBLIC_TUNNEL = '1';
    process.env.ONTABS_REGISTRATION_MODE = 'open';
    expect(registrationMode()).toBe('closed'); // sem código configurado
    process.env.ONTABS_INVITE_CODE = 'convite-secreto-d008';
    expect(registrationMode()).toBe('invite');
    expect((await call('GET', '/api/auth/registration-mode')).json).toEqual({ mode: 'invite' }); // não revela o código
    const email = `hd10_${Date.now()}@example.com`;
    expect((await call('POST', '/api/auth/register', { email, password: PASSWORD })).status).toBe(403);
    expect((await call('POST', '/api/auth/register', { email, password: PASSWORD, inviteCode: 'convite-errado-xyz' })).status).toBe(403);
    expect((await call('POST', '/api/auth/register', { email, password: PASSWORD, inviteCode: ['convite-secreto-d008'] })).status).toBe(403);
    expect((await call('POST', '/api/auth/register', { email, password: PASSWORD, inviteCode: 'convite-secreto-d008' })).status).toBe(201);
    // sem o túnel (uso local do proprietário) o comportamento configurado é preservado
    delete process.env.ONTABS_PUBLIC_TUNNEL;
    expect(registrationMode()).toBe('open');
  });

  it('HD10-02 · o código de convite não aparece em respostas nem no banco', async () => {
    process.env.ONTABS_REGISTRATION_MODE = 'invite';
    process.env.ONTABS_INVITE_CODE = 'convite-nao-vaza-123';
    const r = await call('POST', '/api/auth/register', { email: `leak_${Date.now()}@example.com`, password: PASSWORD, inviteCode: 'convite-nao-vaza-123' });
    expect(r.status).toBe(201);
    expect(JSON.stringify(r.json)).not.toContain('convite-nao-vaza-123');
    expect(fs.readFileSync(path.join(dir, 'store.json'), 'utf8')).not.toContain('convite-nao-vaza-123');
  });

  // ── Correções do Red Team D008 (reteste) ──
  it('RT-01 · login traz do visitante só o que cabe no plano e conta como análise; o excedente fica com o visitante', async () => {
    seedUser('usr_rt01', { plan: 'free', trialExpired: true });
    const vis = `vis_${crypto.randomUUID().replace(/-/g, '')}`;
    const now = Date.now();
    for (let i = 0; i < 4; i++) {
      db.createSong({ id: `song_rt01_${i}`, userId: vis, title: `V${i}`, artist: 'x', durationSeconds: 1, bpm: 100, songKey: 'C', tuning: [], instrument: 'guitar', status: 'ready', createdAt: new Date(now + i).toISOString(), updatedAt: new Date(now + i).toISOString() } as never);
    }
    const r = await call('POST', '/api/auth/login', { email: 'usr_rt01@example.com', password: PASSWORD }, { 'X-Visitor-Id': vis });
    expect(r.status).toBe(200);
    expect(db.countSongsByUser('usr_rt01')).toBe(1); // plano Free: 1 música
    expect(r.json.visitorContent).toEqual({ songs: 1, keptWithVisitor: 3 });
    expect(db.getSong('song_rt01_0')!.userId).toBe('usr_rt01'); // a mais antiga
    expect(db.getSong('song_rt01_3')!.userId).toBe(vis); // nada apagado
    expect(db.findUserById('usr_rt01')!.analysesThisMonth).toBe(1); // contou como análise
    // novo login com a conta cheia não traz mais nada
    const again = await call('POST', '/api/auth/login', { email: 'usr_rt01@example.com', password: PASSWORD }, { 'X-Visitor-Id': vis });
    expect(again.json.visitorContent).toEqual({ songs: 0, keptWithVisitor: 3 });
    expect(db.countSongsByUser('usr_rt01')).toBe(1);
  });

  it('RT-02 · depois de 10 códigos de convite errados, nem o código CERTO passa (bloqueio antes da comparação)', async () => {
    process.env.ONTABS_REGISTRATION_MODE = 'invite';
    process.env.ONTABS_INVITE_CODE = 'convite-rt02-correto';
    const email = `rt02_${Date.now()}@example.com`;
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await call('POST', '/api/auth/register', { email, password: PASSWORD, inviteCode: `errado-${i}-xxxx` })).status;
    expect(last).toBe(429);
    const right = await call('POST', '/api/auth/register', { email, password: PASSWORD, inviteCode: 'convite-rt02-correto' });
    expect(right.status).toBe(429);
    expect(db.findUserByEmail(email)).toBeNull();
  });

  it('RT-10 · bootstrap administrativo recusa segredo curto (< 16), como o caminho M2M', async () => {
    process.env.ONTABS_ADMIN_SECRET = 'abc';
    const r = await call('POST', '/api/admin/bootstrap', { email: 'x@example.com', role: 'owner' }, { 'X-Ontabs-Admin-Key': 'abc' });
    expect(r.status).toBe(503);
    delete process.env.ONTABS_ADMIN_SECRET;
  });
});


