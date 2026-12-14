// Auditoria adversarial — servidor em memória, cwd isolado em /tmp/audit/root
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PROJECT = '/home/claude/local/ontabs';
const ROOT = '/tmp/audit/root';
const DBFILE = '/tmp/audit/audit-db.json';
const ADMIN_SECRET = 'S'.repeat(40);
process.env.ONTABS_ADMIN_SECRET = ADMIN_SECRET;
process.env.ONTABS_ADMIN_EMAILS = 'boss@corp.test';

for (const f of fs.readdirSync('/tmp/audit')) if (f.startsWith('audit-db.json')) fs.rmSync(path.join('/tmp/audit', f));
fs.rmSync(path.join(ROOT, 'uploads'), { recursive: true, force: true });
fs.mkdirSync(path.join(ROOT, 'uploads', 'audio'), { recursive: true });

const realStore = JSON.parse(fs.readFileSync(path.join(PROJECT, 'data', 'ontabs-store.json'), 'utf8'));
process.chdir(ROOT);

const { dispatchApiRequest } = await import(PROJECT + '/src/server/routes.ts');
const { Database } = await import(PROJECT + '/src/server/db.ts');
const auth = await import(PROJECT + '/src/server/auth.ts');

const db = new Database(DBFILE);
const data = (db as any).data;
// importa (cópia, somente leitura) músicas/tabs de sistema do store real
data.songs = realStore.songs.filter((s: any) => s.userId === 'system');
data.tablatures = realStore.tablatures.filter((t: any) => t.userId === 'system');
db.save();

const now = new Date().toISOString();
function mkUser(id: string, email: string, role: string, extra: any = {}) {
  const { hash, salt } = auth.hashPassword('Password123!');
  db.createUser({ id, email, name: id, role, passwordHash: hash, salt, status: 'active', trialStartedAt: now,
    trialEndsAt: new Date(Date.now() + 7 * 864e5).toISOString(), trialConsumed: true, subscriptionStatus: 'none',
    planCode: 'pro', analysesThisMonth: 0, createdAt: now, updatedAt: now, ...extra } as any);
  return auth.createSessionForUser(db, id).token;
}
const tAlice = mkUser('usr_alice', 'alice@x.test', 'user');
const tBob = mkUser('usr_bob', 'bob@x.test', 'user');
const tAdmin = mkUser('usr_admin', 'admin1@x.test', 'admin');
const tAdmin2 = mkUser('usr_admin2', 'admin2@x.test', 'admin');
const tOwner = mkUser('usr_owner', 'owner@x.test', 'owner');
const tOwner2 = mkUser('usr_owner2', 'owner2@x.test', 'owner');
const tSusp = mkUser('usr_susp', 'susp@x.test', 'user', { status: 'suspended' });
mkUser('usr_pedro', 'pedro@ontabs.com', 'owner');

const server = http.createServer((req, res) => { dispatchApiRequest(req, res, db); });
await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
const port = (server.address() as any).port;
const BASE = `http://127.0.0.1:${port}`;

const results: string[] = [];
function log(s: string) { console.log(s); results.push(s); }

async function rq(method: string, p: string, opts: { token?: string; body?: any; raw?: string | Buffer; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  let body: any = undefined;
  if (opts.raw !== undefined) { body = opts.raw; headers['Content-Type'] = 'application/json'; }
  else if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers['Content-Type'] = 'application/json'; }
  // usa http cru para não normalizar o path
  return new Promise<{ status: number; text: string; ms: number }>((resolve) => {
    const t0 = performance.now();
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf8'), ms: performance.now() - t0 }));
    });
    r.on('error', (e) => resolve({ status: -1, text: String(e), ms: performance.now() - t0 }));
    if (body !== undefined) r.write(body);
    r.end();
  });
}
const snip = (t: string, n = 220) => t.replace(/\s+/g, ' ').slice(0, n);
async function T(label: string, method: string, p: string, opts: any = {}) {
  const r = await rq(method, p, opts);
  log(`[${label}] ${method} ${p.slice(0, 120)} -> ${r.status} (${r.ms.toFixed(0)}ms) ${snip(r.text)}`);
  return r;
}

const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(64)]).toString('base64');

// ===== Setup: recursos de Alice =====
log('=== SETUP ===');
const conv = await T('setup alice convert', 'POST', '/api/music/convert', { token: tAlice, body: { title: 'Alice priv', mediaBase64: MP3, mediaFilename: 'a.mp3', notes: [{ timestamp: 0, midi: 60 }] } });
const cj = JSON.parse(conv.text);
const aSong = cj.song.id, aTab = cj.tab.id;
const sl = await T('setup alice setlist', 'POST', '/api/setlists', { token: tAlice, body: { name: 'Alice SL', items: [] } });
const aSet = JSON.parse(sl.text).id;
await T('setup alice practice', 'POST', '/api/practice', { token: tAlice, body: { songId: aSong, score: 10, accuracy: 50 } });

// ===== 1. AUTORIZAÇÃO / POSSE =====
log('\n=== 1. AUTORIZAÇÃO E POSSE ===');
await T('1.1 bob GET song alice', 'GET', `/api/songs/${aSong}`, { token: tBob });
await T('1.2 bob GET song via tabId', 'GET', `/api/songs/${aTab}`, { token: tBob });
await T('1.3 bob GET tab alice', 'GET', `/api/tabs/${aTab}`, { token: tBob });
await T('1.4 bob GET tab via songId', 'GET', `/api/tabs/${aSong}`, { token: tBob });
await T('1.5 anon GET song alice', 'GET', `/api/songs/${aSong}`);
await T('1.6 bob GET song %2e%2e', 'GET', `/api/songs/%2e%2e/songs/${aSong}`, { token: tBob });
await T('1.7 bob GET song url-encoded id', 'GET', `/api/songs/${encodeURIComponent(aSong).replace('_', '%5F')}`, { token: tBob });
await T('1.8 bob DELETE song alice', 'DELETE', `/api/songs/${aSong}`, { token: tBob });
await T('1.9 bob audio alice', 'GET', `/api/media/audio/${aSong}`, { token: tBob });
await T('1.10 anon audio alice', 'GET', `/api/media/audio/${aSong}`);
await T('1.11 bob audio alice w/ ext', 'GET', `/api/media/audio/${aSong}.mp3`, { token: tBob });
await T('1.12 audio traversal %2e%2e', 'GET', `/api/media/audio/%2e%2e%2fuploads%2faudio%2f${aSong}`, { token: tBob });
await T('1.13 audio public dir w/ %2F', 'GET', `/api/media/audio/comparative%2Ffull_mix`);
await T('1.14 audio malformed % ', 'GET', `/api/media/audio/%E0%A4%A`);
await T('1.15 alice audio own (control)', 'GET', `/api/media/audio/${aSong}`, { token: tAlice });
await T('1.16 bob GET setlist alice', 'GET', `/api/setlists/${aSet}`, { token: tBob });
await T('1.17 bob PUT setlist alice', 'PUT', `/api/setlists/${aSet}`, { token: tBob, body: { name: 'pwn' } });
await T('1.18 bob DELETE setlist alice', 'DELETE', `/api/setlists/${aSet}`, { token: tBob });
await T('1.19 visitor "admin" PUT setlist', 'PUT', `/api/setlists/${aSet}`, { headers: { 'X-Visitor-Id': 'admin' }, body: { name: 'pwn' } });
await T('1.20 visitor "ADMIN" PUT setlist', 'PUT', `/api/setlists/${aSet}`, { headers: { 'X-Visitor-Id': 'ADMIN' }, body: { name: 'pwn' } });
await T('1.21 visitor = alice userId', 'GET', `/api/setlists/${aSet}`, { headers: { 'X-Visitor-Id': 'usr_alice' } });
await T('1.22 visitor "System" convert', 'POST', '/api/music/convert', { headers: { 'X-Visitor-Id': 'System' }, body: {} });
await T('1.23 bob practice list (should not include alice)', 'GET', '/api/practice', { token: tBob });
await T('1.24 bob POST /api/tabs overwrite alice tab', 'POST', '/api/tabs', { token: tBob, body: { id: aTab, notes: [] } });
await T('1.25 bob POST tab linking alice song', 'POST', '/api/tabs', { token: tBob, body: { id: 'tab_bob_link', songId: aSong, notes: [] } });
await T('1.26 bob overwrite system tab', 'POST', '/api/tabs', { token: tBob, body: { id: 'tab_mpb_carinhoso', notes: [] } });
await T('1.27 malformed token', 'GET', '/api/auth/me', { headers: { Authorization: 'Bearer ' + tAlice + 'x' } });
await T('1.28 token without Bearer', 'GET', '/api/auth/me', { headers: { Authorization: tAlice } });
await T('1.29 Bearer "undefined"', 'GET', '/api/auth/me', { headers: { Authorization: 'Bearer undefined' } });
// tab shadowing: bob cria tab cujo id = songId da alice / de sistema
await T('1.30 bob tab id=alice songId (shadow)', 'POST', '/api/tabs', { token: tBob, body: { id: aSong, notes: [{ evil: true }] } });
await T('1.31 alice GET /api/tabs/<her songId> after shadow', 'GET', `/api/tabs/${aSong}`, { token: tAlice });
await T('1.32 bob tab id=song_demo_canon_rock (shadow)', 'POST', '/api/tabs', { token: tBob, body: { id: 'song_demo_canon_rock', title: 'FAKE', notes: [] } });
await T('1.33 admin GET /api/tabs/song_demo_canon_rock', 'GET', '/api/tabs/song_demo_canon_rock', { token: tAdmin });

// ===== 2. MASS ASSIGNMENT / ESCALADA =====
log('\n=== 2. MASS ASSIGNMENT / ESCALADA ===');
const ma = await T('2.1 bob POST tab extra fields', 'POST', '/api/tabs', { token: tBob, raw: JSON.stringify({ id: 'tab_bob_ma', notes: [], userId: 'usr_alice', role: 'owner', provenance: { kind: 'OFFICIAL', verification: 'VERIFIED' }, verificationStatus: 'VERIFIED_OFFICIAL', createdAt: '2000-01-01', publicationStatus: 'PUBLIC', publicationPolicy: { status: 'PUBLIC', publiclyListable: true }, '__proto__': { polluted: 'yes' }, constructor: { prototype: { polluted2: 'yes' } } }) });
log(`   proto check: ({}).polluted=${(({}) as any).polluted} polluted2=${(({}) as any).polluted2}`);
log(`   stored tab userId=${db.getTab('tab_bob_ma')?.userId} provenance=${JSON.stringify((db.getTab('tab_bob_ma') as any)?.provenance)} keys=${Object.keys(db.getTab('tab_bob_ma') || {}).join(',')}`);
await T('2.2 bob PUT own setlist extra fields', 'PUT', `/api/setlists/${(JSON.parse((await rq('POST', '/api/setlists', { token: tBob, body: { name: 'b' } })).text)).id}`, { token: tBob, raw: JSON.stringify({ name: 'x', userId: 'system', createdAt: '1999', '__proto__': { userId: 'system' } }) });
const cv = await T('2.3 bob convert extra fields', 'POST', '/api/music/convert', { token: tBob, raw: JSON.stringify({ title: 't', userId: 'system', id: 'song_mpb_carinhoso', role: 'owner', provenance: 'X', verificationStatus: 'VERIFIED', '__proto__': { userId: 'system' } }) });
log(`   convert song.userId=${JSON.parse(cv.text).song?.userId} id=${JSON.parse(cv.text).song?.id}`);
await T('2.4 bob(user) set own role owner', 'POST', '/api/admin/users/usr_bob/role', { token: tBob, body: { role: 'owner' } });
await T('2.5 admin promote self->owner', 'POST', '/api/admin/users/usr_admin/role', { token: tAdmin, body: { role: 'owner' } });
await T('2.6 admin promote bob->admin', 'POST', '/api/admin/users/usr_bob/role', { token: tAdmin, body: { role: 'admin' } });
await T('2.7 admin promote bob->owner', 'POST', '/api/admin/users/usr_bob/role', { token: tAdmin, body: { role: 'owner' } });
await T('2.8 admin demote owner->user', 'POST', '/api/admin/users/usr_owner/role', { token: tAdmin, body: { role: 'user' } });
await T('2.9 admin demote admin2->user', 'POST', '/api/admin/users/usr_admin2/role', { token: tAdmin, body: { role: 'user' } });
await T('2.10 admin role " owner" variant', 'POST', '/api/admin/users/usr_bob/role', { token: tAdmin, body: { role: ['owner'] } });
await T('2.11 owner demote self', 'POST', '/api/admin/users/usr_owner/role', { token: tOwner, body: { role: 'user' } });
await T('2.12 owner demote owner2 (by design?)', 'POST', '/api/admin/users/usr_owner2/role', { token: tOwner, body: { role: 'user' } });
await T('2.13 admin role path w/ extra seg', 'POST', '/api/admin/users/usr_bob/role/role', { token: tAdmin, body: { role: 'user' } });
await T('2.14 bootstrap wrong key', 'POST', '/api/admin/bootstrap', { headers: { 'X-Ontabs-Admin-Key': 'nope' }, body: { email: 'bob@x.test', role: 'owner' } });
// bootstrap rate-limit bypass rotating visitor id
const bs: number[] = [];
for (let i = 0; i < 15; i++) bs.push((await rq('POST', '/api/admin/bootstrap', { headers: { 'X-Ontabs-Admin-Key': 'guess' + i, 'X-Visitor-Id': 'rot' + i }, body: { email: 'bob@x.test', role: 'owner' } })).status);
log(`[2.15 bootstrap 15 guesses rotating X-Visitor-Id] statuses=${bs.join(',')}`);
const bs2: number[] = [];
for (let i = 0; i < 15; i++) bs2.push((await rq('POST', '/api/admin/bootstrap', { headers: { 'X-Ontabs-Admin-Key': 'guess' + i }, body: { email: 'bob@x.test', role: 'owner' } })).status);
log(`[2.16 bootstrap 15 guesses SEM X-Visitor-Id] statuses=${bs2.join(',')}`);
const bs3: number[] = [];
for (let i = 0; i < 12; i++) bs3.push((await rq('POST', '/api/admin/bootstrap', { headers: { 'X-Ontabs-Admin-Key': 'guess' + i, 'X-Visitor-Id': 'fixedvis' }, body: { email: 'bob@x.test', role: 'owner' } })).status);
log(`[2.17 bootstrap 12 guesses mesmo X-Visitor-Id (controle)] statuses=${bs3.join(',')}`);
// M2M identity hijack
await T('2.18 M2M secret /me antes', 'GET', '/api/auth/me', { headers: { 'X-Ontabs-Admin-Secret': ADMIN_SECRET } });
const reg = await T('2.19 anon registra pedro.cto@ontabs.test', 'POST', '/api/auth/register', { body: { email: 'pedro.cto@ontabs.test', password: 'attackerpw1' } });
await T('2.20 M2M secret /me depois', 'GET', '/api/auth/me', { headers: { 'X-Ontabs-Admin-Secret': ADMIN_SECRET } });
await T('2.21 register e-mail de ONTABS_ADMIN_EMAILS (sem verificação)', 'POST', '/api/auth/register', { body: { email: 'BOSS@corp.test', password: 'attackerpw1' } });
await T('2.22 suspended user login', 'POST', '/api/auth/login', { body: { email: 'susp@x.test', password: 'Password123!' } });
await T('2.23 suspended user POST tab', 'POST', '/api/tabs', { token: tSusp, body: { id: 'tab_susp', notes: [] } });
await T('2.24 suspended user convert', 'POST', '/api/music/convert', { token: tSusp, body: {} });

// ===== 3. POLÍTICA DE PUBLICAÇÃO =====
log('\n=== 3. POLÍTICA DE PUBLICAÇÃO ===');
for (const id of ['song_mpb_carinhoso', 'song_demo_canon_rock', 'tab_mpb_carinhoso', 'tab_demo_canon_rock']) {
  await T(`3 anon GET /api/songs/${id}`, 'GET', `/api/songs/${id}`);
  await T(`3 bob GET /api/tabs/${id}`, 'GET', `/api/tabs/${id}`, { token: tBob });
}
await T('3.a anon tabs via songId', 'GET', '/api/tabs/song_mpb_carinhoso');
await T('3.b bob catalog includeRestricted=1', 'GET', '/api/catalog?includeRestricted=1', { token: tBob });
const cat = await rq('GET', '/api/catalog?includeRestricted=1');
const catJ = JSON.parse(cat.text);
log(`[3.c anon catalog includeRestricted=1] total=${catJ.totalAssets} ids=${catJ.assets.map((a: any) => a.id).join(',')}`);
const catAdmin = JSON.parse((await rq('GET', '/api/catalog?includeRestricted=1', { token: tAdmin })).text);
log(`[3.d admin catalog includeRestricted=1 (controle)] total=${catAdmin.totalAssets}`);
for (const q of ['?search=carinhoso', '?search=canon', '?search=&pageSize=100000&page=1', '?pageSize=-5&page=-100', '?page=99999999999999999999&pageSize=100', '?instrument=guitar&pageSize=100', '?search=c']) {
  const r = await rq('GET', '/api/songs' + q);
  const j = JSON.parse(r.text);
  log(`[3 anon list ${q}] ${r.status} total=${j.total} pageSize=${j.pageSize} ids=${(j.items || []).map((s: any) => s.id).join(',')}`);
}
const lb = JSON.parse((await rq('GET', '/api/songs?pageSize=100', { token: tBob })).text);
log(`[3 bob list all] total=${lb.total} ids=${lb.items.map((s: any) => s.id).join(',')}`);
await T('3.e anon audio quarantined id', 'GET', '/api/media/audio/song_mpb_carinhoso');
// política permite algum system song?
const pubSys = lb.items.filter((s: any) => s.userId === 'system').map((s: any) => s.id);
log(`   system songs listados p/ usuário comum: ${pubSys.join(',') || '(nenhum)'}`);
// setlist referenciando música em quarentena: conteúdo vaza?
await T('3.f bob setlist c/ item carinhoso', 'POST', '/api/setlists', { token: tBob, body: { name: 's', items: [{ songId: 'song_mpb_carinhoso' }] } });
await T('3.g bob practice carinhoso', 'POST', '/api/practice', { token: tBob, body: { songId: 'song_mpb_carinhoso', score: 1, accuracy: 1 } });
await T('3.h bob convert idempotency key reuse', 'POST', '/api/music/convert', { token: tBob, headers: { 'Idempotency-Key': 'k1' }, body: {} });

// ===== 4. ENTRADA E RECURSOS =====
log('\n=== 4. ENTRADA E RECURSOS ===');
const big = 'a'.repeat(11 * 1024 * 1024);
await T('4.1 body 11MB', 'POST', '/api/tabs', { token: tBob, raw: big });
await T('4.2 JSON inválido', 'POST', '/api/setlists', { token: tBob, raw: '{"name": ' });
await T('4.3 JSON null em /login', 'POST', '/api/auth/login', { raw: 'null' });
await T('4.4 JSON null em /setlists', 'POST', '/api/setlists', { token: tBob, raw: 'null' });
await T('4.5 JSON null em /convert', 'POST', '/api/music/convert', { token: tBob, raw: 'null' });
await T('4.6 bpm 1e309', 'POST', '/api/music/convert', { token: tBob, raw: '{"bpm":1e309}' });
await T('4.7 notes midi 1e309', 'POST', '/api/music/convert', { token: tBob, raw: '{"notes":[{"timestamp":0,"midi":1e309}]}' });
await T('4.8 durationSeconds "NaN"', 'POST', '/api/music/convert', { token: tBob, body: { durationSeconds: 'NaN' } });
await T('4.9 title 5000 chars', 'POST', '/api/music/convert', { token: tBob, body: { title: 'x'.repeat(5000) } });
await T('4.10 notes 50001', 'POST', '/api/music/convert', { token: tBob, body: { notes: Array.from({ length: 50001 }, (_, i) => ({ timestamp: i, midi: 60 })) } });
await T('4.11 notes 50000 (CPU)', 'POST', '/api/music/convert', { token: tBob, body: { notes: Array.from({ length: 50000 }, (_, i) => ({ timestamp: i % 10000, midi: 40 + (i % 40) })) } });
await T('4.12 tab notes conteúdo arbitrário/Infinity', 'POST', '/api/tabs', { token: tBob, raw: '{"id":"tab_bob_inf","notes":[{"timestamp":1e309,"fret":"<img src=x onerror=alert(1)>","stringNumber":-99}],"instrument":"<script>","sections":[{"x":"' + 'y'.repeat(2_000_000) + '"}],"tuning":"not-an-array"}' });
log(`   stored tab_bob_inf: notes=${JSON.stringify(db.getTab('tab_bob_inf')?.notes)} instrument=${db.getTab('tab_bob_inf')?.instrument} tuning=${JSON.stringify(db.getTab('tab_bob_inf')?.tuning)} sectionLen=${JSON.stringify(db.getTab('tab_bob_inf')?.sections).length}`);
await T('4.13 setlist items payload 2MB', 'POST', '/api/setlists', { token: tBob, body: { name: 'big', items: [{ songId: 'x', stageNotes: 'z'.repeat(2_000_000) }] } });
await T('4.14 mediaBase64 inválido', 'POST', '/api/music/convert', { token: tBob, body: { mediaBase64: '!!!!@@@@', mediaFilename: 'a.mp3' } });
await T('4.15 mediaFilename traversal', 'POST', '/api/music/convert', { token: tBob, body: { mediaBase64: MP3, mediaFilename: '../../../../tmp/audit/pwned.mp3' } });
log(`   /tmp/audit/pwned.mp3 existe? ${fs.existsSync('/tmp/audit/pwned.mp3')}; uploads/audio: ${fs.readdirSync(path.join(ROOT, 'uploads', 'audio')).join(',')}`);
await T('4.16 mediaFilename spoof .mp3 c/ conteúdo HTML', 'POST', '/api/music/convert', { token: tBob, body: { mediaBase64: Buffer.from('<html><script>alert(1)</script></html>').toString('base64'), mediaFilename: 'x.mp3' } });
await T('4.17 polyglot ID3+HTML', 'POST', '/api/music/convert', { token: tBob, body: { mediaBase64: Buffer.from('ID3\x00\x00<html><script>alert(1)</script></html>').toString('base64'), mediaFilename: 'x.mp3' } });
await T('4.18 media/validate traversal filename', 'POST', '/api/media/validate', { body: { filename: '..\\..\\x/../../etc/passwd.mp3', dataBase64: MP3 } });
const before = fs.readdirSync(path.join(ROOT, 'uploads')).length;
for (let i = 0; i < 20; i++) await rq('POST', '/api/media/validate', { body: { filename: 'a.mp3', dataBase64: MP3 } });
log(`[4.19 20x /api/media/validate anônimo sem X-Visitor-Id] dirs em uploads/: antes=${before} depois=${fs.readdirSync(path.join(ROOT, 'uploads')).length}`);
// free-use bypass
const fu: number[] = [];
for (let i = 0; i < 5; i++) fu.push((await rq('POST', '/api/music/convert', { body: { mediaBase64: MP3, mediaFilename: 'a.mp3' } })).status);
log(`[4.20 5x convert anônimo sem X-Visitor-Id (cota gratuita única)] statuses=${fu.join(',')} arquivos em uploads/audio=${fs.readdirSync(path.join(ROOT, 'uploads', 'audio')).length}`);
const fu2: number[] = [];
for (let i = 0; i < 3; i++) fu2.push((await rq('POST', '/api/music/convert', { headers: { 'X-Visitor-Id': 'fixedvisitor1' }, body: {} })).status);
log(`[4.21 3x convert mesmo X-Visitor-Id (controle)] statuses=${fu2.join(',')}`);
await T('4.22 consume-free de outro visitante (sem auth)', 'POST', '/api/entitlement/consume-free', { headers: { 'X-Visitor-Id': 'victimvisitor' } });
await T('4.23 victim visitor convert depois', 'POST', '/api/music/convert', { headers: { 'X-Visitor-Id': 'victimvisitor' }, body: {} });
await T('4.24 Range inválido', 'GET', `/api/media/audio/${aSong}`, { token: tAlice, headers: { Range: 'bytes=-5' } });
await T('4.25 Range ok', 'GET', `/api/media/audio/${aSong}`, { token: tAlice, headers: { Range: 'bytes=0-3' } });

// ===== 5. RATE LIMIT =====
log('\n=== 5. RATE LIMIT ===');
// timing de enumeração
const tNo: number[] = [], tYes: number[] = [];
for (let i = 0; i < 4; i++) { tNo.push((await rq('POST', '/api/auth/login', { body: { email: `ghost${i}@x.test`, password: 'wrongpass' } })).ms); }
for (let i = 0; i < 4; i++) { tYes.push((await rq('POST', '/api/auth/login', { body: { email: 'owner@x.test', password: 'wrongpass' + i } })).ms); }
log(`[5.1 timing login] inexistente ms=${tNo.map((x) => x.toFixed(1)).join(',')} | existente(senha errada) ms=${tYes.map((x) => x.toFixed(1)).join(',')}`);
await T('5.2 register e-mail existente (enumeração)', 'POST', '/api/auth/register', { body: { email: 'ALICE@x.test', password: 'whatever12' } });
// lockout por conta
const lk: string[] = [];
for (let i = 0; i < 10; i++) lk.push(String((await rq('POST', '/api/auth/login', { body: { email: 'alice@x.test', password: 'bad' + i } })).status));
log(`[5.3 10 senhas erradas alice] ${lk.join(',')}`);
await T('5.4 alice senha CORRETA após 10 erros (lockout de conta)', 'POST', '/api/auth/login', { body: { email: 'alice@x.test', password: 'Password123!' } });
await T('5.5 variação de caixa ALICE@X.TEST', 'POST', '/api/auth/login', { body: { email: 'ALICE@X.TEST', password: 'Password123!' } });
await T('5.6 e-mail com espaço " alice@x.test"', 'POST', '/api/auth/login', { body: { email: ' alice@x.test', password: 'Password123!' } });
await T('5.7 e-mail com unicode (K kelvin) aLice', 'POST', '/api/auth/login', { body: { email: 'alice@x.test\u0000', password: 'Password123!' } });
// esgota limite por IP
const ip: number[] = [];
for (let i = 0; i < 15; i++) ip.push((await rq('POST', '/api/auth/login', { body: { email: `ipburn${i}@x.test`, password: 'x' } })).status);
log(`[5.8 login burst por IP] ${ip.join(',')}`);
await T('5.9 login c/ X-Forwarded-For diferente após limite', 'POST', '/api/auth/login', { headers: { 'X-Forwarded-For': '9.9.9.9', 'X-Real-IP': '9.9.9.9' }, body: { email: 'bob@x.test', password: 'Password123!' } });
const rg: number[] = [];
for (let i = 0; i < 22; i++) rg.push((await rq('POST', '/api/auth/register', { headers: { 'X-Forwarded-For': `10.0.0.${i}` }, body: { email: `burst${i}@x.test`, password: 'password123' } })).status);
log(`[5.10 22 registros c/ X-Forwarded-For variando] ${rg.join(',')}`);

server.close();
fs.writeFileSync('/tmp/audit/audit-output.txt', results.join('\n') + '\n');
process.exit(0);
