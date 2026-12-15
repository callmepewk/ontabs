// Round 2: RT-02 global cap behaviour (attacker with many IPs) and the correct code while blocked.
import { startServer, req, makeRecorder } from './lib.mjs';
const R = makeRecorder('C3_rt02_global');
const CODE = 'rt-Invite-9f8e7d6c';
const S = await startServer({ ONTABS_PUBLIC_TUNNEL: '1', ONTABS_TRUSTED_PROXIES: '127.0.0.1,::1', ONTABS_INVITE_CODE: CODE, ONTABS_REGISTER_LIMIT_PER_HOUR: '1000' });
try {
  const st = [];
  for (let ip = 0; ip < 11; ip++) for (let i = 0; i < 10; i++) st.push((await req(S.base, 'POST', '/api/auth/register', { headers: { 'X-Forwarded-For': `198.51.100.${ip}` }, body: { email: `g${ip}_${i}@rt.test`, password: 'password123', inviteCode: `guess-${ip}-${i}-zz` } })).status);
  const counts = st.reduce((m, s) => ((m[s] = (m[s] || 0) + 1), m), {});
  const legit = await req(S.base, 'POST', '/api/auth/register', { headers: { 'X-Forwarded-For': '203.0.113.200' }, body: { email: 'legit@rt.test', password: 'password123', inviteCode: CODE } });
  R.check('R02-G1', 'distributed guessing (11 IPs x 10) is capped at 100 evaluated wrong guesses/hour globally', (counts[403] || 0) <= 100 && (counts[429] || 0) >= 10, counts);
  R.note('R02-G2', 'side effect: after the global cap, a legitimate invitee with the CORRECT code from a fresh IP is refused (429) until the hour window rolls (invite DoS by anyone who can reach the tunnel)', { status: legit.status, reason: legit.json?.reasonCode });
  const noField = await req(S.base, 'POST', '/api/auth/register', { headers: { 'X-Forwarded-For': '203.0.113.201' }, body: { email: 'x@rt.test', password: 'password123' } });
  R.note('R02-G3', 'requests without inviteCode while globally blocked', { status: noField.status });
} finally { await S.stop(); R.save(); }
