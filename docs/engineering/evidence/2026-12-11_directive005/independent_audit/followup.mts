// Follow-up: isola 4.2 (JSON inválido), comportamento do socket após 413, e 1.22 (visitor "System")
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
const PROJECT = '/home/claude/local/ontabs';
process.chdir('/tmp/audit/root');
const DBFILE = '/tmp/audit/followup-db.json';
for (const f of fs.readdirSync('/tmp/audit')) if (f.startsWith('followup-db.json')) fs.rmSync('/tmp/audit/' + f);
const { dispatchApiRequest } = await import(PROJECT + '/src/server/routes.ts');
const { Database } = await import(PROJECT + '/src/server/db.ts');
const db = new Database(DBFILE);
const server = http.createServer((req, res) => { dispatchApiRequest(req, res, db); });
await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
const port = (server.address() as any).port;
const out: string[] = [];
const log = (s: string) => { console.log(s); out.push(s); };

function rq(method: string, p: string, body?: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; text: string }>((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, agent: false, headers: { 'Content-Type': 'application/json', ...headers } }, (res) => {
      let t = ''; res.on('data', (c) => (t += c)); res.on('end', () => resolve({ status: res.statusCode!, text: t }));
    });
    r.on('error', (e) => resolve({ status: -1, text: String(e) }));
    if (body !== undefined) r.write(body);
    r.end();
  });
}

let r = await rq('POST', '/api/setlists', '{"name": ');
log(`[F1 JSON inválido, conexão nova] POST /api/setlists body='{"name": ' -> ${r.status} ${r.text.slice(0, 150)}`);
r = await rq('POST', '/api/setlists', '{"name":"ok","name":{"__proto__":1}}');
log(`[F2 chave duplicada] -> ${r.status} ${r.text.slice(0, 150)}`);
r = await rq('POST', '/api/music/convert', '{}', { 'X-Visitor-Id': 'System' });
const j = JSON.parse(r.text);
log(`[F3 X-Visitor-Id: System] -> ${r.status} song.userId=${j.song?.userId}`);
r = await rq('POST', '/api/music/convert', '{}', { 'X-Visitor-Id': 'vis_system' });
log(`[F4 X-Visitor-Id: vis_system] -> ${r.status} song.userId=${JSON.parse(r.text).song?.userId}`);

// F5: 11 MB por socket cru — o servidor fecha a conexão após o 413?
await new Promise<void>((resolve) => {
  const s = net.connect(port, '127.0.0.1');
  const total = 11 * 1024 * 1024;
  const t0 = Date.now();
  let resp = '';
  let sent = 0;
  s.on('connect', () => {
    s.write(`POST /api/tabs HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: ${total}\r\n\r\n`);
    const chunk = Buffer.alloc(64 * 1024, 0x61);
    const pump = () => { while (sent < total) { sent += chunk.length; if (!s.write(chunk)) { s.once('drain', pump); return; } } };
    pump();
  });
  s.on('data', (d) => { if (!resp) log(`[F5] resposta após ${Date.now() - t0}ms: ${d.toString().split('\r\n')[0]} (bytes enviados até agora ~${sent})`); resp += d; });
  s.on('close', () => { log(`[F5] socket fechado após ${Date.now() - t0}ms; bytes enviados ~${sent}`); resolve(); });
  s.on('error', (e) => log(`[F5] erro socket: ${e.message}`));
  setTimeout(() => { log(`[F5] após 8s o socket ainda está aberto? ${!s.destroyed}; bytes enviados ~${sent}/${total}`); s.destroy(); }, 8000);
});

// F6: keep-alive reaproveitado após 413 (o que causou o ECONNRESET em 4.2)
await new Promise<void>((resolve) => {
  const s = net.connect(port, '127.0.0.1');
  const t0 = Date.now();
  s.on('connect', () => {
    const big = 'a'.repeat(10 * 1024 * 1024 + 100);
    s.write(`POST /api/tabs HTTP/1.1\r\nHost: x\r\nContent-Length: ${big.length}\r\n\r\n${big}`);
    setTimeout(() => s.write(`GET /api/health HTTP/1.1\r\nHost: x\r\n\r\n`), 500);
  });
  let n = 0;
  s.on('data', (d) => { const lines = d.toString().match(/HTTP\/1\.1 \d+/g); if (lines) { n += lines.length; log(`[F6] +${Date.now() - t0}ms ${lines.join(' ')}`); } });
  setTimeout(() => { log(`[F6] respostas recebidas em 5s: ${n} (esperado 2: 413 + 200 health)`); s.destroy(); resolve(); }, 5000);
});

// F7: concorrência — 30 conexões de 10.5MB pausadas (memória retida)
const m0 = process.memoryUsage().rss;
const socks: net.Socket[] = [];
for (let i = 0; i < 30; i++) {
  const s = net.connect(port, '127.0.0.1');
  s.on('error', () => {});
  s.on('connect', () => { const big = Buffer.alloc(10 * 1024 * 1024 + 4096, 0x61); s.write(`POST /api/tabs HTTP/1.1\r\nHost: x\r\nContent-Length: ${big.length + 50 * 1024 * 1024}\r\n\r\n`); s.write(big); });
  socks.push(s);
}
await new Promise((r) => setTimeout(r, 4000));
log(`[F7] 30 conexões >10MB abertas: RSS ${(m0 / 1e6).toFixed(0)}MB -> ${(process.memoryUsage().rss / 1e6).toFixed(0)}MB; abertas=${socks.filter((s) => !s.destroyed).length}`);
socks.forEach((s) => s.destroy());

fs.writeFileSync('/tmp/audit/followup-output.txt', out.join('\n') + '\n');
server.close();
process.exit(0);
