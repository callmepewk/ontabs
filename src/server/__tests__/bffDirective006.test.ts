// Diretiva 006 — P0 residual: A10, A14, regra de owners, trilha de auditoria, proxy confiável,
// verificação de e-mail e ciclo de vida da conta (LGPD). Servidor HTTP real + store em arquivo isolado.
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { Database } from '../db';
import { dispatchApiRequest, uploadsRootDir } from '../routes';
import { hashPassword } from '../auth';
import { resolveClientAddress, evaluateRoleChange } from '../requestGuards';
import { validateMediaBuffer, parseMpegFrameHeader } from '../mediaValidator';
import { authHeaders, sessionFromHeaders, sessionForUser, type TestSession } from './helpers/sessionAuth';
import os from 'node:os';

// Porta 0: o sistema escolhe uma porta livre. Portas fixas colidiam entre arquivos que o Vitest roda em paralelo (EADDRINUSE na validação nativa do Windows, 2026-12-11).
let PORT = 0;
let BASE = '';
const listenEphemeral = (s: import('node:http').Server) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as import('node:net').AddressInfo).port)));
const DB_PATH = path.join(os.tmpdir(), `ontabs-test-bff-directive006-${process.pid}-${Date.now()}.json`);
const UPLOADS = uploadsRootDir();
const PASSWORD = 'Senha-forte-123';

function wav(): Buffer {
  const sr = 8000, n = 800;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
}
/** Quadro MPEG-1 Layer III 128 kbps / 44,1 kHz (417 bytes). */
function mpegFrame(): Buffer {
  const f = Buffer.alloc(417);
  f[0] = 0xff; f[1] = 0xfb; f[2] = 0x90; f[3] = 0x64;
  return f;
}
function id3(size = 0): Buffer {
  return Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, size]), Buffer.alloc(size)]);
}
const HTML = Buffer.from('<html><body><script>fetch("/api/auth/me")</script></body></html>', 'latin1');

describe('Diretiva 006 — P0 residual e LGPD', () => {
  let server: http.Server;
  let db: Database;
  const savedEnv = { ...process.env };

  async function api(method: string, p: string, body?: unknown, token?: TestSession | null, extra: Record<string, string> = {}) {
    const res = await fetch(`${BASE}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...authHeaders(token), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json: any = null;
    try { json = await res.json(); } catch { /* binário */ }
    // RT-06: nos testes, `token` passa a ser a sessão emitida por Set-Cookie (o corpo real não traz mais o segredo)
    const session = sessionFromHeaders(res.headers);
    if (session && json && typeof json === 'object') json.token = session;
    return { status: res.status, json };
  }
  async function register(tag: string, email?: string) {
    const r = await api('POST', '/api/auth/register', { email: email ?? `${tag}_${Math.random().toString(36).slice(2, 8)}@example.com`, password: PASSWORD });
    expect(r.status).toBe(201);
    return r.json as { token: TestSession; user: { id: string; role: string; email: string }; emailVerification: { status: string; delivery: string; devToken?: string } };
  }
  function seedUser(id: string, role: 'user' | 'admin' | 'owner', verified = true) {
    const now = new Date().toISOString();
    const { hash, salt } = hashPassword(PASSWORD);
    db.createUser({
      id, email: `${id}@example.com`, name: id, role, passwordHash: hash, salt, status: 'active',
      trialConsumed: true, subscriptionStatus: 'none', planCode: 'free', analysesThisMonth: 0, createdAt: now, updatedAt: now,
      ...(verified ? { emailVerifiedAt: now } : {}),
    } as never);
    return sessionForUser(db, id);
  }

  beforeAll(async () => {
    process.env.ONTABS_REGISTER_LIMIT_PER_HOUR = '1000';
    process.env.ONTABS_ANON_CONVERT_PER_DAY = '1000';
    process.env.ONTABS_DEV_RETURN_VERIFICATION_TOKEN = '1';
    delete process.env.ONTABS_TRUSTED_PROXIES;
    if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
    db = new Database(DB_PATH);
    server = http.createServer((req, res) => { void dispatchApiRequest(req, res, db); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => { PORT = (server.address() as import('node:net').AddressInfo).port; BASE = `http://127.0.0.1:${PORT}`; r(); }));
  });
  afterAll(async () => {
    process.env = savedEnv;
    await new Promise<void>((r) => server.close(() => r()));
    if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
    const audioDir = path.join(UPLOADS, 'audio');
    for (const f of fs.existsSync(audioDir) ? fs.readdirSync(audioDir) : []) if (createdSongs.has(f.replace(/\.[a-z0-9]+$/, ''))) fs.unlinkSync(path.join(audioDir, f));
  });
  const createdSongs = new Set<string>();

  // ── Verificação de e-mail antes de privilégio (roda primeiro: o store ainda não tem owner) ──
  it('E-mail de ONTABS_ADMIN_EMAILS NÃO vira owner no cadastro; só após verificar o e-mail (antes: imediato)', async () => {
    process.env.ONTABS_ADMIN_EMAILS = 'chefe@corp.test';
    const r = await register('boss', 'chefe@corp.test');
    expect(r.user.role).toBe('user');
    expect(r.emailVerification.delivery).toBe('DEV_RESPONSE_ONLY');
    const me1 = await api('GET', '/api/auth/me', undefined, r.token);
    expect(me1.json.user.emailVerified).toBe(false);

    expect((await api('POST', '/api/auth/email/verify', { token: 'f'.repeat(64) })).status).toBe(400);
    const v = await api('POST', '/api/auth/email/verify', { token: r.emailVerification.devToken });
    expect(v.status).toBe(200);
    expect(v.json.grantedRole).toBe('owner');
    // token de uso único
    expect((await api('POST', '/api/auth/email/verify', { token: r.emailVerification.devToken })).status).toBe(400);
    const me2 = await api('GET', '/api/auth/me', undefined, r.token);
    expect(me2.json.user.role).toBe('owner');
    expect(me2.json.user.emailVerified).toBe(true);

    // Segundo e-mail listado, verificado depois que já existe owner: continua user
    process.env.ONTABS_ADMIN_EMAILS = 'chefe@corp.test,vice@corp.test';
    const r2 = await register('vice', 'vice@corp.test');
    const v2 = await api('POST', '/api/auth/email/verify', { token: r2.emailVerification.devToken });
    expect(v2.json.grantedRole).toBeNull();
    delete process.env.ONTABS_ADMIN_EMAILS;
  });

  it('Sem modo dev, o token de verificação nunca vai na resposta (entrega NOT_CONFIGURED)', async () => {
    delete process.env.ONTABS_DEV_RETURN_VERIFICATION_TOKEN;
    const r = await register('nodev');
    expect(r.emailVerification).toEqual({ status: 'PENDING', delivery: 'NOT_CONFIGURED' });
    process.env.ONTABS_DEV_RETURN_VERIFICATION_TOKEN = '1';
  });

  // ── A10 ──
  it('A10 · terceiro não consegue mais queimar o uso gratuito de outro visitante (antes: 200 e vítima bloqueada)', async () => {
    // Diretiva 011: sem conta, nem o "uso gratuito" nem a conversão existem — os dois respondem 401
    const victim = `vis_${'a1'.repeat(16)}`;
    const attack = await api('POST', '/api/entitlement/consume-free', {}, undefined, { 'X-Visitor-Id': victim });
    expect(attack.status).toBe(401);
    const conv = await api('POST', '/api/music/convert', { title: 'v', notes: [{ midi: 64, timestamp: 0, duration: 0.5 }] }, undefined, { 'X-Visitor-Id': victim });
    expect(conv.status).toBe(401);
  });

  // ── A14 ──
  it('A14 · poliglota ID3+HTML é rejeitado (antes: aceito como MP3 e gravado em uploads/)', async () => {
    const polyglot = Buffer.concat([id3(0), HTML]);
    const u = await register('a14');
    const before = fs.existsSync(path.join(UPLOADS, 'audio')) ? fs.readdirSync(path.join(UPLOADS, 'audio')).length : 0;
    const r = await api('POST', '/api/music/convert', { title: 'x', mediaBase64: polyglot.toString('base64'), mediaFilename: 'a.mp3' }, u.token);
    expect(r.status).toBe(400);
    const v = await api('POST', '/api/media/validate', { filename: 'a.mp3', dataBase64: polyglot.toString('base64') }, u.token);
    expect(v.status).toBe(400);
    expect(v.json.reasonCode).toBe('EMBEDDED_MARKUP_DETECTED');
    const after = fs.existsSync(path.join(UPLOADS, 'audio')) ? fs.readdirSync(path.join(UPLOADS, 'audio')).length : 0;
    expect(after).toBe(before);
  });

  it('A14 · variações: HTML após quadros válidos, ID3 sem quadros, WAV sem fmt, SVG em WAV — todas rejeitadas', () => {
    expect(validateMediaBuffer(Buffer.concat([mpegFrame(), mpegFrame(), HTML]), 'a.mp3').reasonCode).toBe('EMBEDDED_MARKUP_DETECTED');
    expect(validateMediaBuffer(Buffer.concat([id3(16), Buffer.alloc(600, 0x41)]), 'a.mp3').reasonCode).toBe('STRUCTURE_INVALID');
    const noFmt = wav(); noFmt.write('junk', 12);
    expect(validateMediaBuffer(noFmt, 'a.wav').reasonCode).toBe('STRUCTURE_INVALID');
    expect(validateMediaBuffer(Buffer.concat([wav(), Buffer.from('<svg onload=alert(1)>')]), 'a.wav').reasonCode).toBe('EMBEDDED_MARKUP_DETECTED');
    // controles legítimos
    expect(validateMediaBuffer(Buffer.concat([id3(32), mpegFrame(), mpegFrame()]), 'a.mp3').isValid).toBe(true);
    expect(validateMediaBuffer(wav(), 'a.wav').isValid).toBe(true);
    expect(parseMpegFrameHeader(mpegFrame(), 0)).toBe(417);
  });

  it('A14 · pré-checagem com amostra de 32 KB aceita MP3 com capa grande; arquivo completo continua estrito', () => {
    // tag ID3 de 100 000 bytes (capa do álbum) — syncsafe 0x00 0x06 0x0D 0x20
    const tag = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x06, 0x0d, 0x20]), Buffer.alloc(100000, 0x11)]);
    const full = Buffer.concat([tag, mpegFrame(), mpegFrame()]);
    const sample = full.subarray(0, 32768);
    expect(validateMediaBuffer(full, 'capa.mp3').isValid).toBe(true);
    expect(validateMediaBuffer(sample, 'capa.mp3').reasonCode).toBe('STRUCTURE_INVALID');
    expect(validateMediaBuffer(sample, 'capa.mp3', undefined, { sampleOnly: true }).isValid).toBe(true);
    // relaxamento não abre o poliglota
    expect(validateMediaBuffer(Buffer.concat([id3(0), HTML]), 'a.mp3', undefined, { sampleOnly: true }).isValid).toBe(false);
    // e o arquivo completo sem quadro após a tag continua rejeitado
    expect(validateMediaBuffer(tag, 'capa.mp3').reasonCode).toBe('STRUCTURE_INVALID');
  });

  it('A14 · nenhum diretório é criado em uploads/ por /api/media/validate (antes: 1 pasta por visitante)', async () => {
    const visitor = `vis_${'b2'.repeat(16)}`;
    // Diretiva 011: anônimo não valida mídia (401); autenticado valida sem criar pasta por usuário
    expect((await api('POST', '/api/media/validate', { filename: 'ok.wav', dataBase64: wav().toString('base64') }, undefined, { 'X-Visitor-Id': visitor })).status).toBe(401);
    const u = await register('a14dir');
    const r = await api('POST', '/api/media/validate', { filename: 'ok.wav', dataBase64: wav().toString('base64') }, u.token);
    expect(r.status).toBe(200);
    expect(fs.existsSync(path.join(UPLOADS, visitor))).toBe(false);
    expect(fs.existsSync(path.join(UPLOADS, u.user.id))).toBe(false);
  });

  // ── Owners e trilha de auditoria ──
  it('Owner só rebaixa outro owner com senha atual; sessões do rebaixado são revogadas; tudo auditado', async () => {
    const o1 = seedUser('usr_o1', 'owner');
    const o2 = seedUser('usr_o2', 'owner');
    expect((await api('POST', '/api/admin/users/usr_o2/role', { role: 'user' }, o1)).json.reasonCode).toBe('STEP_UP_REQUIRED');
    expect((await api('POST', '/api/admin/users/usr_o2/role', { role: 'user', currentPassword: 'errada-123' }, o1)).status).toBe(401);
    const ok = await api('POST', '/api/admin/users/usr_o2/role', { role: 'user', currentPassword: PASSWORD }, o1);
    expect(ok.status).toBe(200);
    expect((await api('GET', '/api/auth/me', undefined, o2)).status).toBe(401); // token antigo do rebaixado não vale mais

    const audit = await api('GET', '/api/admin/audit', undefined, o1);
    expect(audit.status).toBe(200);
    expect(audit.json.chainBrokenAtSeq).toBeNull();
    const entry = audit.json.entries.find((e: any) => e.action === 'ROLE_CHANGE' && e.targetId === 'usr_o2');
    expect(entry).toMatchObject({ actorId: 'usr_o1', details: { from: 'owner', to: 'user', stepUp: true } });
    expect(JSON.stringify(audit.json.entries)).not.toContain('@'); // a trilha guarda ids, não e-mails
  });

  it('Promover a owner exige e-mail verificado do alvo + senha do ator; admin nunca promove', async () => {
    const o = seedUser('usr_o3', 'owner');
    const adm = seedUser('usr_adm3', 'admin');
    seedUser('usr_unv', 'user', false);
    seedUser('usr_ver', 'user', true);
    expect((await api('POST', '/api/admin/users/usr_unv/role', { role: 'owner', currentPassword: PASSWORD }, o)).json.reasonCode).toBe('EMAIL_NOT_VERIFIED');
    expect((await api('POST', '/api/admin/users/usr_ver/role', { role: 'owner' }, o)).json.reasonCode).toBe('STEP_UP_REQUIRED');
    expect((await api('POST', '/api/admin/users/usr_ver/role', { role: 'owner', currentPassword: PASSWORD }, adm)).status).toBe(403);
    expect((await api('POST', '/api/admin/users/usr_ver/role', { role: 'owner', currentPassword: PASSWORD }, o)).status).toBe(200);
    // não-owner não lê a trilha
    expect((await api('GET', '/api/admin/audit', undefined, adm)).status).toBe(403);
  });

  it('O último owner nunca é removido (regra pura + bootstrap)', async () => {
    expect(evaluateRoleChange({ id: 'a', role: 'owner' }, { id: 'b', role: 'owner', emailVerifiedAt: 'x' }, 'user', { ownerCount: 1, stepUpVerified: true }))
      .toEqual({ allowed: false, reason: 'LAST_OWNER' });
    expect(evaluateRoleChange({ id: 'a', role: 'owner' }, { id: 'a', role: 'owner' }, 'user', { ownerCount: 5, stepUpVerified: true }))
      .toEqual({ allowed: false, reason: 'SELF_CHANGE' });

    const isoPath = path.join(os.tmpdir(), `ontabs-test-bff-directive006-solo-${process.pid}-${Date.now()}.json`);
    const iso = new Database(isoPath);
    try {
      const now = new Date().toISOString();
      iso.createUser({ id: 'usr_solo', email: 'solo@example.com', name: 's', role: 'owner', passwordHash: 'x', salt: 'x', status: 'active', trialConsumed: true, subscriptionStatus: 'none', planCode: 'free', analysesThisMonth: 0, createdAt: now, updatedAt: now } as never);
      const srv = http.createServer((req, res) => { void dispatchApiRequest(req, res, iso); });
      const p1 = await listenEphemeral(srv);
      process.env.ONTABS_ADMIN_SECRET = 'segredo-de-teste-006';
      const r = await fetch(`http://127.0.0.1:${p1}/api/admin/bootstrap`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ontabs-Admin-Key': 'segredo-de-teste-006' },
        body: JSON.stringify({ email: 'solo@example.com', role: 'user' }),
      });
      expect(r.status).toBe(409);
      delete process.env.ONTABS_ADMIN_SECRET;
      await new Promise<void>((res) => srv.close(() => res()));
    } finally {
      fs.rmSync(isoPath, { force: true });
    }
  });

  it('Trilha de auditoria é encadeada por hash: adulterar o arquivo é detectado', () => {
    expect(db.verifyAuditChain()).toBeNull();
    const raw = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    expect(raw.auditLog.length).toBeGreaterThan(2);
    const role = raw.auditLog.find((e: any) => e.action === 'ROLE_CHANGE');
    role.details.to = 'owner'; // simula edição direta do store
    const tamperedPath = DB_PATH.replace('.json', '-tampered.json');
    fs.writeFileSync(tamperedPath, JSON.stringify(raw));
    try {
      expect(new Database(tamperedPath).verifyAuditChain()).toBe(role.seq);
    } finally {
      fs.rmSync(tamperedPath, { force: true });
    }
  });

  // ── Proxy confiável ──
  it('X-Forwarded-For só é considerado de proxy explicitamente confiável', async () => {
    expect(resolveClientAddress('203.0.113.9', '1.2.3.4', {})).toBe('203.0.113.9');
    expect(resolveClientAddress('::ffff:10.0.0.2', '1.2.3.4, 198.51.100.7', { ONTABS_TRUSTED_PROXIES: '10.0.0.2' })).toBe('198.51.100.7');
    expect(resolveClientAddress('10.0.0.2', '198.51.100.7, 10.0.0.3', { ONTABS_TRUSTED_PROXIES: '10.0.0.2,10.0.0.3' })).toBe('198.51.100.7');
    expect(resolveClientAddress('10.0.0.2', 'not an ip', { ONTABS_TRUSTED_PROXIES: '10.0.0.2' })).toBe('10.0.0.2');
    // integração: sem proxy confiável, variar o XFF não reabre o limite de login
    const st: number[] = [];
    for (let i = 0; i < 12; i++) st.push((await api('POST', '/api/auth/login', { email: 'xff@example.com', password: `x${i}` }, undefined, { 'X-Forwarded-For': `9.9.9.${i}` })).status);
    expect(st.slice(10)).toEqual([429, 429]);
  });

  // ── Achados da auditoria 005 que estavam "corrigidos" sem teste de regressão dedicado (A7, A9, A11) ──
  it('A7 · atacante (outro IP, via proxy confiável) esgota suas tentativas e a vítima ainda entra', async () => {
    process.env.ONTABS_TRUSTED_PROXIES = '127.0.0.1';
    try {
      const v = await register('a7victim');
      const att: number[] = [];
      for (let i = 0; i < 12; i++) att.push((await api('POST', '/api/auth/login', { email: v.user.email, password: `errada${i}` }, undefined, { 'X-Forwarded-For': '203.0.113.66' })).status);
      expect(att.slice(10)).toEqual([429, 429]); // o atacante é freado…
      const ok = await api('POST', '/api/auth/login', { email: v.user.email, password: PASSWORD }, undefined, { 'X-Forwarded-For': '198.51.100.10' });
      expect(ok.status).toBe(200);                // …e a vítima, de outro endereço, entra
    } finally {
      delete process.env.ONTABS_TRUSTED_PROXIES;
    }
  });

  it('A9 · /api/media/validate é limitado por origem (30/h), mesmo autenticado; anônimo recebe 401', async () => {
    process.env.ONTABS_TRUSTED_PROXIES = '127.0.0.1';
    try {
      expect((await api('POST', '/api/media/validate', { filename: 'ok.wav', dataBase64: wav().toString('base64') })).status).toBe(401);
      const u = await register('a9');
      const st: number[] = [];
      for (let i = 0; i < 32; i++) {
        st.push((await api('POST', '/api/media/validate', { filename: 'ok.wav', dataBase64: wav().toString('base64') }, u.token, { 'X-Forwarded-For': '192.0.2.99' })).status);
      }
      expect(st.slice(0, 30).every((x) => x === 200)).toBe(true);
      expect(st.slice(30)).toEqual([429, 429]);
    } finally {
      delete process.env.ONTABS_TRUSTED_PROXIES;
    }
  });

  it('A11 · login de conta inexistente custa o mesmo que senha errada (sem oráculo de tempo grosseiro)', async () => {
    process.env.ONTABS_TRUSTED_PROXIES = '127.0.0.1';
    try {
      const v = await register('a11');
      const time = async (email: string, ip: string) => {
        const t0 = performance.now();
        await api('POST', '/api/auth/login', { email, password: 'errada-a11' }, undefined, { 'X-Forwarded-For': ip });
        return performance.now() - t0;
      };
      const med = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
      const missing: number[] = []; const existing: number[] = [];
      for (let i = 0; i < 5; i++) { missing.push(await time(`nao.existe.${i}@example.com`, `192.0.2.${10 + i}`)); existing.push(await time(v.user.email, `192.0.2.${20 + i}`)); }
      // antes: 0,3 ms × 40 ms (≈130×). Agora as duas rodam scrypt.
      expect(med(missing) / med(existing)).toBeGreaterThan(0.5);
      expect(med(missing) / med(existing)).toBeLessThan(2);
    } finally {
      delete process.env.ONTABS_TRUSTED_PROXIES;
    }
  });

  // ── LGPD ──
  it('Exclusão de conta apaga registros, sessões e arquivos privados; nada fica acessível nem órfão', async () => {
    const u = await register('lgpd');
    const second = await api('POST', '/api/auth/login', { email: u.user.email, password: PASSWORD });
    expect(second.status).toBe(200);
    const conv = await api('POST', '/api/music/convert', { title: 'Privada', notes: [{ timestamp: 0, midi: 64, frequency: 329.63, duration: 0.5, clarity: 0.9 }], mediaBase64: wav().toString('base64'), mediaFilename: 'minha.wav' }, u.token);
    expect(conv.status).toBe(200);
    const songId: string = conv.json.job.songId;
    createdSongs.add(songId);
    await api('POST', '/api/setlists', { name: 'Show', items: [{ songId }] }, u.token);
    await api('POST', '/api/practice', { songId, score: 10, accuracy: 50 }, u.token);
    expect((await api('GET', `/api/media/audio/${songId}`, undefined, u.token)).status).toBe(200);
    expect(fs.readdirSync(path.join(UPLOADS, 'audio')).some((f) => f.startsWith(songId))).toBe(true);

    const exp = await api('GET', '/api/account/export', undefined, u.token);
    expect(exp.status).toBe(200);
    expect(exp.json.data.songs.map((s: any) => s.id)).toContain(songId);
    expect(exp.json.data.setlists.length).toBe(1);
    expect(exp.json.data.practiceSessions.length).toBe(1);
    expect(JSON.stringify(exp.json)).not.toMatch(/passwordHash|"salt"/);

    expect((await api('POST', '/api/account/delete', { password: PASSWORD }, u.token)).status).toBe(400);
    expect((await api('POST', '/api/account/delete', { password: 'errada-999', confirm: 'EXCLUIR MINHA CONTA' }, u.token)).status).toBe(401);
    const del = await api('POST', '/api/account/delete', { password: PASSWORD, confirm: 'EXCLUIR MINHA CONTA' }, u.token);
    expect(del.status).toBe(200);
    expect(del.json.deleted).toMatchObject({ users: 1, songs: 1, setlists: 1, practiceSessions: 1, filesDeleted: 1 });
    expect(del.json.deleted.sessions).toBeGreaterThanOrEqual(2);
    expect(del.json.filesRemaining).toEqual([]);

    // revogação: os dois tokens (cadastro e login) morreram; senha não entra mais
    expect((await api('GET', '/api/auth/me', undefined, u.token)).status).toBe(401);
    expect((await api('GET', '/api/auth/me', undefined, second.json.token)).status).toBe(401);
    expect((await api('POST', '/api/auth/login', { email: u.user.email, password: PASSWORD })).status).toBe(401);
    // arquivos: nem servidos, nem no disco
    expect((await api('GET', `/api/media/audio/${songId}`, undefined, u.token)).status).toBe(401); // sessão morta = sem conta
    expect(fs.readdirSync(path.join(UPLOADS, 'audio')).some((f) => f.startsWith(songId))).toBe(false);
    expect(fs.existsSync(path.join(UPLOADS, u.user.id))).toBe(false);
    // store: nenhum registro pessoal restante (a trilha de auditoria guarda só o id pseudônimo)
    const raw = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    const { auditLog, ...rest } = raw;
    expect(JSON.stringify(rest)).not.toContain(u.user.id);
    expect(JSON.stringify(raw)).not.toContain(u.user.email);
    expect(auditLog.some((e: any) => e.action === 'ACCOUNT_DELETED' && e.targetId === u.user.id)).toBe(true);
    // e o e-mail fica livre para novo cadastro, sem herdar nada
    const again = await register('lgpd2', u.user.email);
    expect(again.user.id).not.toBe(u.user.id);
    const exp2 = await api('GET', '/api/account/export', undefined, again.token);
    expect(exp2.json.data.songs).toEqual([]);
  });

  it('Único owner não pode excluir a conta sem transferir o papel', async () => {
    const iso = path.join(os.tmpdir(), `ontabs-test-bff-directive006-solo2-${process.pid}-${Date.now()}.json`);
    const d = new Database(iso);
    try {
      const now = new Date().toISOString();
      const { hash, salt } = hashPassword(PASSWORD);
      d.createUser({ id: 'usr_only', email: 'only@example.com', name: 'o', role: 'owner', passwordHash: hash, salt, status: 'active', trialConsumed: true, subscriptionStatus: 'none', planCode: 'free', analysesThisMonth: 0, createdAt: now, updatedAt: now } as never);
      const tok = sessionForUser(d, 'usr_only');
      const srv = http.createServer((req, res) => { void dispatchApiRequest(req, res, d); });
      const p2 = await listenEphemeral(srv);
      const r = await fetch(`http://127.0.0.1:${p2}/api/account/delete`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders(tok) },
        body: JSON.stringify({ password: PASSWORD, confirm: 'EXCLUIR MINHA CONTA' }),
      });
      expect(r.status).toBe(409);
      await new Promise<void>((res) => srv.close(() => res()));
    } finally {
      fs.rmSync(iso, { force: true });
    }
  });

  it('logout-all revoga todas as sessões; tokens ficam em SHA-256 no store (vazamento do arquivo não vaza sessão)', async () => {
    const u = await register('revoke');
    const s2 = (await api('POST', '/api/auth/login', { email: u.user.email, password: PASSWORD })).json.token;
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    expect(raw).not.toContain(u.token);
    expect(raw).not.toContain(s2);
    const r = await api('POST', '/api/auth/logout-all', {}, u.token);
    expect(r.json.revoked).toBeGreaterThanOrEqual(2);
    expect((await api('GET', '/api/auth/me', undefined, s2)).status).toBe(401);
  });
});
