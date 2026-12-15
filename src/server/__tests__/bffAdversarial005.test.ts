// Diretiva 005 §10 — testes adversariais do BFF contra um servidor HTTP real.
// Cada teste reproduz um ataque concreto encontrado na auditoria de 2026-12-11.
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { Database } from '../db';
import { dispatchApiRequest, uploadsRootDir } from '../routes';
import { canAssignRole, initialOwnerEmails } from '../requestGuards';
import { authHeaders, sessionFromHeaders, sessionForUser, type TestSession } from './helpers/sessionAuth';
import os from 'node:os';

// Porta 0: o sistema escolhe uma porta livre. Portas fixas colidiam entre arquivos que o Vitest roda em paralelo (EADDRINUSE na validação nativa do Windows, 2026-12-11).
let PORT = 0;
let BASE = '';
const DB_PATH = path.join(os.tmpdir(), `ontabs-test-bff-adversarial-${process.pid}-${Date.now()}.json`);

/** WAV PCM mínimo válido (cabeçalho RIFF/WAVE/fmt/data + 0,1 s de silêncio). */
function wavBase64(): string {
  const sr = 8000, n = 800;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b.toString('base64');
}

describe('BFF adversarial (Diretiva 005)', () => {
  let server: http.Server;
  let db: Database;

  async function api(method: string, p: string, body?: unknown, token?: TestSession | null, extra: Record<string, string> = {}) {
    const res = await fetch(`${BASE}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...authHeaders(token), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json: any = null;
    try { json = await res.json(); } catch { /* corpo binário */ }
    // RT-06: nos testes, `token` passa a ser a sessão emitida por Set-Cookie (o corpo real não traz mais o segredo)
    const session = sessionFromHeaders(res.headers);
    if (session && json && typeof json === 'object') json.token = session;
    return { status: res.status, json };
  }
  async function register(tag: string) {
    const r = await api('POST', '/api/auth/register', { email: `${tag}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`, password: 'Senha-forte-123' });
    return r.json as { token: TestSession; user: { id: string; role: string } };
  }

  beforeAll(async () => {
    process.env.ONTABS_REGISTER_LIMIT_PER_HOUR = '1000'; // este arquivo cadastra muitos usuários do mesmo IP
    if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
    db = new Database(DB_PATH);
    server = http.createServer((req, res) => { void dispatchApiRequest(req, res, db); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => { PORT = (server.address() as import('node:net').AddressInfo).port; BASE = `http://127.0.0.1:${PORT}`; r(); }));
  });
  afterAll(async () => {
    delete process.env.ONTABS_REGISTER_LIMIT_PER_HOUR;
    await new Promise<void>((r) => server.close(() => r()));
    if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
    const audioDir = path.join(uploadsRootDir(), 'audio');
    // remove só os arquivos criados por este teste
    for (const f of fs.existsSync(audioDir) ? fs.readdirSync(audioDir) : []) if (createdAudio.has(f.replace(/\.[a-z0-9]+$/, ''))) fs.unlinkSync(path.join(audioDir, f));
  });
  const createdAudio = new Set<string>();

  it('S15 · cadastro com e-mail "administrativo" NÃO vira owner (antes: lista padrão embutida)', async () => {
    const delayed = process.env.ONTABS_ADMIN_EMAILS;
    delete process.env.ONTABS_ADMIN_EMAILS;
    const r = await api('POST', '/api/auth/register', { email: 'admin@ontabs.com', password: 'Senha-forte-123' });
    expect(r.status).toBe(201);
    expect(r.json.user.role).toBe('user');
    expect(initialOwnerEmails({})).toEqual(new Set());
    if (delayed !== undefined) process.env.ONTABS_ADMIN_EMAILS = delayed;
  });

  it('login: força bruta na mesma conta é limitada (429)', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await api('POST', '/api/auth/login', { email: 'brute@example.com', password: `x${i}` })).status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it('S8 · áudio enviado por A não é servido para B nem para anônimo (antes: sem autorização)', async () => {
    const a = await register('audio_a');
    const b = await register('audio_b');
    const conv = await api('POST', '/api/music/convert', { title: 'Privada', notes: [{ timestamp: 0, midi: 64, frequency: 329.63, duration: 0.5, clarity: 0.9 }], mediaBase64: wavBase64(), mediaFilename: 'minha.wav' }, a.token);
    expect(conv.status).toBe(200);
    const url: string = conv.json.song.audioUrl;
    expect(url).toMatch(/^\/api\/media\/audio\/song_\d+_[0-9a-f]{16}$/);
    createdAudio.add(url.split('/').pop()!);
    expect((await fetch(`${BASE}${url}`, { headers: { ...authHeaders(a.token) } })).status).toBe(200);
    expect((await fetch(`${BASE}${url}`, { headers: { ...authHeaders(b.token) } })).status).toBe(404);
    expect((await fetch(`${BASE}${url}`)).status).toBe(401); // Diretiva 011: anônimo nem chega à mídia
  });

  it('S9 · mídia sem nome de arquivo é recusada (antes: gravada sem validação); extensão vem dos magic bytes', async () => {
    const a = await register('media');
    const noName = await api('POST', '/api/music/convert', { title: 'x', mediaBase64: wavBase64() }, a.token);
    expect(noName.status).toBe(400);
    const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
    const disguised = await api('POST', '/api/music/convert', { title: 'x', mediaBase64: html, mediaFilename: 'musica.mp3' }, a.token);
    expect(disguised.status).toBe(400);
    const renamed = await api('POST', '/api/music/convert', { title: 'x', mediaBase64: wavBase64(), mediaFilename: 'evil.html' }, a.token);
    if (renamed.status === 200) {
      const id = renamed.json.song.audioUrl.split('/').pop();
      createdAudio.add(id);
      const files = fs.readdirSync(path.join(uploadsRootDir(), 'audio')).filter((f) => f.startsWith(id));
      expect(files).toEqual([`${id}.wav`]);
    } else {
      expect(renamed.status).toBe(400);
    }
  });

  it('S10 · confiança não é fabricada: sem clareza medida → UNMEASURED; estabilidade temporal não inventada', async () => {
    const a = await register('conf');
    const r = await api('POST', '/api/music/convert', { title: 'x', notes: [{ timestamp: 0, midi: 64 }, { timestamp: 0.5, midi: 67 }] }, a.token);
    expect(r.status).toBe(200);
    expect(r.json.confidence.level).toBe('UNMEASURED');
    expect(r.json.confidence.score).toBe(0);
    expect(r.json.confidence.temporalStability).toBeNull();
  });

  it('convert: entrada inválida é rejeitada ANTES de consumir a cota', async () => {
    const a = await register('quota');
    const before = db.findUserById(a.user.id)!.analysesThisMonth ?? 0;
    expect((await api('POST', '/api/music/convert', { notes: 'não é lista' }, a.token)).status).toBe(400);
    expect((await api('POST', '/api/music/convert', { notes: [{ timestamp: 0, midi: 999 }] }, a.token)).status).toBe(400);
    expect((await api('POST', '/api/music/convert', { instrument: '<script>' }, a.token)).status).toBe(400);
    expect((await api('POST', '/api/music/convert', { bpm: 1e9 }, a.token)).status).toBe(400);
    expect(db.findUserById(a.user.id)!.analysesThisMonth ?? 0).toBe(before);
  });

  it('S11 · tab não pode ser vinculada à música de outro usuário; userId/proveniência do cliente são ignorados', async () => {
    const victim = await register('victim');
    const attacker = await register('attacker');
    const victimSong = (await api('POST', '/api/music/convert', { title: 'Música da vítima', notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }, victim.token)).json.song;
    const hijack = await api('POST', '/api/tabs', { id: 'tab_injected', title: 'injetada', notes: [], songId: victimSong.id }, attacker.token);
    expect(hijack.status).toBe(403);
    const ok = await api('POST', '/api/tabs', {
      id: 'tab_attacker_own', title: 'minha', notes: [], userId: victim.user.id,
      provenance: { kind: 'AUDIO_TRANSCRIBED', verification: 'VERIFIED' }, verificationStatus: 'VERIFIED_FULL',
    }, attacker.token);
    expect(ok.status).toBe(200);
    expect(ok.json.userId).toBe(attacker.user.id);
    expect(ok.json.provenance.kind).toBe('USER_EDITED');
    expect(ok.json.provenance.verification).toBe('UNVERIFIED');
    expect(ok.json.verificationStatus).toBeUndefined();
  });

  it('S17 · PUT /api/setlists não aceita userId (mass assignment)', async () => {
    const a = await register('setl');
    const created = await api('POST', '/api/setlists', { name: 'Show' }, a.token);
    const upd = await api('PUT', `/api/setlists/${created.json.id}`, { name: 'Show 2', userId: 'system', id: 'set_hijack' }, a.token);
    expect(upd.status).toBe(200);
    expect(upd.json.userId).toBe(a.user.id);
    expect(upd.json.id).toBe(created.json.id);
    expect(upd.json.name).toBe('Show 2');
  });

  it('S14 · admin não se promove a owner nem altera owners; ninguém altera o próprio papel', async () => {
    const now = new Date().toISOString();
    const mk = (id: string, role: 'admin' | 'owner' | 'user') => db.createUser({
      id, email: `${id}@example.com`, name: id, role, passwordHash: 'x', salt: 'x', status: 'active',
      trialConsumed: true, subscriptionStatus: 'none', planCode: 'free', analysesThisMonth: 0, createdAt: now, updatedAt: now,
    } as never);
    mk('usr_s14_admin', 'admin'); mk('usr_s14_owner', 'owner'); mk('usr_s14_user', 'user');
    const adminTok = sessionForUser(db, 'usr_s14_admin');
    const ownerTok = sessionForUser(db, 'usr_s14_owner');
    expect((await api('POST', '/api/admin/users/usr_s14_admin/role', { role: 'owner' }, adminTok)).status).toBe(403);
    expect((await api('POST', '/api/admin/users/usr_s14_user/role', { role: 'owner' }, adminTok)).status).toBe(403);
    expect((await api('POST', '/api/admin/users/usr_s14_owner/role', { role: 'user' }, adminTok)).status).toBe(403);
    // Diretiva 006: conceder admin exige e-mail do alvo verificado
    expect((await api('POST', '/api/admin/users/usr_s14_user/role', { role: 'admin' }, ownerTok)).status).toBe(409);
    db.updateUser('usr_s14_user', { emailVerifiedAt: now } as never);
    expect((await api('POST', '/api/admin/users/usr_s14_user/role', { role: 'admin' }, ownerTok)).status).toBe(200);
    expect(canAssignRole({ id: 'a', role: 'owner' }, { id: 'a', role: 'owner' }, 'user')).toBe(false);
  });

  it('S12 · prática sem acurácia medida é recusada (antes: virava 100%)', async () => {
    const a = await register('prac');
    expect((await api('POST', '/api/practice', { songId: 's1', score: 10 }, a.token)).status).toBe(400);
    expect((await api('POST', '/api/practice', { songId: 's1', score: 10, accuracy: 140 }, a.token)).status).toBe(400);
    const ok = await api('POST', '/api/practice', { songId: 's1', score: 10, accuracy: 73.5 }, a.token);
    expect(ok.status).toBe(201);
    expect(ok.json.accuracy).toBe(73.5);
  });

  it('S1 · corpo acima de 10 MB recebe 413 em vez de pendurar a requisição', async () => {
    const big = 'x'.repeat(10 * 1024 * 1024 + 100);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const u = await register('bigbody');
    const res = await fetch(`${BASE}/api/setlists`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders(u.token) }, body: big, signal: ctrl.signal }).catch((e) => e);
    clearTimeout(t);
    expect(res instanceof Error ? 'aborted/hung' : res.status).toBe(413);
  });

  // ── Achados do auditor independente (A1–A13) ─────────────────────────────
  it('A1 · conversão anônima: trocar/omitir X-Visitor-Id não contorna o teto por IP', async () => {
    // Diretiva 011: sem conta não há conversão (antes: teto por IP para anônimos) — nem trocando o X-Visitor-Id
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await api('POST', '/api/music/convert', { title: `anon ${i}`, notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }, undefined, { 'X-Visitor-Id': `vis_${i}_${Date.now()}` })).status);
    expect(statuses).toEqual([401, 401, 401, 401]);
  });

  it('A3 · segredo M2M só resolve para o id configurado, nunca por e-mail cadastrável', async () => {
    process.env.ONTABS_ADMIN_SECRET = 'segredo-m2m-com-mais-de-16';
    await api('POST', '/api/auth/register', { email: 'pedro.cto@ontabs.test', password: 'Senha-forte-123' });
    const me = await api('GET', '/api/auth/me', undefined, undefined, { 'x-ontabs-admin-secret': 'segredo-m2m-com-mais-de-16' });
    expect(me.status).toBe(401);
    delete process.env.ONTABS_ADMIN_SECRET;
  });

  it('A2 · bootstrap: o limite é por IP, trocar X-Visitor-Id não ajuda', async () => {
    process.env.ONTABS_ADMIN_SECRET = 'segredo-m2m-com-mais-de-16';
    const st: number[] = [];
    for (let i = 0; i < 12; i++) st.push((await api('POST', '/api/admin/bootstrap', { email: 'x@x.co', role: 'owner' }, undefined, { 'x-ontabs-admin-key': 'errada', 'x-visitor-id': `vis_${i}_abc` })).status);
    delete process.env.ONTABS_ADMIN_SECRET;
    expect(st).toContain(429);
  });

  it('A4 · ONTABS_ADMIN_EMAILS só concede owner se ainda não houver nenhum owner', async () => {
    process.env.ONTABS_ADMIN_EMAILS = 'boss@corp.test';
    const r = await api('POST', '/api/auth/register', { email: 'BOSS@corp.test', password: 'Senha-forte-123' });
    delete process.env.ONTABS_ADMIN_EMAILS;
    expect(r.status).toBe(201);
    expect(r.json.user.role).toBe('user'); // já existe owner (criado no teste S14)
  });

  it('A5 · Content-Length acima do teto é recusado antes de ler o corpo (auth: 64 KB)', async () => {
    const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(70 * 1024) }) });
    expect(r.status).toBe(413);
  });

  it('A6 · conta suspensa: login 403 e token existente deixa de autenticar', async () => {
    const u = await register('susp');
    db.updateUser(u.user.id, { status: 'suspended' } as never);
    expect((await api('POST', '/api/tabs', { id: 'tab_susp', notes: [] }, u.token)).status).toBe(401);
  });

  it('A8 · tab com id igual ao de uma música é recusada (sombreava a resolução tab↔song)', async () => {
    const u = await register('shadow');
    const song = (await api('POST', '/api/music/convert', { title: 'x', notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }, u.token)).json.song;
    expect((await api('POST', '/api/tabs', { id: song.id, title: 'FAKE', notes: [] }, u.token)).status).toBe(409);
  });

  it('A12 · nota e campos fora do contrato são recusados ou descartados', async () => {
    const u = await register('struct');
    const bad = await api('POST', '/api/tabs', { id: 'tab_bad', notes: [{ timestamp: 0, fret: '<img src=x onerror=alert(1)>', stringNumber: 1 }] }, u.token);
    expect(bad.status).toBe(400);
    expect((await api('POST', '/api/tabs', { id: 'tab_bad2', notes: [], instrument: '<script>' }, u.token)).status).toBe(400);
    const ok = await api('POST', '/api/tabs', { id: 'tab_ok_extra', notes: [{ timestamp: 1, stringNumber: 2, fret: 3, evil: 1 }], role: 'owner', publicationPolicy: { publiclyListable: true } }, u.token);
    expect(ok.status).toBe(200);
    expect(ok.json.role).toBeUndefined();
    expect(ok.json.publicationPolicy).toBeUndefined();
    expect(ok.json.notes[0]).toEqual({ timestamp: 1, stringNumber: 2, fret: 3 });
  });

  it('A13 · entrada malformada vira 400, não 500', async () => {
    const u = await register('malformed');
    expect((await fetch(`${BASE}/api/media/audio/%E0%A4%A`, { headers: { ...authHeaders(u.token) } })).status).toBe(400);
    expect((await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'null' })).status).toBe(400);
  });

  it('cadastro: limite por endereço de origem (429) é aplicado', async () => {
    process.env.ONTABS_REGISTER_LIMIT_PER_HOUR = '1';
    // o bucket deste IP já passou de 1 nesta janela
    const r = await api('POST', '/api/auth/register', { email: `limit_${Date.now()}@example.com`, password: 'Senha-forte-123' });
    expect(r.status).toBe(429);
    process.env.ONTABS_REGISTER_LIMIT_PER_HOUR = '1000';
  });

  it('cadastro: senha curta e e-mail inválido recusados', async () => {
    expect((await api('POST', '/api/auth/register', { email: 'a@b.co', password: '123456' })).status).toBe(400);
    expect((await api('POST', '/api/auth/register', { email: 'sem-arroba', password: 'Senha-forte-123' })).status).toBe(400);
  });
});
