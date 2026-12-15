// X04 redo with raw http (undici fetch does not let us override Host)
import http from 'node:http';
import fs from 'node:fs';
import { startServer, cookieJar, req } from './lib.mjs';
const CODE = 'rt-Invite-9f8e7d6c';
const S = await startServer({ ONTABS_PUBLIC_TUNNEL: '1', ONTABS_TRUSTED_PROXIES: '127.0.0.1,::1', ONTABS_INVITE_CODE: CODE });
const out = {};
try {
  const j = cookieJar();
  await req(S.base, 'POST', '/api/auth/register', { jar: j, body: { email: 'h@rt.test', password: 'password123', inviteCode: CODE } });
  const raw = (host, origin) => new Promise((res) => {
    const body = JSON.stringify({ name: 'x' });
    const r = http.request({ host: '127.0.0.1', port: S.port, path: '/api/setlists', method: 'POST', headers: { Host: host, Origin: origin, cookie: j.header(), 'X-CSRF-Token': j.jar.ontabs_csrf, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (rs) => { rs.resume(); rs.on('end', () => res(rs.statusCode)); });
    r.end(body);
  });
  out.sameHost = await raw('abc-def.trycloudflare.com', 'https://abc-def.trycloudflare.com');
  out.otherSubdomain = await raw('abc-def.trycloudflare.com', 'https://evil-tunnel.trycloudflare.com');
  out.devOriginDefaultAllowed = await raw('abc-def.trycloudflare.com', 'http://localhost:5173');
  out.pass = out.sameHost === 201 && out.otherSubdomain === 403;
} finally { await S.stop(); }
console.log(JSON.stringify(out));
fs.writeFileSync('/home/claude/redteam_out_r2/raw/C2_origin_host.json', JSON.stringify(out, null, 2));
