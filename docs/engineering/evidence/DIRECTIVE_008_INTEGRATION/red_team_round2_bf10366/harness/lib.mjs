// Red team harness helpers (independent auditor). Starts isolated backends against temp data only.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

export const WORK = '/home/claude/redteam_out_r2/work'; // git-archive copy of HEAD (repo itself is never touched)
export const RAW = '/home/claude/redteam_out_r2/raw';

export async function freePort() {
  return new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
}

export async function startServer(extraEnv = {}, opts = {}) {
  const tmp = opts.tmp || fs.mkdtempSync(path.join(os.tmpdir(), 'rt-ontabs-'));
  const port = await freePort();
  const env = {
    ...process.env,
    ONTABS_DB_PATH: path.join(tmp, 'db.json'),
    ONTABS_UPLOADS_DIR: path.join(tmp, 'uploads'),
    PORT: String(port), HOST: '127.0.0.1',
    ...extraEnv,
  };
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
  const logFile = path.join(tmp, 'server.log');
  const out = fs.openSync(logFile, 'a');
  const proc = spawn(process.execPath, [path.join(WORK, 'node_modules/tsx/dist/cli.mjs'), 'src/server/server.ts'], { cwd: WORK, env, stdio: ['ignore', out, out] });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(base + '/api/health'); if (r.status === 200) break; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  return {
    base, port, tmp, proc, logFile, dbPath: env.ONTABS_DB_PATH,
    async stop() {
      if (proc.exitCode === null) { const ex = new Promise((r) => proc.once('exit', r)); proc.kill('SIGTERM'); await Promise.race([ex, new Promise((r) => setTimeout(r, 4000))]); }
      if (proc.exitCode === null) proc.kill('SIGKILL');
    },
  };
}

export function cookieJar() {
  const jar = {};
  return {
    jar,
    absorb(res) {
      const sc = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
      for (const c of sc) { const [kv] = c.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i); const v = kv.slice(i + 1); if (v === '') delete jar[k]; else jar[k] = decodeURIComponent(v); }
      return sc;
    },
    header() { return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '); },
  };
}

export async function req(base, method, p, { jar, headers = {}, body, rawBody, csrf = true } = {}) {
  const h = { ...headers };
  if (jar && Object.keys(jar.jar).length) h.cookie = jar.header();
  if (csrf && jar && jar.jar.ontabs_csrf && !('x-csrf-token' in Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v])))) h['X-CSRF-Token'] = jar.jar.ontabs_csrf;
  let b;
  if (rawBody !== undefined) b = rawBody; else if (body !== undefined) { b = JSON.stringify(body); if (!Object.keys(h).some((k) => k.toLowerCase() === 'content-type')) h['Content-Type'] = 'application/json'; }
  const res = await fetch(base + p, { method, headers: h, body: b, redirect: 'manual' });
  const setCookies = jar ? jar.absorb(res) : (res.headers.getSetCookie ? res.headers.getSetCookie() : []);
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, setCookies, headers: Object.fromEntries(res.headers.entries()) };
}

export function wav(seconds = 1.5, sr = 8000) {
  const n = Math.floor(seconds * sr); const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / sr) * 12000), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

export function makeRecorder(name) {
  const results = [];
  return {
    results,
    check(id, desc, pass, evidence) { results.push({ id, desc, pass: !!pass, evidence }); console.log(`${pass ? 'PASS(held)' : 'FAIL(VIOLATION)'} ${id} ${desc}`); },
    note(id, desc, evidence) { results.push({ id, desc, pass: null, evidence }); console.log(`NOTE ${id} ${desc}`); },
    save() { fs.writeFileSync(path.join(RAW, `${name}.json`), JSON.stringify(results, null, 2)); },
  };
}

export const NOTES = [{ timestamp: 0, midi: 64, duration: 0.5, clarity: 0.9 }, { timestamp: 0.5, midi: 67, duration: 0.5, clarity: 0.8 }];
