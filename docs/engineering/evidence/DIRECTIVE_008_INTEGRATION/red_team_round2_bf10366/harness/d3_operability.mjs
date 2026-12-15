// Round 2: are stores that restore-verify now PASSes actually operable by the server?
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer, req } from './lib.mjs';
const stores = {
  garbage_elements: '{"users":[null,1,"x"],"songs":[null]}',
  missing_tablatures: '{"version":1,"users":[],"songs":[]}',
};
const out = {};
for (const [name, content] of Object.entries(stores)) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rt2-op-'));
  fs.writeFileSync(path.join(tmp, 'db.json'), content);
  const S = await startServer({ ONTABS_REGISTER_LIMIT_PER_HOUR: '1000' }, { tmp });
  try {
    const r = { };
    try { r.health = (await req(S.base, 'GET', '/api/health')).status; } catch (e) { r.health = String(e); }
    try { r.register = (await req(S.base, 'POST', '/api/auth/register', { body: { email: 'op@rt.test', password: 'password123' } })).status; } catch (e) { r.register = String(e); }
    try { r.songs = (await req(S.base, 'GET', '/api/songs')).status; } catch (e) { r.songs = String(e); }
    try { r.convert = (await req(S.base, 'POST', '/api/music/convert', { headers: { 'X-Visitor-Id': 'opv' }, body: { notes: [{ timestamp: 0, midi: 60 }] } })).status; } catch (e) { r.convert = String(e); }
    r.serverAlive = S.proc.exitCode === null;
    r.logTail = fs.readFileSync(S.logFile, 'utf8').split('\n').filter((l) => /Error|TypeError/.test(l)).slice(0, 3);
    out[name] = r;
  } finally { await S.stop(); fs.rmSync(tmp, { recursive: true, force: true }); }
}
console.log(JSON.stringify(out, null, 1));
fs.writeFileSync('/home/claude/redteam_out_r2/raw/D3_operability.json', JSON.stringify(out, null, 2));
