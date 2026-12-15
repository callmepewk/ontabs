// Properties 4 (expiry/renewal/legacy), 7 (quotas, song limit, visitor reassignment, races, idempotency), 10 (concurrency).
import fs from 'node:fs';
import crypto from 'node:crypto';
import { startServer, cookieJar, req, makeRecorder, NOTES } from './lib.mjs';

const R = makeRecorder('B_quota_session_time');
const ENV = { ONTABS_REGISTER_LIMIT_PER_HOUR: '1000' }; // anon convert limit left at its DEFAULT (3/day/IP)
let S = await startServer(ENV);
const tmp = S.tmp;
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const readDb = () => JSON.parse(fs.readFileSync(S.dbPath, 'utf8'));
async function restartWith(mutator) { await S.stop(); const d = readDb(); mutator(d); fs.writeFileSync(S.dbPath, JSON.stringify(d)); S = await startServer(ENV, { tmp }); }
const conv = (jar, title, extra = {}) => req(S.base, 'POST', '/api/music/convert', { jar, body: { title, notes: NOTES }, ...extra });

try {
  // ---- setup: free-plan user (trial expired) ----
  const U = cookieJar();
  await req(S.base, 'POST', '/api/auth/register', { jar: U, body: { email: 'free@rt.test', password: 'freepass123' } });
  const W = cookieJar();
  await req(S.base, 'POST', '/api/auth/register', { jar: W, body: { email: 'race@rt.test', password: 'racepass123' } });
  const uId = readDb().users.find((u) => u.email === 'free@rt.test').id;
  const wId = readDb().users.find((u) => u.email === 'race@rt.test').id;
  const past = new Date(Date.now() - 86400000).toISOString();
  await restartWith((d) => { for (const u of d.users) { u.trialEndsAt = past; u.planCode = 'free'; } });
  const me = await req(S.base, 'GET', '/api/entitlement/status', { jar: U });
  R.note('Q00', 'free user entitlement after trial expiry', { state: me.json?.accessState, maxSongs: me.json?.plan?.maxSongs, analyses: me.json?.plan?.analysesPerMonth });

  const c1 = await conv(U, 'first');
  const c2 = await conv(U, 'second');
  const a1 = readDb().users.find((u) => u.id === uId).analysesThisMonth;
  R.check('Q01', 'free plan: 2nd song blocked with SONG_LIMIT_REACHED and analysis quota not consumed', c1.status === 200 && c2.status === 403 && c2.json?.reasonCode === 'SONG_LIMIT_REACHED' && a1 === 1, { c1: c1.status, c2: c2.status, reason: c2.json?.reasonCode, analysesThisMonth: a1 });
  const t1 = await req(S.base, 'POST', '/api/tabs', { jar: U, body: { id: 'tab_rt_import_1', title: 'imported', notes: [] } });
  R.check('Q02', 'free plan: importing a tab (creates song) blocked at limit', t1.status === 403 && t1.json?.reasonCode === 'SONG_LIMIT_REACHED', { status: t1.status, body: t1.json });

  // ---- visitor -> account reassignment bypass (HD-07) ----
  const visitors = ['rtvisitor_aaa', 'rtvisitor_bbb', 'rtvisitor_ccc'];
  const vres = [];
  for (const v of visitors) vres.push((await req(S.base, 'POST', '/api/music/convert', { headers: { 'X-Visitor-Id': v }, body: { title: `visitor ${v}`, notes: NOTES } })).status);
  const before = readDb().songs.filter((s) => s.userId === uId).length;
  for (const v of visitors) {
    // the logged-in user simply logs in again from the "visitor" browser state (X-Visitor-Id header as the SPA sends it)
    const L = cookieJar();
    await req(S.base, 'POST', '/api/auth/login', { jar: L, headers: { 'X-Visitor-Id': v }, body: { email: 'free@rt.test', password: 'freepass123' } });
  }
  const after = readDb().songs.filter((s) => s.userId === uId).length;
  const list = await req(S.base, 'GET', '/api/songs?pageSize=100', { jar: U });
  // re-login invalidates nothing for jar U (different browser), so U can still list
  R.check('Q03', 'free plan (maxSongs=1) cannot end up with more songs via visitor conversions + login reassignment', after <= 1, { visitorConvertStatuses: vres, songsBeforeLogin: before, songsAfterLogin: after, listedTotal: list.json?.total, limit: 1 });
  const ent = await req(S.base, 'GET', '/api/auth/me', { jar: U });
  R.note('Q03b', 'analysesThisMonth after visitor conversions reassigned (visitor conversions are not charged to the account quota)', { analysesThisMonth: ent.json?.user?.analysesThisMonth });

  // ---- anon per-IP cap & visitor single free use ----
  const v4 = await req(S.base, 'POST', '/api/music/convert', { headers: { 'X-Visitor-Id': 'rtvisitor_ddd' }, body: { title: 'v4', notes: NOTES } });
  R.check('Q04', '4th anonymous conversion from same IP in a day -> 429 (default 3/day)', v4.status === 429, v4.status);

  // ---- user race at the song limit ----
  const par = await Promise.all(Array.from({ length: 10 }, (_, i) => conv(W, `race ${i}`)));
  const wSongs = readDb().songs.filter((s) => s.userId === wId).length;
  const wAnalyses = readDb().users.find((u) => u.id === wId).analysesThisMonth;
  R.check('Q05', '10 parallel converts by a free user at 0 songs create exactly 1 song', wSongs === 1, { statuses: par.map((p) => p.status), songs: wSongs, analysesThisMonth: wAnalyses });

  // ---- idempotency ----
  await req(S.base, 'DELETE', `/api/songs/${readDb().songs.find((s) => s.userId === wId).id}`, { jar: W });
  const k = 'rt-idem-1';
  const i1 = await conv(W, 'idem', { headers: { 'Idempotency-Key': k } });
  const i2 = await conv(W, 'idem', { headers: { 'Idempotency-Key': k } });
  const i3 = await conv(W, 'idem-different', { headers: { 'Idempotency-Key': k } });
  const wSongs2 = readDb().songs.filter((s) => s.userId === wId).length;
  R.check('Q06', 'idempotent replay does not create a 2nd song; same key different payload -> 409', i1.status === 200 && i2.status === 200 && i2.headers['idempotent-replayed'] === 'true' && i3.status === 409 && wSongs2 === 1, { i1: i1.status, i2: i2.status, i3: i3.status, songs: wSongs2 });

  // ---- monthly analyses quota (free 5/month) via delete+recreate ----
  const statuses = [];
  for (let i = 0; i < 6; i++) {
    const own = readDb().songs.filter((s) => s.userId === wId);
    for (const s of own) await req(S.base, 'DELETE', `/api/songs/${s.id}`, { jar: W });
    statuses.push((await conv(W, `q${i}`)).status);
  }
  const wAn = readDb().users.find((u) => u.id === wId).analysesThisMonth;
  R.check('Q07', 'free monthly analyses quota (5) enforced even when deleting songs to stay under song limit', statuses.filter((s) => s === 200).length <= 5 - Math.max(0, (wAnalyses || 0) - 0) + 5 && wAn <= 5 && statuses.includes(403), { statuses, analysesThisMonth: wAn });

  // ---- visitor same-id race (single free use) on a fresh server (fresh per-IP bucket) ----
  await S.stop();
  S = await startServer({ ...ENV });
  const vr = await Promise.all(Array.from({ length: 3 }, () => req(S.base, 'POST', '/api/music/convert', { headers: { 'X-Visitor-Id': 'rtvisitor_race' }, body: { title: 'vr', notes: NOTES } })));
  const vSongs = readDb().songs.filter((s) => s.userId === 'vis_rtvisitor_race').length;
  R.check('Q08', 'visitor single free use holds under 3 parallel requests with the same X-Visitor-Id', vSongs <= 1, { statuses: vr.map((x) => x.status), songsCreated: vSongs });

  // ---- session expiry / renewal / legacy ----
  const T = cookieJar();
  await req(S.base, 'POST', '/api/auth/register', { jar: T, body: { email: 'time@rt.test', password: 'timepass123' } });
  const tok = T.jar.ontabs_session; const h = sha(tok);
  const now = Date.now();
  await (async () => { const s0 = S; await s0.stop(); const d = JSON.parse(fs.readFileSync(s0.dbPath, 'utf8')); const s = d.sessions.find((x) => x.token === h); s.createdAt = new Date(now - 29.5 * 86400000).toISOString(); s.lastRenewedAt = new Date(now - 2 * 3600000).toISOString(); s.expiresAt = new Date(now + 3600000).toISOString(); fs.writeFileSync(s0.dbPath, JSON.stringify(d)); S = await startServer(ENV, { tmp: s0.tmp }); })();
  const rn = await req(S.base, 'GET', '/api/auth/me', { jar: T });
  const sess = readDb().sessions.find((x) => x.token === h);
  const cap = new Date(sess.createdAt).getTime() + 30 * 86400000;
  const maxAge = Number(/Max-Age=(\d+)/.exec(rn.setCookies.join(';'))?.[1]);
  R.check('T01', 'sliding renewal at day 29.5 is capped at createdAt+30d (DB and cookie Max-Age)', rn.status === 200 && new Date(sess.expiresAt).getTime() <= cap + 1000 && maxAge <= 0.5 * 86400 + 60, { expiresAt: sess.expiresAt, cap: new Date(cap).toISOString(), cookieMaxAge: maxAge });
  // past absolute cap
  await (async () => { const s0 = S; await s0.stop(); const d = JSON.parse(fs.readFileSync(s0.dbPath, 'utf8')); const s = d.sessions.find((x) => x.token === h); s.createdAt = new Date(now - 31 * 86400000).toISOString(); s.expiresAt = new Date(now - 60000).toISOString(); fs.writeFileSync(s0.dbPath, JSON.stringify(d)); S = await startServer(ENV, { tmp: s0.tmp }); })();
  const ex = await req(S.base, 'GET', '/api/auth/me', { jar: T });
  R.check('T02', 'session past expiry (31 days old) rejected and purged', ex.status === 401 && !readDb().sessions.some((x) => x.token === h), { status: ex.status });
  // legacy sessions
  const legacyTok = 'd'.repeat(64); const legacyTok2 = 'e'.repeat(64);
  await (async () => { const s0 = S; await s0.stop(); const d = JSON.parse(fs.readFileSync(s0.dbPath, 'utf8')); const uid = d.users[0].id; d.sessions.push({ token: sha(legacyTok), userId: uid, createdAt: new Date().toISOString(), expiresAt: new Date(now + 86400000).toISOString() }); d.sessions.push({ token: legacyTok2, userId: uid, createdAt: new Date().toISOString(), expiresAt: new Date(now + 86400000).toISOString(), csrfHash: 'x' }); fs.writeFileSync(s0.dbPath, JSON.stringify(d)); S = await startServer(ENV, { tmp: s0.tmp }); })();
  const l1 = await req(S.base, 'GET', '/api/auth/me', { headers: { cookie: `ontabs_session=${legacyTok}` } });
  const l2 = await req(S.base, 'GET', '/api/auth/me', { headers: { cookie: `ontabs_session=${legacyTok2}` } });
  R.check('T03', 'legacy hashed session without csrfHash rejected; plaintext-stored legacy token rejected', l1.status === 401 && l2.status === 401, { hashedNoCsrf: l1.status, plaintext: l2.status });
  // renewal not more than once per hour; renewal does not extend when within interval
  const T2 = cookieJar();
  await req(S.base, 'POST', '/api/auth/login', { jar: T2, body: { email: 'time@rt.test', password: 'timepass123' } });
  const e0 = readDb().sessions.find((x) => x.token === sha(T2.jar.ontabs_session)).expiresAt;
  for (let i = 0; i < 20; i++) await req(S.base, 'GET', '/api/auth/me', { jar: T2 });
  const e1 = readDb().sessions.find((x) => x.token === sha(T2.jar.ontabs_session)).expiresAt;
  R.check('T04', 'rapid requests do not extend expiry (renewal at most hourly)', e0 === e1, { e0, e1 });

  // ---- concurrency / persistence ----
  const regs = await Promise.all(Array.from({ length: 40 }, (_, i) => req(S.base, 'POST', '/api/auth/register', { body: { email: `p${i}@rt.test`, password: 'parallel123' } })));
  await new Promise((r) => setTimeout(r, 300));
  const d2 = readDb();
  const okRegs = regs.filter((r) => r.status === 201).length;
  const dupEmails = await Promise.all(Array.from({ length: 10 }, () => req(S.base, 'POST', '/api/auth/register', { body: { email: 'same@rt.test', password: 'parallel123' } })));
  const sameCount = readDb().users.filter((u) => u.email === 'same@rt.test').length;
  R.check('H01', '40 parallel registrations all persisted; DB is valid JSON; no .tmp leftovers; duplicate e-mail race yields 1 account', okRegs === 40 && d2.users.filter((u) => /^p\d+@rt\.test$/.test(u.email)).length === 40 && sameCount === 1 && !fs.readdirSync(tmp).some((f) => f.endsWith('.tmp')), { okRegs, sameCount, dupStatuses: dupEmails.map((x) => x.status) });
  const caseDup = await req(S.base, 'POST', '/api/auth/register', { body: { email: 'SAME@rt.test', password: 'parallel123' } });
  R.note('H02', 'e-mail uniqueness is case-sensitive?', { status: caseDup.status });
} finally {
  await S.stop();
  fs.copyFileSync(S.logFile, '/home/claude/redteam_out_r2/raw/B_server.log');
  R.save();
}
