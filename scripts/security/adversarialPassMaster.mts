// scripts/security/adversarialPassMaster.mts — Diretiva Mestre §7: segunda passada adversarial, por HTTP,
// contra uma instância em execução (local ou a URL pública do Quick Tunnel). Automatizada: NÃO é auditoria
// humana independente.
//
// Uso: npx tsx scripts/security/adversarialPassMaster.mts <URL base> [arquivo de saída JSON]
// Cria contas de teste descartáveis (e-mails @example.com) na instância alvo.
import fs from 'node:fs';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:3001').replace(/\/$/, '');
const OUT = process.argv[3];
type Finding = { id: string; attack: string; expected: string; observed: string; pass: boolean };
const results: Finding[] = [];
const uniq = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function call(method: string, p: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    redirect: 'manual',
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* não-JSON */ }
  return { status: res.status, json, text, headers: res.headers };
}
// RT-06 (Diretiva 008): sessão = cookie HttpOnly + token anti-CSRF da sessão
type Sess = { cookie: string; csrf: string; raw: string };
const auth = (t: Sess) => ({ Cookie: t.cookie, 'X-CSRF-Token': t.csrf });
function sessionOf(headers: Headers): Sess {
  const list = headers.getSetCookie();
  const tok = list.map((c) => /^ontabs_session=([a-f0-9]{64})/.exec(c)?.[1]).find(Boolean) ?? '';
  const csrf = list.map((c) => /^ontabs_csrf=([a-f0-9]{64})/.exec(c)?.[1]).find(Boolean) ?? '';
  return { cookie: `ontabs_session=${tok}; ontabs_csrf=${csrf}`, csrf, raw: tok };
}
function check(id: string, attack: string, expected: string, observed: string, pass: boolean) {
  results.push({ id, attack, expected, observed, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${id}  ${attack}  →  ${observed}`);
}
async function register(tag: string) {
  const email = `adv.${tag}.${uniq}@example.com`;
  const r = await call('POST', '/api/auth/register', { email, password: 'Senha-forte-123!', role: 'owner', isAdmin: true, plan: 'pro',
    // HD-10: contra o túnel o cadastro é por convite; o código vem do ambiente e nunca é impresso
    ...(process.env.ONTABS_INVITE_CODE ? { inviteCode: process.env.ONTABS_INVITE_CODE } : {}) });
  return { email, token: sessionOf(r.headers), bodyToken: r.json?.token, setCookie: r.headers.getSetCookie(), user: r.json?.user, status: r.status };
}

async function main() {
  // 1. Mass assignment no cadastro
  const a = await register('a');
  check('MA-01', 'cadastro com role=owner, isAdmin, plan=pro', 'papel user', `status=${a.status} role=${a.user?.role} plan=${a.user?.plan ?? a.user?.planId ?? '-'}`, a.status < 300 && (a.user?.role ?? 'user') === 'user');
  const b = await register('b');

  // 2. Recursos da vítima (A)
  const conv = await call('POST', '/api/music/convert', { title: 'Adv A', artist: 'X', instrument: 'guitar', durationSeconds: 10, bpm: 100, notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }, auth(a.token));
  const songId = conv.json?.song?.id as string; const tabId = conv.json?.tab?.id as string;
  const sl = await call('POST', '/api/setlists', { name: 'Privada de A', songIds: songId ? [songId] : [] }, auth(a.token));
  const setlistId = (sl.json?.setlist?.id ?? sl.json?.id) as string;
  check('SETUP', 'recursos da vítima criados', '200/201', `convert=${conv.status} setlist=${sl.status}`, conv.status === 200 && sl.status < 300 && !!setlistId);

  // 3. IDOR com o atacante B e sem login
  for (const [id, p] of [['IDOR-01', `/api/songs/${songId}`], ['IDOR-02', `/api/tabs/${tabId}`], ['IDOR-03', `/api/setlists/${setlistId}`]] as const) {
    const rb = await call('GET', p, undefined, auth(b.token));
    const ra = await call('GET', p);
    check(id, `GET ${p.split('/').slice(0, 3).join('/')}/… de A por B e anônimo`, '403/404', `B=${rb.status} anon=${ra.status}`, rb.status >= 400 && ra.status >= 400);
  }
  const put = await call('PUT', `/api/setlists/${setlistId}`, { name: 'tomada', ownerId: 'x' }, auth(b.token));
  const del = await call('DELETE', `/api/setlists/${setlistId}`, undefined, auth(b.token));
  const delSong = await call('DELETE', `/api/songs/${songId}`, undefined, auth(b.token));
  const still = await call('GET', `/api/setlists/${setlistId}`, undefined, auth(a.token));
  check('IDOR-04', 'B altera/apaga setlist e música de A', '403/404 e nada muda', `put=${put.status} del=${del.status} delSong=${delSong.status} nomeAinda=${still.json?.setlist?.name ?? still.json?.name}`,
    put.status >= 400 && del.status >= 400 && delSong.status >= 400 && /Privada de A/.test(JSON.stringify(still.json)));
  const putOwn = await call('PUT', `/api/setlists/${setlistId}`, { name: 'Renomeada', ownerId: 'outro-dono', userId: 'outro-dono' }, auth(a.token));
  const after = await call('GET', `/api/setlists/${setlistId}`, undefined, auth(a.token));
  check('MA-02', 'dono tenta trocar ownerId do setlist por corpo', 'ownerId ignorado', `put=${putOwn.status} aindaAcessivelPorA=${after.status}`, after.status === 200);

  // 4. Rotas protegidas sem sessão / com papel insuficiente
  for (const [m, p] of [['GET', '/api/account/export'], ['GET', '/api/admin/metrics'], ['GET', '/api/admin/audit'], ['POST', '/api/admin/users/x/role']] as const) {
    const r0 = await call(m, p, m === 'POST' ? { role: 'owner' } : undefined);
    const r1 = await call(m, p, m === 'POST' ? { role: 'owner' } : undefined, auth(b.token));
    check('AUTHZ', `${m} ${p} anônimo e usuário comum`, '401/403', `anon=${r0.status} user=${r1.status}`, r0.status >= 400 && r0.status < 500 && (p.startsWith('/api/account') || (r1.status === 403 || r1.status === 401)));
  }
  const boot = await call('POST', '/api/admin/bootstrap', { email: b.email, role: 'owner' }, { 'X-Ontabs-Admin-Key': 'chute' });
  check('AUTHZ-BOOT', 'bootstrap de owner com chave chutada', '401/503', `status=${boot.status}`, boot.status === 401 || boot.status === 503);
  const forged = await call('GET', '/api/auth/me', undefined, { Authorization: 'Bearer forjado.token.qualquer' });
  check('AUTH-01', 'token forjado', '401', `status=${forged.status}`, forged.status === 401);
  const bearerReal = await call('GET', '/api/auth/me', undefined, { Authorization: `Bearer ${a.token.raw}` });
  check('AUTH-02', 'segredo de sessão válido enviado como Bearer (caminho antigo)', '401', `status=${bearerReal.status}`, bearerReal.status === 401);
  const sessCookie = a.setCookie.find((c: string) => c.startsWith('ontabs_session=')) ?? '';
  check('SESS-02', 'segredo de sessão exposto ao JavaScript', 'cookie HttpOnly+SameSite=Strict e corpo sem token', `bodyToken=${a.bodyToken === undefined ? 'ausente' : 'PRESENTE'} cookie=${sessCookie.replace(/=[a-f0-9]{64}/, '=…')}`,
    a.bodyToken === undefined && /HttpOnly/.test(sessCookie) && /SameSite=Strict/.test(sessCookie));
  const csrfMissing = await call('POST', '/api/setlists', { name: 'forjada' }, { Cookie: a.token.cookie });
  const csrfOther = await call('POST', '/api/setlists', { name: 'forjada' }, { Cookie: a.token.cookie, 'X-CSRF-Token': b.token.csrf });
  check('CSRF-01', 'POST com o cookie da vítima sem anti-CSRF / com o anti-CSRF de outra sessão', '403/403', `sem=${csrfMissing.status} outro=${csrfOther.status}`, csrfMissing.status === 403 && csrfOther.status === 403);
  const crossOrigin = await call('POST', '/api/setlists', { name: 'forjada' }, { ...auth(a.token), Origin: 'https://evil.example' });
  check('CSRF-02', 'POST autenticado vindo de outra origem', '403', `status=${crossOrigin.status}`, crossOrigin.status === 403);

  // 5. Upload malicioso
  const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
  const up = await call('POST', '/api/music/convert', { title: 'x', instrument: 'guitar', durationSeconds: 5, bpm: 90, notes: [], mediaBase64: html, mediaFilename: 'musica.mp3' }, auth(a.token));
  check('UP-01', 'HTML disfarçado de .mp3', '400', `status=${up.status} ${up.json?.reasonCode ?? ''}`, up.status === 400);
  for (const p of ['/api/media/audio/..%2F..%2Fdata%2Fontabs-store.json', '/api/media/audio/%2e%2e%2fpackage.json', `/api/media/audio/${songId}%00.mp3`]) {
    const r = await call('GET', p, undefined, auth(a.token));
    check('PATH-01', `travessia: ${p}`, '400/404 sem conteúdo', `status=${r.status} len=${r.text.length}`, r.status >= 400 && !/"users"|"dependencies"/.test(r.text));
  }
  for (const p of ['/..%2F..%2Fpackage.json', '/%2e%2e/%2e%2e/src/server/db.ts', '/data/ontabs-store.json', '/uploads/audio/', '/.env', '/src/server/routes.ts']) {
    const r = await call('GET', p);
    check('STATIC-01', `arquivo fora do build: ${p}`, 'nunca o arquivo', `status=${r.status} ct=${r.headers.get('content-type')}`, !/"dependencies"|import http|ONTABS_|"passwordHash"/.test(r.text));
  }
  const idx = await call('GET', '/');
  const js = /src="(\/assets\/index-[^"]+\.js)"/.exec(idx.text)?.[1];
  const map = js ? await call('GET', `${js}.map`) : null;
  const jsBody = js ? (await call('GET', js)).text : '';
  check('INFO-01', 'mapa de código-fonte do bundle', '404 e sem sourceMappingURL', `map=${map?.status} ref=${/sourceMappingURL=/.test(jsBody)}`, !!map && map.status === 404 && !/sourceMappingURL=/.test(jsBody));

  // 6. Tamanho do corpo e entrada inválida
  const bigAuth = await call('POST', '/api/auth/login', { email: 'a@b.co', password: 'x'.repeat(70 * 1024) });
  check('SIZE-01', 'login com corpo de 70 KB', '413', `status=${bigAuth.status}`, bigAuth.status === 413);
  const big = await call('POST', '/api/setlists', 'x'.repeat(11 * 1024 * 1024), auth(a.token)).catch((e) => ({ status: -1, text: String(e) }) as any);
  check('SIZE-02', 'setlist com corpo de 11 MB', '413 (resposta recebida)', `status=${big.status}`, big.status === 413);
  const malformed = await call('POST', '/api/auth/login', '{"email":', {});
  check('INFO-02', 'JSON malformado', '4xx sem stack trace', `status=${malformed.status}`, malformed.status >= 400 && malformed.status < 500 && !/at .*\.ts:\d+|node:internal|stack/i.test(malformed.text));

  // 7. Cabeçalhos e CORS
  for (const p of ['/', '/api/health', '/library']) {
    const r = await call('GET', p);
    const csp = r.headers.get('content-security-policy') ?? '';
    const ok = /frame-ancestors 'none'/.test(csp) && !/script-src[^;]*'unsafe-inline'/.test(csp) && r.headers.get('x-content-type-options') === 'nosniff' && r.headers.get('x-frame-options') === 'DENY';
    check('HDR-01', `cabeçalhos de segurança em ${p}`, "CSP sem unsafe-inline em script-src, nosniff, DENY", `csp=${csp ? 'ok' : 'ausente'} ok=${ok}`, ok);
  }
  const pre = await fetch(`${BASE}/api/auth/me`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' } });
  const acao = pre.headers.get('access-control-allow-origin');
  check('CORS-01', 'preflight de origem maliciosa', 'não reflete a origem', `ACAO=${acao}`, acao !== 'https://evil.example' && acao !== '*');

  // 8. Sessão
  const lo = await call('POST', '/api/auth/logout', {}, auth(b.token));
  const me = await call('GET', '/api/auth/me', undefined, auth(b.token));
  check('SESS-01', 'cookie de sessão reutilizado após logout', '401', `logout=${lo.status} me=${me.status}`, lo.status === 200 && me.status === 401);

  // 9. Força bruta no login (por último: consome a cota do IP de origem)
  let got429 = false; let tries = 0;
  for (; tries < 40 && !got429; tries++) {
    const r = await call('POST', '/api/auth/login', { email: a.email, password: `errada-${tries}` });
    got429 = r.status === 429;
  }
  check('RATE-01', 'força bruta no login', '429 antes de 40 tentativas', `429 na tentativa ${got429 ? tries : '—'}`, got429);

  const failed = results.filter((r) => !r.pass);
  const report = { kind: 'AUTOMATED_ADVERSARIAL_PASS_NOT_INDEPENDENT', base: BASE, at: new Date().toISOString(), total: results.length, failed: failed.length, results };
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} verificações passaram.`);
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
