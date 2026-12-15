// Diretiva 011 — autenticação aplicada pelo servidor (páginas e APIs) e conta demo permanente e isolada.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Database } from '../db';
import { dispatchApiRequest, isProtectedPagePath, isProtectedApiPath } from '../routes';
import { ensureDemoAccount, resetDemoAccount, looksLikeDemoEmail, isDemoUser, DEMO_MAX_TABS, DEMO_MAX_SETLISTS, DEMO_MAX_NOTES_PER_TAB, DEMO_MAX_TOTAL_NOTES, DEMO_MAX_BYTES, DEMO_EMAIL, DEMO_PASSWORD, DEMO_USER_ID, DEMO_SAMPLES, DEMO_MAX_SONGS } from '../demoAccount';
import { hashPassword } from '../auth';
import { authHeaders, sessionFromHeaders, sessionForUser, type TestSession } from './helpers/sessionAuth';

let server: http.Server;
let BASE = '';
let db: Database;
let dir = '';
let prevCwd = '';
const NOTES = [{ timestamp: 0.5, midi: 60, duration: 0.5 }];

async function call(method: string, p: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* html ou vazio */ }
  return { status: res.status, json, text, headers: res.headers, session: sessionFromHeaders(res.headers) };
}

async function loginDemo(): Promise<TestSession> {
  const r = await call('POST', '/api/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD });
  expect(r.status).toBe(200);
  return r.session!;
}

describe('Diretiva 011 — autenticação de verdade e conta demo', () => {
  beforeAll(async () => {
    prevCwd = process.cwd();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-test-d011-'));
    // um dist/ mínimo, para o servidor servir o SPA como em produção
    fs.mkdirSync(path.join(dir, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'dist', 'index.html'), '<!doctype html><title>OnTabs</title><div id=root></div>');
    process.chdir(dir);
    db = new Database(path.join(dir, 'store.json'));
    server = http.createServer((req, res) => { void dispatchApiRequest(req, res, db); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    BASE = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    process.chdir(prevCwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('A-01 · páginas do app sem sessão: o SERVIDOR responde 302 para /login?next= (URL direta e refresh)', async () => {
    for (const p of ['/library', '/converter', '/play', '/play/song_x', '/tab/tab_x', '/setlists', '/settings', '/configuracoes', '/app/biblioteca', '/app/tab/x']) {
      const r = await call('GET', p);
      expect(r.status, p).toBe(302);
      expect(r.headers.get('location')).toBe(`/login?next=${encodeURIComponent(p)}`);
      expect(r.text).not.toContain('<div id=root>');
    }
    for (const p of ['/', '/login', '/register', '/planos']) expect((await call('GET', p)).status, p).toBe(200);
  });

  it('A-02 · APIs do produto sem sessão: 401 (com qualquer X-Visitor-Id); públicas continuam públicas', async () => {
    const vis = { 'X-Visitor-Id': `vis_${'c3'.repeat(16)}` };
    for (const [m, p] of [['GET', '/api/songs'], ['GET', '/api/songs/x'], ['DELETE', '/api/songs/x'], ['GET', '/api/tabs/x'], ['POST', '/api/tabs'], ['GET', '/api/setlists'], ['POST', '/api/setlists'],
      ['GET', '/api/practice'], ['POST', '/api/practice'], ['GET', '/api/media/audio/x'], ['POST', '/api/media/validate'], ['POST', '/api/music/convert'], ['POST', '/api/connectors/resolve'],
      ['GET', '/api/account/export'], ['POST', '/api/account/delete'], ['POST', '/api/entitlement/consume-free']] as const) {
      const r = await call(m, p, m === 'GET' || m === 'DELETE' ? undefined : { title: 'x', notes: NOTES }, vis);
      expect(r.status, `${m} ${p}`).toBe(401);
    }
    for (const p of ['/api/health', '/api/plans', '/api/auth/registration-mode']) expect((await call('GET', p)).status, p).toBe(200);
    expect((await call('GET', '/api/catalog')).status).not.toBe(401); // público (aqui 404: a pasta do catálogo não existe no diretório temporário)
    expect(isProtectedPagePath('/library/')).toBe(true);
    expect(isProtectedPagePath('/planos')).toBe(false);
    expect(isProtectedApiPath('/api/plans')).toBe(false);
  });

  it('A-03 · com sessão a página abre; logout volta a bloquear (servidor)', async () => {
    const reg = await call('POST', '/api/auth/register', { email: `a03_${Date.now()}@example.com`, password: 'Senha-forte-123' });
    const s = reg.session!;
    const page = await call('GET', '/library', undefined, { Cookie: s.cookie });
    expect(page.status).toBe(200);
    expect(page.text).toContain('<div id=root>');
    await call('POST', '/api/auth/logout', {}, authHeaders(s));
    expect((await call('GET', '/library', undefined, { Cookie: s.cookie })).status).toBe(302);
    expect((await call('GET', '/api/songs', undefined, authHeaders(s))).status).toBe(401);
  });

  it('D-01 · provisionamento idempotente: cria a conta, os 3 exemplos, o repertório e o histórico; rodar de novo não duplica', () => {
    const first = ensureDemoAccount(db);
    expect(first.status).toBe('CREATED');
    expect(first.samplesCreated).toHaveLength(DEMO_SAMPLES.length);
    const second = ensureDemoAccount(db);
    expect(second.status).toBe('RECONCILED');
    expect(second.samplesCreated).toEqual([]);
    expect(second.setlistCreated).toBe(false);
    const user = db.findUserByEmail(DEMO_EMAIL)!;
    expect(user.role).toBe('user');
    expect(user.passwordHash).not.toContain(DEMO_PASSWORD);
    expect(fs.readFileSync(path.join(dir, 'store.json'), 'utf8')).not.toContain('"1234"');
    expect(db.countSongsByUser(user.id)).toBe(DEMO_SAMPLES.length);
    expect(db.listSetlists(user.id)).toHaveLength(1);
    expect(db.listPractice(user.id).length).toBeGreaterThan(0);
    // tabs reais: corda e casa coerentes com a afinação, acordes com formas
    const tab = db.getTab(DEMO_SAMPLES[0].tabId)!;
    expect(tab.notes.length).toBeGreaterThan(30);
    expect(tab.notes.every((n) => n.stringNumber >= 1 && n.stringNumber <= 6 && n.fret >= 0 && n.fret <= 5)).toBe(true);
    expect(tab.chords!.map((c) => c.name).slice(0, 4)).toEqual(['C', 'G', 'Am', 'F']);
    expect(db.getTab(DEMO_SAMPLES[2].tabId)!.notes.every((n) => n.stringNumber <= 4)).toBe(true);
  });

  it('D-02 · reconciliação: senha, papel e plano adulterados voltam ao esperado; dados do usuário demo não são apagados', async () => {
    const user = db.findUserByEmail(DEMO_EMAIL)!;
    const { hash, salt } = hashPassword('outra-senha-qualquer');
    db.updateUser(user.id, { passwordHash: hash, salt, role: 'admin', status: 'suspended', emailVerifiedAt: new Date().toISOString() } as never);
    db.createSong({ id: 'song_demo_feita_pelo_qa', userId: user.id, title: 'Do QA', artist: 'x', durationSeconds: 1, bpm: 90, songKey: 'C', tuning: [], instrument: 'guitar', status: 'ready', createdAt: '', updatedAt: '' } as never);
    const r = ensureDemoAccount(db);
    expect(r.passwordReset).toBe(true);
    const after = db.findUserByEmail(DEMO_EMAIL)! as { role?: string; status?: string; emailVerifiedAt?: string };
    expect(after.role).toBe('user');
    expect(after.status).toBe('active');
    expect(after.emailVerifiedAt).toBeUndefined();
    expect(db.getSong('song_demo_feita_pelo_qa')).not.toBeNull();
    await loginDemo();
  });

  it('D-03 · uma conta REAL com o e-mail demo nunca é sobrescrita; o e-mail é reservado no cadastro', async () => {
    const other = new Database(path.join(dir, 'conflict.json'));
    const { hash, salt } = hashPassword('senha-do-dono-real');
    other.createUser({ id: 'usr_real_dono', email: DEMO_EMAIL, passwordHash: hash, salt, role: 'owner', status: 'active', trialConsumed: true, subscriptionStatus: 'none', planCode: 'free', analysesThisMonth: 0, createdAt: '', updatedAt: '' } as never);
    const r = ensureDemoAccount(other);
    expect(r.status).toBe('CONFLICT_REAL_ACCOUNT');
    expect(other.findUserByEmail(DEMO_EMAIL)!.passwordHash).toBe(hash);
    expect((await call('POST', '/api/auth/register', { email: 'DEMO@ontabs.local', password: 'Senha-forte-123' })).status).toBe(409);
  });

  it('D-04 · demo sem privilégio: admin, papel, plano, e-mail e exclusão de conta são recusados', async () => {
    const s = await loginDemo();
    const h = authHeaders(s);
    expect((await call('GET', '/api/admin/metrics', undefined, h)).status).toBe(403);
    expect((await call('GET', '/api/admin/audit', undefined, h)).status).toBe(403);
    expect((await call('POST', `/api/admin/users/${DEMO_USER_ID}/role`, { role: 'admin' }, h)).status).toBe(403);
    expect((await call('POST', '/api/plans/select', { planCode: 'premium' }, h)).json.reasonCode).toBe('DEMO_RESTRICTED');
    expect((await call('POST', '/api/auth/email/request-verification', {}, h)).json.reasonCode).toBe('DEMO_RESTRICTED');
    expect((await call('POST', '/api/auth/email/verify', { token: 'f'.repeat(64) }, h)).json.reasonCode).toBe('DEMO_RESTRICTED');
    expect((await call('POST', '/api/account/delete', { password: DEMO_PASSWORD, confirm: 'EXCLUIR MINHA CONTA' }, h)).json.reasonCode).toBe('DEMO_RESTRICTED');
    expect(db.findUserByEmail(DEMO_EMAIL)).not.toBeNull();
    // owner também não promove a conta demo
    const { hash, salt } = hashPassword('Senha-forte-123');
    db.createUser({ id: 'usr_owner_d011', email: 'owner.d011@example.com', passwordHash: hash, salt, role: 'owner', status: 'active', emailVerifiedAt: new Date().toISOString(), trialConsumed: true, subscriptionStatus: 'none', planCode: 'free', analysesThisMonth: 0, createdAt: '', updatedAt: '' } as never);
    const owner = sessionForUser(db, 'usr_owner_d011');
    const promo = await call('POST', `/api/admin/users/${DEMO_USER_ID}/role`, { role: 'admin', currentPassword: 'Senha-forte-123' }, authHeaders(owner));
    expect(promo.status).toBe(403);
    expect(db.findUserByEmail(DEMO_EMAIL)!.role).toBe('user');
  });

  it('D-05 · isolamento: a demo só vê os próprios dados e não lê os de outra conta; login fica na trilha de auditoria', async () => {
    const reg = await call('POST', '/api/auth/register', { email: `d05_${Date.now()}@example.com`, password: 'Senha-forte-123' });
    const conv = await call('POST', '/api/music/convert', { title: 'Privada de outra conta', notes: NOTES }, authHeaders(reg.session!));
    expect(conv.status).toBe(200);
    const s = await loginDemo();
    expect((await call('GET', `/api/songs/${conv.json.song.id}`, undefined, authHeaders(s))).status).toBe(403);
    const list = await call('GET', '/api/songs?page=1&pageSize=50', undefined, authHeaders(s));
    expect(list.json.items.every((x: { userId: string }) => x.userId === DEMO_USER_ID)).toBe(true);
    expect(list.json.items.map((x: { id: string }) => x.id)).toEqual(expect.arrayContaining(DEMO_SAMPLES.map((d) => d.songId)));
    const audit = (db as unknown as { data: { auditLog: { action: string; actorId: string }[] } }).data.auditLog;
    expect(audit.some((e) => e.action === 'DEMO_LOGIN' && e.actorId === DEMO_USER_ID)).toBe(true);
  });

  it('D-06 · teto próprio da conta pública: no máximo 20 músicas (o plano Pro permitiria 200)', async () => {
    const s = await loginDemo();
    const user = db.findUserByEmail(DEMO_EMAIL)!;
    for (let i = db.countSongsByUser(user.id); i < DEMO_MAX_SONGS; i++) {
      db.createSong({ id: `song_demo_fill_${i}`, userId: user.id, title: `f${i}`, artist: 'x', durationSeconds: 1, bpm: 90, songKey: 'C', tuning: [], instrument: 'guitar', status: 'ready', createdAt: '', updatedAt: '' } as never);
    }
    const r = await call('POST', '/api/music/convert', { title: 'Mais uma', notes: NOTES }, authHeaders(s));
    expect(r.status).toBe(403);
    expect(r.json.reasonCode).toBe('SONG_LIMIT_REACHED');
    expect(r.json.limit).toBe(DEMO_MAX_SONGS);
  });

  it('D-07 · reset da demo: volta ao estado inicial e não toca em nenhuma outra conta nem em uploads alheios', () => {
    const before = JSON.parse(JSON.stringify((db as unknown as { data: { users: { id: string }[]; songs: { id: string; userId: string }[]; tablatures: { id: string; userId: string }[] } }).data));
    const nonDemo = (arr: { userId?: string; id: string }[]) => arr.filter((x) => (x.userId ?? x.id) !== DEMO_USER_ID).map((x) => JSON.stringify(x)).sort();
    const up = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-reset-'));
    fs.mkdirSync(path.join(up, 'audio'));
    const demoSongs = db.listSongs({ userId: DEMO_USER_ID, page: 1, pageSize: 100 }).items.map((x: { id: string }) => x.id);
    fs.writeFileSync(path.join(up, 'audio', `${demoSongs[demoSongs.length - 1]}.wav`), 'x');
    fs.writeFileSync(path.join(up, 'audio', 'song_de_outra_pessoa.wav'), 'y');
    const r = resetDemoAccount(db, up);
    expect(r.provision.status).toBe('CREATED');
    expect(r.provision.samplesCreated).toHaveLength(DEMO_SAMPLES.length);
    expect(db.countSongsByUser(DEMO_USER_ID)).toBe(DEMO_SAMPLES.length); // as músicas extras do D-06 sumiram
    expect(fs.existsSync(path.join(up, 'audio', 'song_de_outra_pessoa.wav'))).toBe(true);
    expect(r.removedUploads).toEqual([`${demoSongs[demoSongs.length - 1]}.wav`]);
    const after = (db as unknown as { data: typeof before }).data;
    expect(nonDemo(after.songs)).toEqual(nonDemo(before.songs));
    expect(nonDemo(after.tablatures)).toEqual(nonDemo(before.tablatures));
    expect(after.users.filter((u: { id: string }) => u.id !== DEMO_USER_ID).map((u: unknown) => JSON.stringify(u)).sort())
      .toEqual(before.users.filter((u: { id: string }) => u.id !== DEMO_USER_ID).map((u: unknown) => JSON.stringify(u)).sort());
    fs.rmSync(up, { recursive: true, force: true });
  });

  it('D-08 · conversão gera acordes lidos das notas (arpejo C–E–G–C → C) na tab salva', async () => {
    const r0 = resetDemoAccount(db);
    expect(r0.provision.status).toBe('CREATED');
    const s = await loginDemo();
    const notes = [60, 64, 67, 72].map((midi, i) => ({ timestamp: i * 0.5, midi, frequency: 440 * 2 ** ((midi - 69) / 12), duration: 0.49, clarity: 0.9 }));
    const r = await call('POST', '/api/music/convert', { title: 'Arpejo', notes, bpm: 120, durationSeconds: 2, instrument: 'guitar' }, authHeaders(s));
    expect(r.status).toBe(200);
    const tabId = r.json.tab?.id ?? r.json.tabId ?? r.json.song?.tabId;
    const tab = db.getTab(tabId)!;
    expect((tab.chords || []).map((c: { name: string }) => c.name)).toEqual(['C']);
    expect((tab.chords as { source?: string }[])[0].source).toBe('IDENTIFIED_FROM_NOTES');
  });

  it('RT-F04 · variações de caminho também são bloqueadas no servidor', async () => {
    for (const p of ['/Library', '//library', '/%6Cibrary', '/library.', '/LIBRARY', '/library%20', '/Tab/x']) {
      expect((await call('GET', p)).status, p).toBe(302);
    }
  });

  it('RT-F09 · status de acesso sem sessão pede login (sem "uso gratuito")', async () => {
    const r = await call('GET', '/api/entitlement/status');
    expect(r.json.accessState).toBe('LOGIN_REQUIRED');
    expect(r.json.isAuthorized).toBe(false);
  });

  it('RT-F11 · cadastro recusa e-mails que imitam o da demo', async () => {
    for (const e of ['demo@ontabs.local.', 'de\u200Bmo@ontabs.local', 'ｄｅｍｏ@ontabs.local', 'dеmo@ontabs.local', 'demօ@ontabs.local', 'demo@ontabs.local\u202C', '\u202Ademo@ontabs.local', 'demo@ontabs.local%00']) {
      expect(looksLikeDemoEmail(e), e).toBe(true);
      const r = await call('POST', '/api/auth/register', { email: e, password: 'Senha-forte-123' });
      expect(r.status, e).toBe(409);
    }
    expect(looksLikeDemoEmail('maria@ontabs.local')).toBe(false);
  });

  it('RT-F05 · conta REAL com o e-mail da demo não recebe as restrições da demo', () => {
    expect(isDemoUser({ id: 'usr_real', email: DEMO_EMAIL })).toBe(false);
    expect(isDemoUser({ id: 'usr_x', email: 'x@y', isDemo: true })).toBe(true);
    expect(isDemoUser({ id: DEMO_USER_ID, email: DEMO_EMAIL })).toBe(true);
  });

  it('RT-F03 · tetos da demo: tab sem música existente é recusada; tabs, repertórios e IDs reservados têm limite', async () => {
    resetDemoAccount(db);
    const s = await loginDemo();
    const orphan = await call('POST', '/api/tabs', { id: 'tab_orfa_1', songId: 'song_inexistente', title: 'x', notes: [] }, authHeaders(s));
    expect(orphan.status).toBe(404);
    for (let i = db.countTabsByUser(DEMO_USER_ID); i < DEMO_MAX_TABS; i++) {
      db.saveTab({ id: `tab_fill_${i}`, songId: '', userId: DEMO_USER_ID, title: 'f', artist: 'x', instrument: 'guitar', tuning: [], bpm: 90, durationSeconds: 1, difficulty: 'easy', sections: [], notes: [], createdAt: '', updatedAt: '' } as never);
    }
    const over = await call('POST', '/api/tabs', { id: 'tab_extra', title: 'x', notes: [] }, authHeaders(s));
    expect(over.status).toBe(403);
    expect(over.json.reasonCode).toBe('DEMO_LIMIT');
    for (let i = db.listSetlists(DEMO_USER_ID).length; i < DEMO_MAX_SETLISTS; i++) {
      expect((await call('POST', '/api/setlists', { name: `l${i}` }, authHeaders(s))).status).toBe(201);
    }
    expect((await call('POST', '/api/setlists', { name: 'demais' }, authHeaders(s))).status).toBe(403);
    // um usuário comum não ocupa os IDs fixos dos exemplos
    const reg = await call('POST', '/api/auth/register', { email: `u${Date.now()}@example.com`, password: 'Senha-forte-123' });
    const u = reg.session!;
    const squat = await call('POST', '/api/tabs', { id: 'tab_demo_novo', title: 'x', notes: [] }, authHeaders(u));
    expect(squat.status).toBe(403);
    resetDemoAccount(db);
  });

  it('RT-F07 · "sair de todos os aparelhos" é bloqueado na demo compartilhada', async () => {
    const s = await loginDemo();
    const r = await call('POST', '/api/auth/logout-all', {}, authHeaders(s));
    expect(r.status).toBe(403);
  });

  it('RT-F06 · exemplo pela metade (música sem tab) é completado na próxima inicialização', () => {
    resetDemoAccount(db);
    (db as unknown as { data: { tablatures: { id: string }[] } }).data.tablatures = (db as unknown as { data: { tablatures: { id: string }[] } }).data.tablatures.filter((t) => t.id !== DEMO_SAMPLES[1].tabId);
    expect(db.getTab(DEMO_SAMPLES[1].tabId)).toBeNull();
    const r = ensureDemoAccount(db);
    expect(r.samplesCreated).toEqual([DEMO_SAMPLES[1].songId]);
    expect(db.getTab(DEMO_SAMPLES[1].tabId)?.songId).toBe(DEMO_SAMPLES[1].songId);
    expect(db.listSongs({ userId: DEMO_USER_ID, page: 1, pageSize: 100 }).items.filter((x: { id: string }) => x.id === DEMO_SAMPLES[1].songId)).toHaveLength(1);
  });

  it('RT-F08 · conversão sem nota nem acorde: 422, nada é criado e a análise não é descontada', async () => {
    resetDemoAccount(db);
    const s = await loginDemo();
    const before = db.countSongsByUser(DEMO_USER_ID);
    const pcm = Buffer.alloc(22050 * 2); const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(22050, 24); h.writeUInt32LE(44100, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
    const silenceWav = Buffer.concat([h, pcm]).toString('base64');
    const r = await call('POST', '/api/music/convert', { title: 'Silêncio', notes: [], audioChords: [], mediaBase64: silenceWav, mediaFilename: 'silencio.wav' }, authHeaders(s));
    expect(r.status, JSON.stringify(r.json)).toBe(422);
    expect(r.json.reasonCode).toBe('NO_NOTES_DETECTED');
    expect(db.countSongsByUser(DEMO_USER_ID)).toBe(before);
    // só acordes lidos do áudio (trecho polifônico) também geram tab, com a análise registrada
    const c = await call('POST', '/api/music/convert', { title: 'Batida', notes: [], audioChords: [{ name: 'C', timestamp: 0, duration: 2, confidence: 0.9 }, { name: '<script>', timestamp: 2, duration: 1 }], polyphonicSegments: 2, instrument: 'guitar' }, authHeaders(s));
    expect(c.status).toBe(200);
    const tab = db.getTab(c.json.tab?.id ?? c.json.tabId)!;
    expect((tab.chords || []).map((x: { name: string }) => x.name)).toEqual(['C']);
    expect(tab.analysis).toMatchObject({ polyphonicSegments: 2, chordsFromAudio: 1, bpmEstimated: false, keyEstimated: false });
  });

  it('RT-R3-01 · conversão da demo respeita o teto de notas por tab e o total da conta', async () => {
    resetDemoAccount(db);
    const s = await loginDemo();
    const many = (k: number) => Array.from({ length: k }, (_, i) => ({ timestamp: i * 0.1, midi: 52 + (i % 12), duration: 0.09 }));
    const big = await call('POST', '/api/music/convert', { title: 'Grande', notes: many(DEMO_MAX_NOTES_PER_TAB + 1), instrument: 'guitar' }, authHeaders(s));
    expect(big.status).toBe(413);
    expect(big.json.reasonCode).toBe('DEMO_LIMIT');
    let ok = 0; let blocked = 0;
    for (let i = 0; i < Math.ceil(DEMO_MAX_TOTAL_NOTES / DEMO_MAX_NOTES_PER_TAB) + 2; i++) {
      const r = await call('POST', '/api/music/convert', { title: `Lote ${i}`, notes: many(DEMO_MAX_NOTES_PER_TAB), instrument: 'guitar' }, authHeaders(s));
      if (r.status === 200) ok++; else if (r.status === 413 || r.status === 429) blocked++;
    }
    expect(blocked).toBeGreaterThan(0);
    expect(db.countNotesByUser(DEMO_USER_ID)).toBeLessThanOrEqual(DEMO_MAX_TOTAL_NOTES);
    void ok;
    resetDemoAccount(db);
  });

  it('RT-R4-01 · abuso por todas as rotas de escrita: o que a demo guarda fica abaixo do teto de bytes', async () => {
    resetDemoAccount(db);
    const s = await loginDemo();
    const blob = 'x'.repeat(900_000);
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      statuses.push((await call('POST', '/api/tabs', { id: `tab_abuso_${i}`, title: 't', notes: [], lyrics: [{ time: 0, text: blob }], rhythm: { name: blob.slice(0, 200_000) } }, authHeaders(s))).status);
    }
    // sobrescrever um exemplo também conta
    statuses.push((await call('POST', '/api/tabs', { ...db.getTab(DEMO_SAMPLES[0].tabId), lyrics: [{ time: 0, text: blob }], measures: [blob] }, authHeaders(s))).status);
    for (let i = 0; i < 5; i++) {
      statuses.push((await call('POST', '/api/setlists', { name: `r${i}`, description: blob.slice(0, 400_000) }, authHeaders(s))).status);
    }
    expect(statuses).toContain(413);
    expect(db.footprintBytes(DEMO_USER_ID)).toBeLessThanOrEqual(DEMO_MAX_BYTES);
    // conta comum não é afetada pelo teto da demo
    const reg = await call('POST', '/api/auth/register', { email: `big${Date.now()}@example.com`, password: 'Senha-forte-123' });
    const big = await call('POST', '/api/tabs', { id: `tab_big_${Date.now()}`, title: 't', notes: [], lyrics: [{ time: 0, text: blob }] }, authHeaders(reg.session!));
    expect(big.status).toBe(200);
    resetDemoAccount(db);
  });

  it('RT-R4-02 · registros de idempotência expiram e são limitados por conta', () => {
    const old = new Date(Date.now() - 25 * 60 * 60_000).toISOString();
    db.saveIdempotencyRecord({ key: 'velho', userId: 'u_x', payloadHash: 'h', responseData: { big: 'x'.repeat(1000) }, createdAt: old });
    for (let i = 0; i < 60; i++) db.saveIdempotencyRecord({ key: `k${i}`, userId: 'u_x', payloadHash: 'h', responseData: {}, createdAt: new Date().toISOString() });
    const recs = (db as unknown as { data: { idempotencyRecords: { key: string; userId: string }[] } }).data.idempotencyRecords.filter((r) => r.userId === 'u_x');
    expect(recs.some((r) => r.key === 'velho')).toBe(false);
    expect(recs.length).toBe(50);
    expect(recs.some((r) => r.key === 'k59')).toBe(true);
  });
});
