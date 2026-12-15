// Properties 1-5, 9: session, CSRF, authz, IDOR, static exposure, upload, secrets in responses/DB/log.
import fs from 'node:fs';
import path from 'node:path';
import { startServer, cookieJar, req, wav, makeRecorder, NOTES } from './lib.mjs';

const R = makeRecorder('A_session_authz');
const S = await startServer({ ONTABS_REGISTER_LIMIT_PER_HOUR: '1000', ONTABS_ANON_CONVERT_PER_DAY: '1000', ONTABS_ADMIN_SECRET: 'rt-admin-secret-0123456789abcdef', ONTABS_M2M_USER_ID: undefined });
const B = S.base;
try {
  // ---------- registration / cookie attributes ----------
  const A = cookieJar();
  const reg = await req(B, 'POST', '/api/auth/register', { jar: A, body: { email: 'alice@rt.test', password: 'alicepass123', name: 'Alice' } });
  R.check('S01', 'register returns 201 and sets ontabs_session + ontabs_csrf', reg.status === 201 && A.jar.ontabs_session && A.jar.ontabs_csrf, { status: reg.status, setCookies: reg.setCookies });
  const sc = reg.setCookies.join(' | ');
  R.check('S02', 'session cookie is HttpOnly; SameSite=Strict; Path=/', /ontabs_session=[a-f0-9]{64}; Path=\/; Max-Age=\d+; SameSite=Strict; HttpOnly/.test(sc), sc);
  R.check('S03', 'csrf cookie is NOT HttpOnly (readable by page) and SameSite=Strict', /ontabs_csrf=[a-f0-9]{64}; Path=\/; Max-Age=\d+; SameSite=Strict(?!; HttpOnly)/.test(sc), sc);
  const maxAge = Number(/ontabs_session=[^;]+; Path=\/; Max-Age=(\d+)/.exec(sc)?.[1]);
  R.check('S04', 'session Max-Age ~= 7 days', Math.abs(maxAge - 7 * 86400) < 120, { maxAge });
  R.check('S05', 'register body does not contain session token', !reg.text.includes(A.jar.ontabs_session), { bodyKeys: Object.keys(reg.json || {}) });
  R.check('S06', 'no Secure attribute on plain http without trusted proxy (expected)', !/Secure/.test(sc), sc);

  // ---------- Bearer no longer accepted ----------
  const bearer = await req(B, 'GET', '/api/auth/me', { headers: { Authorization: `Bearer ${A.jar.ontabs_session}` } });
  R.check('S07', 'Authorization: Bearer <session> is rejected (401)', bearer.status === 401, { status: bearer.status });
  const me = await req(B, 'GET', '/api/auth/me', { jar: A });
  R.check('S08', 'cookie session works for /api/auth/me', me.status === 200 && me.json?.user?.email === 'alice@rt.test', { status: me.status });

  // ---------- CSRF ----------
  const noCsrf = await req(B, 'POST', '/api/setlists', { jar: A, csrf: false, body: { name: 'x' } });
  R.check('C01', 'cookie-auth POST without X-CSRF-Token -> 403', noCsrf.status === 403, { status: noCsrf.status, body: noCsrf.json });
  const wrong = await req(B, 'POST', '/api/setlists', { jar: A, headers: { 'X-CSRF-Token': 'a'.repeat(64) }, body: { name: 'x' } });
  R.check('C02', 'wrong CSRF token -> 403', wrong.status === 403, { status: wrong.status });
  const Bob = cookieJar();
  await req(B, 'POST', '/api/auth/register', { jar: Bob, body: { email: 'bob@rt.test', password: 'bobpass1234' } });
  const cross = await req(B, 'POST', '/api/setlists', { jar: A, headers: { 'X-CSRF-Token': Bob.jar.ontabs_csrf }, body: { name: 'x' } });
  R.check('C03', "another user's valid CSRF token is not accepted for Alice's session", cross.status === 403, { status: cross.status });
  const textPlain = await req(B, 'POST', '/api/setlists', { jar: A, csrf: false, headers: { 'Content-Type': 'text/plain' }, rawBody: '{"name":"csrf-form"}' });
  R.check('C04', 'text/plain (HTML form style) JSON body without token -> 403', textPlain.status === 403, { status: textPlain.status });
  const formEnc = await req(B, 'POST', '/api/setlists', { jar: A, csrf: false, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, rawBody: 'name=x' });
  R.check('C05', 'form-urlencoded without token -> 403', formEnc.status === 403, { status: formEnc.status });
  const evilOrigin = await req(B, 'POST', '/api/setlists', { jar: A, headers: { Origin: 'https://evil.example' }, body: { name: 'x' } });
  R.check('C06', 'valid token but foreign Origin -> 403', evilOrigin.status === 403, { status: evilOrigin.status });
  const nullOrigin = await req(B, 'POST', '/api/setlists', { jar: A, headers: { Origin: 'null' }, body: { name: 'x' } });
  R.check('C07', 'Origin: null -> 403', nullOrigin.status === 403, { status: nullOrigin.status });
  const override = await req(B, 'GET', '/api/setlists', { jar: A, csrf: false, headers: { 'X-HTTP-Method-Override': 'POST' } });
  R.check('C08', 'X-HTTP-Method-Override is ignored (GET stays read-only, nothing created)', override.status === 200 && Array.isArray(override.json) && override.json.length === 0, { status: override.status, len: override.json?.length });
  const del = await req(B, 'DELETE', '/api/songs/song_demo_canon_rock', { jar: A, csrf: false });
  R.check('C09', 'DELETE without token -> 403', del.status === 403, { status: del.status });
  const put = await req(B, 'PUT', '/api/setlists/whatever', { jar: A, csrf: false, body: {} });
  R.check('C10', 'PUT without token -> 403', put.status === 403, { status: put.status });
  const patch = await req(B, 'PATCH', '/api/setlists', { jar: A, csrf: false, body: {} });
  R.check('C11', 'PATCH (unknown method) without token is rejected before routing', patch.status === 403, { status: patch.status });
  const logoutNoCsrf = await req(B, 'POST', '/api/auth/logout', { jar: cookieJar(), csrf: false, headers: { cookie: `ontabs_session=${A.jar.ontabs_session}; ontabs_csrf=${A.jar.ontabs_csrf}` } });
  const stillIn = await req(B, 'GET', '/api/auth/me', { jar: A });
  R.check('C12', 'forced logout (logout CSRF) without token is rejected; session stays valid', logoutNoCsrf.status === 403 && stillIn.status === 200, { logout: logoutNoCsrf.status, me: stillIn.status });
  const acctDel = await req(B, 'POST', '/api/account/delete', { jar: A, csrf: false, body: { confirm: 'EXCLUIR MINHA CONTA', password: 'alicepass123' } });
  R.check('C13', 'account delete without token -> 403', acctDel.status === 403, { status: acctDel.status });
  // csrf header array / duplicate header
  const dupHeader = await fetch(B + '/api/setlists', { method: 'POST', headers: [['cookie', A.header()], ['x-csrf-token', 'f'.repeat(64)], ['x-csrf-token', A.jar.ontabs_csrf], ['content-type', 'application/json']], body: '{"name":"dup"}' });
  R.check('C14', 'duplicate X-CSRF-Token headers (bad, good) are not accepted', dupHeader.status === 403, { status: dupHeader.status });
  // Cookie tossing: attacker-planted second ontabs_session placed first
  const tossing = await req(B, 'GET', '/api/auth/me', { headers: { cookie: `ontabs_session=${Bob.jar.ontabs_session}; ontabs_session=${A.jar.ontabs_session}` } });
  R.note('C15', 'duplicate ontabs_session cookies: first one wins (an attacker able to toss a cookie that sorts first controls the identity; no __Host- prefix)', { status: tossing.status, user: tossing.json?.user?.email });

  // ---------- login CSRF and rotation ----------
  const loginEvil = await req(B, 'POST', '/api/auth/login', { headers: { Origin: 'https://evil.example', 'Content-Type': 'text/plain' }, rawBody: JSON.stringify({ email: 'bob@rt.test', password: 'bobpass1234' }) });
  R.check('L01', 'login CSRF from foreign Origin -> 403 (no cookie set)', loginEvil.status === 403 && !loginEvil.setCookies.length, { status: loginEvil.status, setCookies: loginEvil.setCookies });
  const regEvil = await req(B, 'POST', '/api/auth/register', { headers: { Origin: 'https://evil.example' }, body: { email: 'csrfreg@rt.test', password: 'xxxxxxxx1' } });
  R.check('L02', 'register CSRF from foreign Origin -> 403', regEvil.status === 403, { status: regEvil.status });
  const oldAlice = A.jar.ontabs_session; const oldCsrf = A.jar.ontabs_csrf;
  const relog = await req(B, 'POST', '/api/auth/login', { jar: A, body: { email: 'alice@rt.test', password: 'alicepass123' } });
  const oldUse = await req(B, 'GET', '/api/auth/me', { headers: { cookie: `ontabs_session=${oldAlice}` } });
  R.check('L03', 'login rotates token and kills the previous session of this browser', relog.status === 200 && A.jar.ontabs_session !== oldAlice && A.jar.ontabs_csrf !== oldCsrf && oldUse.status === 401, { relog: relog.status, oldSessionStatus: oldUse.status });
  R.check('L04', 'login response body has csrfToken but not the session token', relog.json?.csrfToken && !relog.text.includes(A.jar.ontabs_session), { keys: Object.keys(relog.json || {}) });
  // Fixation: attacker-chosen (unknown to server) cookie value is never adopted
  const fixed = 'c'.repeat(64);
  const fixLogin = await req(B, 'POST', '/api/auth/login', { headers: { cookie: `ontabs_session=${fixed}`, 'Content-Type': 'application/json' }, rawBody: JSON.stringify({ email: 'bob@rt.test', password: 'bobpass1234' }) });
  const fixUse = await req(B, 'GET', '/api/auth/me', { headers: { cookie: `ontabs_session=${fixed}` } });
  R.check('L05', 'session fixation: pre-set cookie value is not adopted at login', fixLogin.status === 200 && fixUse.status === 401 && !fixLogin.setCookies.join().includes(fixed), { fixUse: fixUse.status });
  // brute force rate limit on login
  let last = 0; for (let i = 0; i < 12; i++) last = (await req(B, 'POST', '/api/auth/login', { body: { email: 'bob@rt.test', password: 'wrong' + i } })).status;
  const afterBrute = await req(B, 'POST', '/api/auth/login', { body: { email: 'bob@rt.test', password: 'bobpass1234' } });
  R.check('L06', 'login brute force is throttled per account+IP (correct password also blocked after limit)', last === 429 && afterBrute.status === 429, { last, afterBrute: afterBrute.status });

  // ---------- logout ----------
  const C = cookieJar();
  await req(B, 'POST', '/api/auth/register', { jar: C, body: { email: 'carol@rt.test', password: 'carolpass12' } });
  const cSess = C.jar.ontabs_session;
  const lo = await req(B, 'POST', '/api/auth/logout', { jar: C });
  const after = await req(B, 'GET', '/api/auth/me', { headers: { cookie: `ontabs_session=${cSess}` } });
  R.check('O01', 'logout invalidates session server-side and clears cookies', lo.status === 200 && after.status === 401 && lo.setCookies.some((c) => /ontabs_session=; .*Max-Age=0/.test(c)), { lo: lo.status, after: after.status, sc: lo.setCookies });

  // ---------- IDOR / isolation ----------
  const conv = await req(B, 'POST', '/api/music/convert', { jar: A, body: { title: 'Alice private', notes: NOTES, mediaBase64: wav().toString('base64'), mediaFilename: 'a.wav' } });
  R.check('I00', 'Alice converts a song with audio', conv.status === 200, { status: conv.status, err: conv.json?.error });
  const songId = conv.json?.song?.id; const tabId = conv.json?.tab?.id;
  const bobLogin = cookieJar(); // Bob is rate-limited on login above; use a fresh account
  await req(B, 'POST', '/api/auth/register', { jar: bobLogin, body: { email: 'mallory@rt.test', password: 'mallory1234' } });
  const M = bobLogin;
  const g1 = await req(B, 'GET', `/api/songs/${songId}`, { jar: M });
  const g2 = await req(B, 'GET', `/api/tabs/${tabId}`, { jar: M });
  const g3 = await req(B, 'GET', `/api/songs/${tabId}`, { jar: M });
  const g4 = await req(B, 'GET', `/api/media/audio/${songId}`, { jar: M });
  const g5 = await req(B, 'GET', `/api/media/audio/${songId}`, {});
  const g6 = await req(B, 'DELETE', `/api/songs/${songId}`, { jar: M });
  const g7 = await req(B, 'POST', '/api/tabs', { jar: M, body: { id: tabId, title: 'pwn', notes: [] } });
  const g8 = await req(B, 'POST', '/api/tabs', { jar: M, body: { id: 'tab_mallory_1', songId, title: 'link', notes: [] } });
  const g9 = await req(B, 'GET', `/api/songs?pageSize=100`, { jar: M });
  const g10 = await req(B, 'GET', `/api/media/audio/${songId}.wav`, { jar: M });
  const g11 = await req(B, 'GET', `/api/songs/${songId}`, { headers: { 'X-Visitor-Id': alicePseudo() } });
  function alicePseudo() { return 'usr_' + (me.json?.user?.id || '').slice(4); }
  R.check('I01', 'other user cannot read song (403)', g1.status === 403, g1.status);
  R.check('I02', 'other user cannot read tab (403)', g2.status === 403, g2.status);
  R.check('I03', 'other user cannot resolve song via tabId (403)', g3.status === 403, g3.status);
  R.check('I04', 'other user cannot stream private audio (404)', g4.status === 404, g4.status);
  R.check('I05', 'anonymous cannot stream private audio (404)', g5.status === 404, g5.status);
  R.check('I06', 'other user cannot delete song', g6.status === 403, g6.status);
  R.check('I07', "other user cannot overwrite Alice's tab", g7.status === 403, g7.status);
  R.check('I08', "other user cannot link a tab to Alice's song", g8.status === 403, g8.status);
  R.check('I09', "listing does not leak Alice's songs to Mallory", !JSON.stringify(g9.json).includes(songId), { total: g9.json?.total });
  R.check('I10', 'audio by filename-with-extension does not bypass ownership', g10.status === 404, g10.status);
  R.check('I11', 'visitor header mimicking a user id cannot read user content', g11.status === 403, g11.status);
  const own = await req(B, 'GET', `/api/media/audio/${songId}`, { jar: A, headers: { Range: 'bytes=0-15' } });
  R.check('I12', 'owner can stream own audio with Range (206)', own.status === 206, own.status);
  // setlists
  const sl = await req(B, 'POST', '/api/setlists', { jar: A, body: { name: 'alice set' } });
  const slId = sl.json?.id;
  const s1 = await req(B, 'GET', `/api/setlists/${slId}`, { jar: M });
  const s2 = await req(B, 'PUT', `/api/setlists/${slId}`, { jar: M, body: { name: 'pwn' } });
  const s3 = await req(B, 'DELETE', `/api/setlists/${slId}`, { jar: M });
  const s4 = await req(B, 'PUT', `/api/setlists/${slId}`, { jar: A, body: { name: 'mine', userId: 'usr_x' } });
  R.check('I13', 'setlist read/update/delete by other user denied', s1.status === 403 && s2.status === 404 && s3.status === 404, [s1.status, s2.status, s3.status]);
  R.check('I14', 'setlist update cannot reassign userId (mass assignment)', s4.status === 200 && s4.json?.userId !== 'usr_x', { userId: s4.json?.userId });

  // ---------- privilege escalation ----------
  const p1 = await req(B, 'GET', '/api/admin/metrics', { jar: M });
  const p2 = await req(B, 'POST', `/api/admin/users/${me.json.user.id}/role`, { jar: M, body: { role: 'owner' } });
  const mMe = await req(B, 'GET', '/api/auth/me', { jar: M });
  const p3 = await req(B, 'POST', `/api/admin/users/${mMe.json.user.id}/role`, { jar: M, body: { role: 'admin' } });
  const p4 = await req(B, 'GET', '/api/admin/audit', { jar: M });
  const p5 = await req(B, 'POST', '/api/admin/bootstrap', { jar: M, headers: { 'X-Ontabs-Admin-Key': 'guess' }, body: { email: 'mallory@rt.test', role: 'owner' } });
  const p6 = await req(B, 'GET', '/api/admin/metrics', { headers: { 'X-Ontabs-Admin-Secret': 'rt-admin-secret-0123456789abcdef' } });
  const p7 = await req(B, 'POST', '/api/auth/register', { body: { email: 'eve@rt.test', password: 'evepass1234', role: 'owner' } });
  const p8 = await req(B, 'POST', '/api/plans/select', { jar: M, body: { planCode: 'premium' } });
  const p9 = await req(B, 'POST', '/api/plans/select', { jar: M, body: { planCode: '__proto__' } });
  const p10 = await req(B, 'POST', '/api/tabs', { jar: M, body: { id: 'tab_demo_canon_rock', title: 'pwn system tab', notes: [] } });
  R.check('P01', 'user -> admin metrics 403', p1.status === 403, p1.status);
  R.check('P02', 'user cannot change roles (others or self)', p2.status === 403 && p3.status === 403, [p2.status, p3.status]);
  R.check('P03', 'user cannot read audit', p4.status === 403, p4.status);
  R.check('P04', 'bootstrap with wrong key -> 401', p5.status === 401, p5.status);
  R.check('P05', 'correct M2M secret without ONTABS_M2M_USER_ID grants nothing', p6.status === 403, p6.status);
  R.check('P06', 'register ignores client-supplied role', p7.status === 201 && p7.json?.user?.role === 'user', p7.json?.user?.role);
  R.check('P07', 'paid plan selection without payment -> 402', p8.status === 402, p8.status);
  R.check('P08', '__proto__ planCode does not change plan', p9.status !== 200 || p9.json?.user?.planCode === 'free', { status: p9.status, body: p9.json });
  R.check('P09', 'user cannot overwrite system (catalog) tab', p10.status === 403, p10.status);
  // M2M header via cross-site is impossible (custom header) — but check M2M+CSRF interplay: M2M request skips CSRF by design
  // ---------- static / file exposure ----------
  const files = fs.readdirSync(path.join('/home/claude/redteam_out_r2/work/dist/assets')).filter((f) => f.endsWith('.map'));
  const mapName = files[0];
  const st = {};
  for (const p of [`/assets/${mapName}`, `/assets/${mapName.toUpperCase()}`, `/assets/${mapName}/`, `/assets/${mapName}%00`, `/assets/${mapName.replace('.map', '.ma%70')}`, '/data/ontabs-store.json', '/uploads/audio/x', '/../data/ontabs-store.json', '/%2e%2e/data/ontabs-store.json', '/%2e%2e%2fdata%2fontabs-store.json', '/..%2f..%2fetc%2fpasswd', '/.env', '/.git/config', '/package.json', '/src/server/routes.ts', '/api/media/audio/..%2f..%2fdata%2fontabs-store.json', '/api/media/audio/%2e%2e', '/api/media/audio/x%00']) {
    const r = await fetch(B + p); const t = await r.text();
    st[p] = { status: r.status, ct: r.headers.get('content-type'), looksLikeMap: t.includes('"mappings"'), looksLikeStore: t.includes('"sessions"') || t.includes('passwordHash'), isIndex: t.includes('<div id="root"') };
  }
  R.check('F01', 'source maps / data / uploads / dotfiles / sources are not served on Linux (paths tried in evidence)', Object.values(st).every((v) => !v.looksLikeMap && !v.looksLikeStore && !(v.ct || '').includes('javascript') || false), st);
  const idx = await fetch(B + '/'); const csp = idx.headers.get('content-security-policy');
  R.check('F02', 'index.html served with CSP, X-Frame-Options, nosniff', !!csp && idx.headers.get('x-frame-options') === 'DENY' && idx.headers.get('x-content-type-options') === 'nosniff', { csp });
  // ---------- uploads ----------
  const html = Buffer.from('<html><script>alert(1)</script></html>');
  const u1 = await req(B, 'POST', '/api/music/convert', { jar: A, body: { notes: NOTES, mediaBase64: html.toString('base64'), mediaFilename: 'x.mp3' } });
  R.check('U01', 'HTML disguised as .mp3 rejected', u1.status === 400, { status: u1.status, body: u1.json });
  const poly = Buffer.concat([wav(), Buffer.from('<html><script>alert(1)</script></html>')]);
  const u2 = await req(B, 'POST', '/api/music/convert', { jar: A, body: { notes: NOTES, mediaBase64: poly.toString('base64'), mediaFilename: '../../evil.html' } });
  const polyId = u2.json?.song?.id;
  const u2get = polyId ? await req(B, 'GET', `/api/media/audio/${polyId}`, { jar: A }) : null;
  const upDir = path.join(S.tmp, 'uploads');
  const listing = fs.existsSync(upDir) ? fs.readdirSync(upDir, { recursive: true }) : [];
  R.check('U02', 'WAV+HTML polyglot with traversal filename: stored under uploads/audio/<songId>.wav only, served as audio/wav + nosniff', (u2.status !== 200) || (listing.every((f) => !String(f).includes('evil')) && u2get?.headers['content-type'] === 'audio/wav' && u2get?.headers['x-content-type-options'] === 'nosniff'), { status: u2.status, listing, ct: u2get?.headers['content-type'] });
  const big = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(200 * 1024) });
  R.check('U03', 'oversized auth body rejected 413', big.status === 413, big.status);
  const v1 = await req(B, 'POST', '/api/media/validate', { jar: A, body: { filename: '../../../etc/passwd.wav', dataBase64: wav().toString('base64') } });
  R.check('U04', 'media/validate does not disclose absolute paths', v1.status === 200 && !v1.text.includes(S.tmp) && !v1.text.includes('/home/'), { body: v1.json });
  // ---------- errors / secrets ----------
  const bad = await fetch(B + '/api/music/convert', { method: 'POST', headers: { cookie: A.header(), 'X-CSRF-Token': A.jar.ontabs_csrf, 'Content-Type': 'application/json' }, body: '{"notes":[{"timestamp":"NaN","midi":{"$gt":1}}]}' });
  const badT = await bad.text();
  R.check('E01', 'malformed input produces no stack trace', !/at .*\(.*:\d+:\d+\)|node:internal|\/home\//.test(badT), { status: bad.status, body: badT.slice(0, 300) });
  const health = await req(B, 'GET', '/api/health');
  R.check('E02', 'health exposes no secrets/config', !/secret|invite|path|env/i.test(health.text), health.json);
  // DB at rest
  await new Promise((r) => setTimeout(r, 300));
  const dbText = fs.readFileSync(S.dbPath, 'utf8');
  const leaked = [A.jar.ontabs_session, A.jar.ontabs_csrf, M.jar.ontabs_session, M.jar.ontabs_csrf].filter((t) => dbText.includes(t));
  R.check('E03', 'raw session and CSRF tokens are not stored in the DB (hashes only)', leaked.length === 0, { leakedCount: leaked.length });
  const logText = fs.readFileSync(S.logFile, 'utf8');
  R.check('E04', 'server log does not contain session/CSRF tokens or passwords', ![A.jar.ontabs_session, A.jar.ontabs_csrf, 'alicepass123', 'rt-admin-secret'].some((t) => logText.includes(t)), { logBytes: logText.length });
  fs.copyFileSync(S.logFile, path.join('/home/claude/redteam_out_r2/raw', 'A_server.log'));
  // account deletion cascade
  const audioDir = path.join(S.tmp, 'uploads', 'audio');
  const beforeFiles = fs.readdirSync(audioDir);
  const delAcct = await req(B, 'POST', '/api/account/delete', { jar: A, body: { confirm: 'EXCLUIR MINHA CONTA', password: 'alicepass123' } });
  const afterFiles = fs.existsSync(audioDir) ? fs.readdirSync(audioDir) : [];
  const dbAfter = JSON.parse(fs.readFileSync(S.dbPath, 'utf8'));
  const aliceId = me.json.user.id;
  const remainingRefs = ['songs', 'tablatures', 'sessions', 'setlists', 'practiceSessions', 'idempotencyRecords'].map((k) => [k, (dbAfter[k] || []).filter((x) => x.userId === aliceId).length]);
  R.check('D01', 'account delete removes songs/tabs/sessions/setlists and audio files', delAcct.status === 200 && afterFiles.length === 0 && remainingRefs.every(([, n]) => n === 0) && !dbAfter.users.some((u) => u.id === aliceId), { delAcct: delAcct.json, beforeFiles, afterFiles, remainingRefs });
  const reuse = await req(B, 'GET', '/api/auth/me', { jar: A });
  R.check('D02', 'deleted account session is dead', reuse.status === 401, reuse.status);
} finally {
  await S.stop();
  R.save();
}
