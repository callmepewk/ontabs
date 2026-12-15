// Properties 6 and 10: song deletion cascade, corrupt store at startup, concurrent large bodies, writes under load.
import fs from 'node:fs';
import path from 'node:path';
import { startServer, cookieJar, req, wav, makeRecorder, NOTES } from './lib.mjs';

const R = makeRecorder('E_integrity');
let S = await startServer({ ONTABS_REGISTER_LIMIT_PER_HOUR: '1000' });
try {
  const A = cookieJar();
  await req(S.base, 'POST', '/api/auth/register', { jar: A, body: { email: 'del@rt.test', password: 'delpass123' } });
  const c = await req(S.base, 'POST', '/api/music/convert', { jar: A, body: { title: 'd', notes: NOTES, mediaBase64: wav().toString('base64'), mediaFilename: 'a.wav' } });
  const sid = c.json.song.id; const tid = c.json.tab.id;
  const audio = path.join(S.tmp, 'uploads', 'audio');
  const before = fs.readdirSync(audio);
  const d = await req(S.base, 'DELETE', `/api/songs/${sid}`, { jar: A });
  const db = JSON.parse(fs.readFileSync(S.dbPath, 'utf8'));
  R.check('G01', 'song delete removes song, its tab and its audio file', d.status === 200 && !db.songs.some((s) => s.id === sid) && !db.tablatures.some((t) => t.id === tid) && fs.readdirSync(audio).length === 0, { before, after: fs.readdirSync(audio), resp: d.json });
  // concurrent large bodies
  const bigWav = wav(60, 44100); // ~5 MB -> base64 ~7 MB > 1 MB threshold
  const b64 = bigWav.toString('base64');
  const par = await Promise.all(Array.from({ length: 6 }, (_, i) => req(S.base, 'POST', '/api/music/convert', { jar: A, body: { title: `big${i}`, notes: NOTES, mediaBase64: b64, mediaFilename: 'b.wav' } })));
  const health = await req(S.base, 'GET', '/api/health');
  R.check('H03', '6 concurrent ~7 MB uploads: excess gets 503 Retry-After (bounded), server stays healthy, DB valid', par.some((p) => p.status === 503) && health.status === 200 && JSON.parse(fs.readFileSync(S.dbPath, 'utf8')).version === 1, { statuses: par.map((p) => p.status) });
  // body > 42MB to convert
  const huge = await fetch(S.base + '/api/music/convert', { method: 'POST', headers: { cookie: A.header(), 'X-CSRF-Token': A.jar.ontabs_csrf, 'Content-Type': 'application/json' }, body: Buffer.alloc(43 * 1024 * 1024, 0x61) });
  R.check('H04', '43 MB body to convert -> 413 and server alive', huge.status === 413 && (await req(S.base, 'GET', '/api/health')).status === 200, huge.status);
} finally { await S.stop(); }

// corrupt store at startup
const tmp = S.tmp;
fs.writeFileSync(S.dbPath, '{"users":[{"id":"usr_real","email":"real@x"}], "songs": [TRUNCATED');
S = await startServer({}, { tmp });
try {
  const files = fs.readdirSync(tmp);
  const live = JSON.parse(fs.readFileSync(S.dbPath, 'utf8'));
  const corrupt = files.filter((f) => f.includes('.corrupt.'));
  R.note('G02', 'server start with corrupt store: original bytes preserved as .corrupt.<ts>, but the live store is replaced by an EMPTY database and the server serves normally (fail-open; no alert besides a log line)', { corruptCopies: corrupt, liveUsers: live.users?.length, liveSongs: live.songs?.length });
} finally { await S.stop(); R.save(); }
