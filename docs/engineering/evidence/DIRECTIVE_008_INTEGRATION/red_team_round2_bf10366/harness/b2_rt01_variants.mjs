// Round 2: RT-01 variants against bf10366 (visitor -> account adoption under song limit and analyses quota).
import fs from 'node:fs';
import { startServer, cookieJar, req, makeRecorder, NOTES } from './lib.mjs';

const R = makeRecorder('B2_rt01_variants');
const ENV = { ONTABS_REGISTER_LIMIT_PER_HOUR: '1000', ONTABS_ANON_CONVERT_PER_DAY: '1000' }; // stress the cap itself, not the per-IP anon limit
let S = await startServer(ENV);
const tmp = S.tmp;
const readDb = () => JSON.parse(fs.readFileSync(S.dbPath, 'utf8'));
async function restartWith(mut) { await S.stop(); const d = readDb(); mut(d); fs.writeFileSync(S.dbPath, JSON.stringify(d)); S = await startServer(ENV, { tmp }); }
const visitorConvert = (v) => req(S.base, 'POST', '/api/music/convert', { headers: { 'X-Visitor-Id': v }, body: { title: `v ${v}`, notes: NOTES } });
const login = (email, v, pw = 'password123') => req(S.base, 'POST', '/api/auth/login', { jar: cookieJar(), headers: v ? { 'X-Visitor-Id': v } : {}, body: { email, password: pw } });
const userOf = (email) => readDb().users.find((u) => u.email === email);
const songsOf = (id) => readDb().songs.filter((s) => s.userId === id).length;
const curMonth = new Date().toISOString().slice(0, 7);
try {
  for (const e of ['f1', 'f2', 'f3', 'f4', 't1', 't2']) await req(S.base, 'POST', '/api/auth/register', { body: { email: `${e}@rt.test`, password: 'password123' } });
  const past = new Date(Date.now() - 86400000).toISOString();
  await restartWith((d) => { for (const u of d.users) if (/^f\d@/.test(u.email)) { u.trialEndsAt = past; u.planCode = 'free'; } });

  // V1: free user with 1 song + 3 visitor libraries, login loop
  const F1 = cookieJar();
  await req(S.base, 'POST', '/api/auth/login', { jar: F1, body: { email: 'f1@rt.test', password: 'password123' } });
  await req(S.base, 'POST', '/api/music/convert', { jar: F1, body: { title: 'own', notes: NOTES } });
  const v1 = [];
  for (const v of ['r2a', 'r2b', 'r2c']) { v1.push((await visitorConvert(v)).status); v1.push((await login('f1@rt.test', v)).json?.visitorContent); }
  const f1 = userOf('f1@rt.test');
  R.check('R01-V1', 'free user at limit (1 song): login loop with 3 visitor libraries moves nothing', songsOf(f1.id) === 1, { trace: v1, songs: songsOf(f1.id), analyses: f1.analysesThisMonth });

  // V2: free user 0 songs: adopt + delete + adopt loop must stop at the 5 analyses/month quota
  const f2 = userOf('f2@rt.test');
  const F2 = cookieJar(); await req(S.base, 'POST', '/api/auth/login', { jar: F2, body: { email: 'f2@rt.test', password: 'password123' } });
  const loop = [];
  for (let i = 0; i < 8; i++) {
    const v = `r2loop${i}`;
    await visitorConvert(v);
    const l = await login('f2@rt.test', v);
    loop.push(l.json?.visitorContent?.songs);
    for (const s of readDb().songs.filter((x) => x.userId === f2.id)) await req(S.base, 'DELETE', `/api/songs/${s.id}`, { jar: F2 });
  }
  const f2a = userOf('f2@rt.test');
  R.check('R01-V2', 'adopt/delete loop: adoptions stop when analyses quota (5) is exhausted and each adoption is charged', loop.reduce((a, b) => a + (b || 0), 0) <= 5 && f2a.analysesThisMonth <= 5 && f2a.analysesThisMonth === loop.reduce((a, b) => a + (b || 0), 0), { movedPerLogin: loop, analysesThisMonth: f2a.analysesThisMonth, analysesMonth: f2a.analysesMonth });
  const conv = await req(S.base, 'POST', '/api/music/convert', { jar: F2, body: { title: 'after', notes: NOTES } });
  R.check('R01-V2b', 'after adoptions used the quota, a normal convert is refused (403)', conv.status === 403, conv.status);

  // V3: concurrent logins, 10 distinct visitor libraries, free user with 0 songs
  for (let i = 0; i < 10; i++) await visitorConvert(`r2par${i}`);
  const par = await Promise.all(Array.from({ length: 10 }, (_, i) => login('f3@rt.test', `r2par${i}`)));
  const f3 = userOf('f3@rt.test');
  R.check('R01-V3', '10 concurrent logins with 10 visitor libraries: free user ends with <=1 song and analyses == songs moved', songsOf(f3.id) <= 1 && f3.analysesThisMonth === songsOf(f3.id), { statuses: par.map((p) => p.status), moved: par.map((p) => p.json?.visitorContent?.songs), songs: songsOf(f3.id), analyses: f3.analysesThisMonth });

  // V4: month boundary: free user with 5 analyses in a PREVIOUS month -> room 5 (reset), adopt charged in the CURRENT month
  await restartWith((d) => { const u = d.users.find((x) => x.email === 'f4@rt.test'); u.analysesThisMonth = 5; u.analysesMonth = '2000-01'; });
  await visitorConvert('r2month');
  const lm = await login('f4@rt.test', 'r2month');
  const f4 = userOf('f4@rt.test');
  R.check('R01-V4', 'month rollover: old-month count ignored, adoption charged as 1 in the current month', lm.json?.visitorContent?.songs === 1 && f4.analysesThisMonth === 1 && f4.analysesMonth === curMonth, { visitorContent: lm.json?.visitorContent, analysesThisMonth: f4.analysesThisMonth, analysesMonth: f4.analysesMonth });
  // V4b: same month exhausted -> nothing moves
  await restartWith((d) => { const u = d.users.find((x) => x.email === 'f4@rt.test'); u.analysesThisMonth = 5; u.analysesMonth = curMonth; for (const s of d.songs) if (s.userId === u.id) s.userId = 'vis_parked'; });
  await visitorConvert('r2month2');
  const lm2 = await login('f4@rt.test', 'r2month2');
  R.check('R01-V4b', 'free user with 0 songs but quota exhausted this month: nothing adopted', (lm2.json?.visitorContent?.songs ?? 0) === 0 && songsOf(userOf('f4@rt.test').id) === 0, { visitorContent: lm2.json?.visitorContent });

  // V5: trial user with 60/60 analyses -> nothing adopted; trial user with room -> adopted and charged
  await restartWith((d) => { const u = d.users.find((x) => x.email === 't1@rt.test'); u.analysesThisMonth = 60; u.analysesMonth = curMonth; });
  await visitorConvert('r2trial');
  const lt = await login('t1@rt.test', 'r2trial');
  R.check('R01-V5', 'trial user with 60/60 analyses: nothing adopted', (lt.json?.visitorContent?.songs ?? 0) === 0, { visitorContent: lt.json?.visitorContent });
  await visitorConvert('r2trial2');
  const lt2 = await login('t2@rt.test', 'r2trial2');
  const t2 = userOf('t2@rt.test');
  R.check('R01-V5b', 'trial user with room: adopted and charged 1 analysis', lt2.json?.visitorContent?.songs === 1 && t2.analysesThisMonth === 1, { visitorContent: lt2.json?.visitorContent, analyses: t2.analysesThisMonth });

  // V6: register path (new account) adopts within trial limits and charges
  await visitorConvert('r2reg');
  const rg = await req(S.base, 'POST', '/api/auth/register', { headers: { 'X-Visitor-Id': 'r2reg' }, body: { email: 'reg@rt.test', password: 'password123' } });
  const rgU = userOf('reg@rt.test');
  R.check('R01-V6', 'register adopts visitor song and charges analysis', rg.json?.visitorContent?.songs === 1 && rgU.analysesThisMonth === 1 && songsOf(rgU.id) === 1, { visitorContent: rg.json?.visitorContent, analyses: rgU.analysesThisMonth });

  // V7: leftover visitor content is NOT deleted and stays only with the visitor (no leak to the account owner listing)
  const kept = readDb().songs.filter((s) => s.userId === 'vis_r2b').length;
  R.check('R01-V7', 'excess stays with the visitor (nothing deleted)', kept === 1, { keptWithVisitor_r2b: kept });
} finally { await S.stop(); R.save(); }
