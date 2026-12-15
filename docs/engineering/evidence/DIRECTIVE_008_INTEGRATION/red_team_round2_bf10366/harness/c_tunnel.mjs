// Property 8 (Quick Tunnel: forced invite, closed without code, trusted proxy XFF/XFP), plus secrets in tunnel mode.
import fs from 'node:fs';
import { startServer, cookieJar, req, makeRecorder } from './lib.mjs';

const R = makeRecorder('C_tunnel');
const TP = { ONTABS_PUBLIC_TUNNEL: '1', ONTABS_TRUSTED_PROXIES: '127.0.0.1,::1', ONTABS_REGISTER_LIMIT_PER_HOUR: '1000' };
const cases = [
  ['N01', 'tunnel, no invite code -> closed', { ...TP }, 'closed'],
  ['N02', 'tunnel + REGISTRATION_MODE=open, no code -> closed', { ...TP, ONTABS_REGISTRATION_MODE: 'open' }, 'closed'],
  ['N03', 'tunnel + public placeholder code -> closed', { ...TP, ONTABS_INVITE_CODE: 'troque-por-um-codigo-longo' }, 'closed'],
  ['N04', 'tunnel + 7-char code -> closed', { ...TP, ONTABS_INVITE_CODE: 'abc1234' }, 'closed'],
  ['N05', 'tunnel + REGISTRATION_MODE=open + valid code -> invite (open not honoured)', { ...TP, ONTABS_REGISTRATION_MODE: 'open', ONTABS_INVITE_CODE: 'rt-Invite-9f8e7d6c' }, 'invite'],
  ['N06', 'tunnel + REGISTRATION_MODE=closed + valid code -> closed', { ...TP, ONTABS_REGISTRATION_MODE: 'closed', ONTABS_INVITE_CODE: 'rt-Invite-9f8e7d6c' }, 'closed'],
  ['N07', 'tunnel + PUBLIC_TUNNEL=true (not "1") -> NOT forced (documenting exact-match semantics)', { ...TP, ONTABS_PUBLIC_TUNNEL: 'true' }, 'open'],
];
for (const [id, desc, env, expect] of cases) {
  const S = await startServer(env);
  try {
    const m = await req(S.base, 'GET', '/api/auth/registration-mode');
    const r = await req(S.base, 'POST', '/api/auth/register', { body: { email: `${id}@rt.test`, password: 'password123' } });
    const ok = m.json?.mode === expect && (expect === 'open' ? r.status === 201 : r.status === 403);
    if (id === 'N07') R.note(id, desc, { mode: m.json?.mode, register: r.status });
    else R.check(id, desc, ok, { mode: m.json?.mode, register: r.status, reason: r.json?.reasonCode });
  } finally { await S.stop(); }
}

// invite mode deep-dive
const CODE = 'rt-Invite-9f8e7d6c';
let S = await startServer({ ...TP, ONTABS_INVITE_CODE: CODE });
try {
  const noCode = await req(S.base, 'POST', '/api/auth/register', { body: { email: 'i1@rt.test', password: 'password123' } });
  const arr = await req(S.base, 'POST', '/api/auth/register', { body: { email: 'i2@rt.test', password: 'password123', inviteCode: [CODE] } });
  const obj = await req(S.base, 'POST', '/api/auth/register', { body: { email: 'i3@rt.test', password: 'password123', inviteCode: { toString: CODE } } });
  const qs = await req(S.base, 'POST', `/api/auth/register?inviteCode=${CODE}`, { body: { email: 'i4@rt.test', password: 'password123' } });
  R.check('V01', 'invite required: none/array/object/querystring all rejected', [noCode, arr, obj, qs].every((x) => x.status === 403), [noCode.status, arr.status, obj.status, qs.status]);
  // brute-force: 10 wrong guesses from one client IP, then rate limited, then the correct code
  const xff = { 'X-Forwarded-For': '203.0.113.7' };
  const wrong = [];
  for (let i = 0; i < 12; i++) wrong.push((await req(S.base, 'POST', '/api/auth/register', { headers: xff, body: { email: `bf${i}@rt.test`, password: 'password123', inviteCode: `guess-${i}-xxxxx` } })).status);
  const right = await req(S.base, 'POST', '/api/auth/register', { headers: xff, body: { email: 'bf-right@rt.test', password: 'password123', inviteCode: CODE } });
  R.check('V02', 'after the invite-guess rate limit triggers (429), a further guess from the same IP is still evaluated (a correct guess succeeds) -> limit does not stop brute force', !(wrong.includes(429) && right.status === 201), { wrongStatuses: wrong, correctAfterLimit: right.status });
  // XFF: rightmost untrusted hop is the client; spoofing the left part does not reset the bucket
  const spoof = [];
  for (let i = 0; i < 3; i++) spoof.push((await req(S.base, 'POST', '/api/auth/register', { headers: { 'X-Forwarded-For': `10.0.0.${i}, 203.0.113.7` }, body: { email: `sp${i}@rt.test`, password: 'password123', inviteCode: 'nope-nope-nope' } })).status);
  R.check('X01', 'client-controlled left XFF entries do not change the rate-limit key (rightmost hop used)', spoof.every((s) => s === 429), spoof);
  const other = await req(S.base, 'POST', '/api/auth/register', { headers: { 'X-Forwarded-For': '198.51.100.9' }, body: { email: 'o@rt.test', password: 'password123', inviteCode: 'nope-nope-nope' } });
  R.check('X02', 'a different real client IP (via trusted proxy) has its own bucket', other.status === 403, other.status);
  const good = cookieJar();
  const g = await req(S.base, 'POST', '/api/auth/register', { jar: good, headers: { 'X-Forwarded-Proto': 'https' }, body: { email: 'good@rt.test', password: 'password123', inviteCode: ` ${CODE} ` } });
  R.check('X03', 'trusted proxy + X-Forwarded-Proto: https -> Secure cookies', g.status === 201 && g.setCookies.every((c) => /; Secure/.test(c)), { status: g.status, setCookies: g.setCookies });
  const origin1 = await req(S.base, 'POST', '/api/setlists', { jar: good, headers: { Host: 'abc-def.trycloudflare.com', Origin: 'https://abc-def.trycloudflare.com' }, body: { name: 'ok' } });
  const origin2 = await req(S.base, 'POST', '/api/setlists', { jar: good, headers: { Host: 'abc-def.trycloudflare.com', Origin: 'https://evil-tunnel.trycloudflare.com' }, body: { name: 'no' } });
  R.check('X04', 'tunnel: same-host Origin accepted, other trycloudflare subdomain rejected', origin1.status === 201 && origin2.status === 403, [origin1.status, origin2.status]);
  const log = fs.readFileSync(S.logFile, 'utf8');
  const all = [noCode, arr, obj, qs, right, g].map((x) => x.text).join('\n');
  R.check('X05', 'invite code never echoed in responses or server log', !log.includes(CODE) && !all.includes(CODE), { logBytes: log.length });
} finally { await S.stop(); }

// untrusted remote sending XFP/XFF
S = await startServer({ ONTABS_PUBLIC_TUNNEL: '1', ONTABS_TRUSTED_PROXIES: '10.9.9.9', ONTABS_INVITE_CODE: CODE, ONTABS_REGISTER_LIMIT_PER_HOUR: '1000' });
try {
  const j = cookieJar();
  const r = await req(S.base, 'POST', '/api/auth/register', { jar: j, headers: { 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '1.2.3.4' }, body: { email: 'u@rt.test', password: 'password123', inviteCode: CODE } });
  R.check('X06', 'untrusted peer: X-Forwarded-Proto ignored (no Secure)', r.status === 201 && r.setCookies.every((c) => !/Secure/.test(c)), r.setCookies);
  const st = [];
  for (let i = 0; i < 11; i++) st.push((await req(S.base, 'POST', '/api/auth/register', { headers: { 'X-Forwarded-For': `1.2.3.${i}` }, body: { email: `z${i}@rt.test`, password: 'password123', inviteCode: 'bad-bad-bad' } })).status);
  R.check('X07', 'untrusted peer: rotating X-Forwarded-For does not reset the per-IP bucket', st[10] === 429, st);
} finally { await S.stop(); }

// short ONTABS_ADMIN_SECRET accepted by bootstrap (M2M demands >=16)
S = await startServer({ ...TP, ONTABS_ADMIN_SECRET: 'abc', ONTABS_INVITE_CODE: CODE });
try {
  const j = cookieJar();
  await req(S.base, 'POST', '/api/auth/register', { jar: j, body: { email: 'boot@rt.test', password: 'password123', inviteCode: CODE } });
  const b = await req(S.base, 'POST', '/api/admin/bootstrap', { headers: { 'X-Ontabs-Admin-Key': 'abc' }, body: { email: 'boot@rt.test', role: 'owner' } });
  R.note('X08', 'bootstrap accepts a 3-char ONTABS_ADMIN_SECRET over the tunnel (no minimum length; M2M path requires >=16)', { status: b.status, role: b.json?.user?.role });
} finally { await S.stop(); R.save(); }
