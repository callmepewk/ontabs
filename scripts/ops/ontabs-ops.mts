// scripts/ops/ontabs-ops.mts — camada única de automação do OnTabs (Diretiva final §5).
// Uso:  npx tsx scripts/ops/ontabs-ops.mts <workflow> [opções]      (lista: npx tsx scripts/ops/ontabs-ops.mts list)
// Cada execução grava result.json em artifacts/ops/<data>_<workflow>/ (fora do Git) e sai com:
//   0 = aprovado · 1 = reprovado · 2 = erro de execução/pré-condição · 3 = tempo esgotado
// Escreve SOMENTE em artifacts/ops/ e, no workflow backup, na pasta de destino do backup. Nunca altera data/ nem uploads/.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

// Diretiva 009: fileURLToPath decodifica espaços/acentos (antes: URL.pathname deixava "%20" no caminho)
const SELF = fileURLToPath(import.meta.url);
export const REPO = path.resolve(path.dirname(SELF), '..', '..');
const IS_WIN = process.platform === 'win32';
type Status = 'PASS' | 'FAIL' | 'ERROR' | 'TIMEOUT' | 'DRY_RUN' | 'SKIPPED_RECENT';
export interface WorkflowResult { id: string; workflow: string; status: Status; startedAt: string; seconds: number; details: Record<string, unknown>; evidenceDir: string }
interface Ctx { args: string[]; out: string; dryRun: boolean }
interface Workflow { id: string; name: string; goal: string; timeoutSec: number; writes: string; run: (c: Ctx) => Promise<{ status: Status; details: Record<string, unknown> }> }

const opsRoot = () => (process.env.ONTABS_OPS_OUT ? path.resolve(process.env.ONTABS_OPS_OUT) : path.join(REPO, 'artifacts', 'ops'));
const flag = (args: string[], name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const sha256File = (f: string) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
/**
 * Caminho absoluto → URL aceita pelo import() ESM. No Windows, "C:\\Users\\…" vira "file:///C:/Users/…"
 * (espaços, acentos e # codificados). `windows` só existe para testar o comportamento do Windows em outro SO.
 */
export function moduleUrl(absPath: string, windows = process.platform === 'win32'): string {
  return pathToFileURL(absPath, { windows }).href;
}

/** Caminho relativo de manifesto aceitável: sem absoluto, unidade, "..", nem barra invertida. */
export function isSafeRelative(rel: string): boolean {
  if (typeof rel !== 'string' || !rel || rel.includes('\0') || rel.includes('\\') || /^[A-Za-z]:/.test(rel) || path.isAbsolute(rel)) return false;
  return rel.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}

/** Backups completos (com manifesto ONTABS_BACKUP) em ordem cronológica. Ignora qualquer outra pasta. */
function listBackups(dest: string): { dir: string; createdAt: number }[] {
  if (!fs.existsSync(dest)) return [];
  const out: { dir: string; createdAt: number }[] = [];
  for (const d of fs.readdirSync(dest)) {
    if (!/^ontabs-backup-[0-9TZ-]+$/.test(d)) continue;
    try {
      const man = JSON.parse(fs.readFileSync(path.join(dest, d, 'backup-manifest.json'), 'utf8')) as { kind?: string; createdAt?: string };
      // RT-08 (Red Team D008): data no futuro (ou inválida) não conta — senão "--skip-if-recent-hours" pularia para sempre
      const t = man.createdAt ? new Date(man.createdAt).getTime() : NaN;
      if (man.kind === 'ONTABS_BACKUP' && Number.isFinite(t) && t <= Date.now() + 5 * 60_000) out.push({ dir: d, createdAt: t });
    } catch { /* sem manifesto: não é um backup deste workflow */ }
  }
  return out.sort((a, b) => a.createdAt - b.createdAt);
}

function walk(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p, base) : d.isFile() ? [path.relative(base, p).split(path.sep).join('/')] : [];
  });
}
function run(cmd: string, args: string[], timeoutSec: number, env: NodeJS.ProcessEnv = {}) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: REPO, encoding: 'utf8', timeout: timeoutSec * 1000, shell: IS_WIN, env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 });
  return { code: r.status ?? (r.signal ? 124 : 2), timedOut: r.signal === 'SIGTERM' && Date.now() - t0 >= timeoutSec * 1000 - 50, stdout: r.stdout ?? '', stderr: r.stderr ?? '', seconds: Math.round((Date.now() - t0) / 100) / 10 };
}
async function freePort(): Promise<number> {
  return new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => res(p)); }); });
}
async function httpJson(url: string, timeoutMs = 2000): Promise<{ status: number; json: any } | null> {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) }); return { status: r.status, json: await r.json().catch(() => null) }; } catch { return null; }
}
/** Sobe um backend isolado (porta livre, servindo o dist/) só para os workflows de verificação; devolve como parar. */
async function startIsolatedBackend(): Promise<{ url: string; stop: () => Promise<void>; proc: ChildProcess }> {
  if (!fs.existsSync(path.join(REPO, 'dist', 'index.html'))) throw new Error('dist/ ausente: rode o workflow build (ou npm run build) antes.');
  const port = await freePort();
  // Banco e uploads TEMPORÁRIOS: a verificação nunca cria contas/músicas nos dados reais do usuário
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-verify-'));
  const proc = spawn(process.execPath, [path.join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'src/server/server.ts'], {
    cwd: REPO, stdio: 'ignore',
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ONTABS_DB_PATH: path.join(sandbox, 'store.json'), ONTABS_UPLOADS_DIR: path.join(sandbox, 'uploads') },
  });
  const url = `http://127.0.0.1:${port}`;
  // Encerra o backend e só então apaga a pasta temporária (antes: limpeza agendada que nunca rodava)
  const stop = async () => {
    if (proc.exitCode === null) { const exited = new Promise((r) => proc.once('exit', r)); proc.kill(); await Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]); }
    fs.rmSync(sandbox, { recursive: true, force: true });
  };
  for (let i = 0; i < 80; i++) { if ((await httpJson(`${url}/api/health`))?.status === 200) return { url, proc, stop }; await new Promise((r) => setTimeout(r, 250)); }
  await stop();
  throw new Error('backend isolado não respondeu em 20 s');
}

// ---------------------------------------------------------------------------------------------------------------
export const WORKFLOWS: Workflow[] = [
  {
    id: 'WF-01', name: 'doctor', timeoutSec: 30, writes: 'nada (só leitura)',
    goal: 'Diagnóstico inicial: Node, dependências, build, porta 3001, Git, configuração local e manifesto.',
    async run() {
      const problems: string[] = []; const d: Record<string, unknown> = {};
      const major = Number(process.versions.node.split('.')[0]); d.node = process.versions.node; if (major < 20) problems.push(`Node ${process.versions.node} < 20`);
      d.depsInstalled = fs.existsSync(path.join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs')); if (!d.depsInstalled) problems.push('node_modules ausente (npm ci)');
      const distIndex = path.join(REPO, 'dist', 'index.html');
      const newestSrc = Math.max(...walk(path.join(REPO, 'src')).map((f) => fs.statSync(path.join(REPO, 'src', f)).mtimeMs));
      d.build = fs.existsSync(distIndex) ? (fs.statSync(distIndex).mtimeMs >= newestSrc ? 'ATUAL' : 'DESATUALIZADO (src mais novo que dist)') : 'AUSENTE';
      const h = await httpJson('http://127.0.0.1:3001/api/health');
      d.port3001 = h ? (h.json?.service === 'ontabs-independent-runtime' ? 'OCUPADA_PELO_ONTABS' : `OCUPADA_POR_OUTRO (HTTP ${h.status})`) : 'LIVRE_OU_SEM_HTTP';
      const g = (a: string[]) => run('git', a, 10).stdout.trim();
      d.git = { branch: g(['branch', '--show-current']), head: g(['rev-parse', '--short', 'HEAD']), statusEntries: g(['status', '--porcelain']).split('\n').filter(Boolean).length };
      const cfg = path.join(REPO, 'ontabs.config.local');
      const mode = fs.existsSync(cfg) ? (/ONTABS_REGISTRATION_MODE\s*=\s*(\w+)/.exec(fs.readFileSync(cfg, 'utf8'))?.[1] ?? 'open') : 'open (sem ontabs.config.local)';
      d.registrationMode = mode; // nunca lê/mostra o código de convite
      const manifest = path.join(REPO, 'scripts', 'git_delivery_manifest.txt');
      if (fs.existsSync(manifest)) {
        const entries = fs.readFileSync(manifest, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
        const tracked = new Set(run('git', ['ls-files'], 15).stdout.split('\n'));
        const missing = entries.filter((e) => !fs.existsSync(path.join(REPO, e)) && !tracked.has(e));
        d.manifest = { entries: entries.length, missingUntracked: missing.length };
        if (missing.length) problems.push(`${missing.length} itens do manifesto ausentes e não rastreados`);
      } else d.manifest = 'AUSENTE';
      d.problems = problems;
      return { status: problems.length ? 'FAIL' : 'PASS', details: d };
    },
  },
  {
    id: 'WF-02', name: 'test-affected', timeoutSec: 900, writes: 'data/test-*.json (fixtures dos testes)',
    goal: 'Roda só os testes ligados aos arquivos alterados (vitest related). Mudança de configuração ⇒ suíte completa.',
    async run({ args }) {
      const explicit = args.filter((a) => !a.startsWith('--'));
      const changed = explicit.length ? explicit : run('git', ['status', '--porcelain', '-uall'], 15).stdout.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, ''));
      const code = changed.filter((f) => /^src\/.*\.(ts|tsx)$/.test(f) && fs.existsSync(path.join(REPO, f)));
      const config = changed.some((f) => /^(package(-lock)?\.json|vite\.config\.ts|tsconfig.*\.json|vitest\.config\.\w+)$/.test(f));
      const full = config || args.includes('--full');
      if (!full && code.length === 0) return { status: 'PASS', details: { changed: changed.length, selected: 0, note: 'nenhum arquivo de src/ alterado' } };
      const vargs = full ? ['vitest', 'run'] : ['vitest', 'related', '--run', ...code];
      const r = run('npx', vargs, 900);
      // eslint-disable-next-line no-control-regex -- remove as cores ANSI da saída do vitest
      const summary = /Tests\s+([^\n]+)/.exec(r.stdout.replace(/\x1b\[[0-9;]*m/g, ''))?.[1]?.trim();
      return { status: r.timedOut ? 'TIMEOUT' : r.code === 0 ? 'PASS' : 'FAIL', details: { mode: full ? 'FULL' : 'RELATED', files: code.length, summary, seconds: r.seconds } };
    },
  },
  {
    id: 'WF-03', name: 'claims', timeoutSec: 120, writes: 'nada',
    goal: 'Auditoria de promessas da interface (lista de proibições conhecidas + código morto).',
    async run() {
      const r = run('npx', ['vitest', 'run', 'src/pages/__tests__/productClaims.test.ts'], 120);
      // eslint-disable-next-line no-control-regex -- remove as cores ANSI da saída do vitest
      return { status: r.code === 0 ? 'PASS' : 'FAIL', details: { summary: /Tests\s+([^\n]+)/.exec(r.stdout.replace(/\x1b\[[0-9;]*m/g, ''))?.[1]?.trim(), seconds: r.seconds } };
    },
  },
  {
    id: 'WF-04', name: 'a11y', timeoutSec: 900, writes: 'evidências; backend isolado com banco e uploads temporários (descartados ao fim)',
    goal: 'Responsividade (360/768/1280) e acessibilidade WCAG 2.1 A/AA em todas as telas, no Chrome.',
    async run({ out }) {
      const be = await startIsolatedBackend();
      try {
        const r = run('npx', ['tsx', 'scripts/audit/responsiveA11yAudit.ts', path.join(out, 'a11y')], 900, { ONTABS_URL: be.url });
        const rep = JSON.parse(fs.readFileSync(path.join(out, 'a11y', 'responsive_a11y_report.json'), 'utf8')).summary;
        return { status: r.code === 0 ? 'PASS' : 'FAIL', details: rep };
      } finally { await be.stop(); }
    },
  },
  {
    id: 'WF-05', name: 'security', timeoutSec: 600, writes: 'contas de teste num banco TEMPORÁRIO do backend isolado (descartado ao fim); com --url, na instância alvo',
    goal: 'Passada adversarial HTTP (autorização, IDOR, sessão HttpOnly, CSRF, upload, CORS, força bruta) contra um backend isolado, ou contra --url (ex.: a URL do túnel).',
    async run({ args, out }) {
      const target = flag(args, '--url');
      const be = target ? null : await startIsolatedBackend();
      try {
        const r = run('npx', ['tsx', 'scripts/security/adversarialPassMaster.mts', target ?? be!.url, path.join(out, 'adversarial.json')], 600);
        const rep = JSON.parse(fs.readFileSync(path.join(out, 'adversarial.json'), 'utf8'));
        return { status: r.code === 0 ? 'PASS' : 'FAIL', details: { target: target ?? 'backend isolado', total: rep.total, failed: rep.failed } };
      } finally { await be?.stop(); }
    },
  },
  {
    id: 'WF-06', name: 'backup', timeoutSec: 600, writes: '<destino>/ontabs-backup-<data>/ (--dest, ONTABS_BACKUP_DIR ou backups/)',
    goal: 'Copia data/ (sem fixtures de teste) e uploads/ com manifesto SHA-256. Somente leitura na origem. '
      + 'HD-09: --skip-if-recent-hours N (não repete se já há backup recente) e --keep N (retenção: apaga só backups antigos criados por este workflow).',
    async run({ args, dryRun }) {
      const dest = path.resolve(REPO, flag(args, '--dest') ?? process.env.ONTABS_BACKUP_DIR ?? 'backups');
      const recentHours = Number(flag(args, '--skip-if-recent-hours') ?? 0);
      const keep = Number(flag(args, '--keep') ?? 0);
      const existing = listBackups(dest);
      if (recentHours > 0 && existing.length && Date.now() - existing[existing.length - 1].createdAt < recentHours * 3600_000) {
        return { status: 'SKIPPED_RECENT', details: { dest, latest: existing[existing.length - 1].dir, recentHours } };
      }
      const root = path.resolve(REPO, flag(args, '--root') ?? '.'); // --root: outra raiz (usado pelos testes)
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const target = path.join(dest, `ontabs-backup-${stamp}`);
      const plan: { rel: string; bytes: number }[] = [];
      for (const top of ['data', 'uploads']) for (const f of walk(path.join(root, top))) {
        if (top === 'data' && /(^|\/)test-[^/]*$/.test(f)) continue; // fixtures dos testes não são dados do usuário
        plan.push({ rel: `${top}/${f}`, bytes: fs.statSync(path.join(root, top, f)).size });
      }
      const totalBytes = plan.reduce((a, b) => a + b.bytes, 0);
      if (dryRun) return { status: 'DRY_RUN', details: { target, files: plan.length, totalBytes } };
      const files: Record<string, string> = {};
      // grava numa pasta .partial e só renomeia no fim: um backup interrompido nunca conta como backup
      const partial = `${target}.partial`;
      for (const { rel } of plan) {
        const src = path.join(root, rel); const dst = path.join(partial, rel);
        fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst);
        files[rel] = sha256File(dst);
        if (files[rel] !== sha256File(src)) throw new Error(`cópia divergente: ${rel}`);
      }
      fs.mkdirSync(partial, { recursive: true });
      fs.writeFileSync(path.join(partial, 'backup-manifest.json'), JSON.stringify({ kind: 'ONTABS_BACKUP', createdAt: new Date().toISOString(), files, totalBytes }, null, 2));
      fs.renameSync(partial, target);
      const removed: string[] = [];
      if (keep > 0) {
        // retenção: só pastas ontabs-backup-* com manifesto ONTABS_BACKUP (criadas por este workflow), as mais antigas
        const all = listBackups(dest);
        for (const old of all.slice(0, Math.max(0, all.length - keep))) {
          fs.rmSync(path.join(dest, old.dir), { recursive: true, force: true });
          removed.push(old.dir);
        }
      }
      const insideOneDrive = /onedrive/i.test(dest);
      return { status: 'PASS', details: { target, files: plan.length, totalBytes, keep: keep || 'sem retenção', removedByRetention: removed, insideOneDrive } };
    },
  },
  {
    id: 'WF-07', name: 'restore-verify', timeoutSec: 600, writes: 'pasta temporária isolada (apagada ao fim; nunca o data/ real)',
    goal: 'Restaura o backup mais recente (ou --from) numa pasta isolada, confere os hashes e abre o banco restaurado.',
    async run({ args }) {
      const dest = path.resolve(REPO, flag(args, '--dest') ?? process.env.ONTABS_BACKUP_DIR ?? 'backups');
      const from = flag(args, '--from') ?? (listBackups(dest).map((b) => path.join(dest, b.dir)).pop());
      if (!from || !fs.existsSync(path.join(from, 'backup-manifest.json'))) return { status: 'ERROR', details: { reason: 'nenhum backup encontrado (rode o workflow backup)' } };
      const man = JSON.parse(fs.readFileSync(path.join(from, 'backup-manifest.json'), 'utf8')) as { files: Record<string, string> };
      const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-restore-'));
      try {
        const bad: string[] = [];
        // RT-07 (Red Team D008): o manifesto não pode apontar para fora do backup nem da pasta isolada ("../", absoluto)
        const unsafe = Object.keys(man.files).filter((rel) => !isSafeRelative(rel));
        if (unsafe.length) return { status: 'FAIL', details: { from, reason: 'manifesto com caminho fora do backup', unsafePaths: unsafe } };
        for (const [rel, hash] of Object.entries(man.files)) {
          const dst = path.join(sandbox, rel); fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.copyFileSync(path.join(from, rel), dst);
          if (sha256File(dst) !== hash) bad.push(rel);
        }
        // O banco restaurado precisa abrir com o código atual (não só "os bytes batem")
        const store = path.join(sandbox, 'data', 'ontabs-store.json');
        // RT-03 (Red Team D008): backup sem banco, ou com banco ilegível, REPROVA. Antes, o db.ts engolia o erro de
        // leitura, abria um banco vazio e o resultado era PASS com 0 usuários.
        if (!fs.existsSync(store)) return { status: 'FAIL', details: { from, reason: 'o backup não contém data/ontabs-store.json', hashMismatches: bad } };
        let raw: Record<string, unknown>;
        try {
          raw = JSON.parse(fs.readFileSync(store, 'utf8')) as Record<string, unknown>;
        } catch (e) {
          return { status: 'FAIL', details: { from, reason: `banco restaurado ilegível: ${(e as Error).message}`, hashMismatches: bad } };
        }
        if (!raw || !Array.isArray(raw.users) || !Array.isArray(raw.songs)) {
          return { status: 'FAIL', details: { from, reason: 'banco restaurado sem as coleções users/songs', hashMismatches: bad } };
        }
        let db: Record<string, number> | string = '';
        {
          // Diretiva 009: no Windows o import() ESM exige URL file:// (antes: "C:\\..." → "Received protocol 'c:'").
          // ONTABS_DB_PATH aponta para a cópia restaurada ANTES do import: a instância padrão do db.ts também
          // abre só a cópia, nunca o banco real do usuário.
          const prevDbPath = process.env.ONTABS_DB_PATH;
          process.env.ONTABS_DB_PATH = store;
          let Database: new (p: string) => unknown;
          try {
            ({ Database } = await import(moduleUrl(path.join(REPO, 'src', 'server', 'db.ts'))));
          } finally {
            if (prevDbPath === undefined) delete process.env.ONTABS_DB_PATH; else process.env.ONTABS_DB_PATH = prevDbPath;
          }
          const restored = new Database(store) as { listAllSongIdsForAudit?: unknown; data: Record<string, unknown[]> };
          const data = (restored as unknown as { data: Record<string, unknown[] | undefined> }).data;
          db = { users: data.users?.length ?? 0, songs: data.songs?.length ?? 0, tablatures: data.tablatures?.length ?? 0, setlists: data.setlists?.length ?? 0 };
          // o código atual precisa enxergar o mesmo conteúdo que está no arquivo (não um banco vazio de recuperação)
          if (db.users !== (raw.users as unknown[]).length || db.songs !== (raw.songs as unknown[]).length) {
            return { status: 'FAIL', details: { from, reason: 'o código atual abriu um banco diferente do arquivo restaurado', restoredDatabase: db, hashMismatches: bad } };
          }
        }
        return { status: bad.length ? 'FAIL' : 'PASS', details: { from, files: Object.keys(man.files).length, hashMismatches: bad, restoredDatabase: db } };
      } finally { fs.rmSync(sandbox, { recursive: true, force: true }); }
    },
  },
  {
    id: 'WF-08', name: 'build', timeoutSec: 600, writes: 'dist/',
    goal: 'Checagem de tipos + build de produção (npm run build).',
    async run() {
      const r = run('npm', ['run', 'build'], 600);
      return { status: r.timedOut ? 'TIMEOUT' : r.code === 0 ? 'PASS' : 'FAIL', details: { seconds: r.seconds, tail: (r.stdout + r.stderr).trim().split('\n').slice(-3) } };
    },
  },
  {
    id: 'WF-10', name: 'demo', timeoutSec: 120,
    writes: 'check: nada (lê o banco como texto) · reset --yes: só registros da conta demo no banco indicado (backup antes)',
    goal: 'Conta demo (demo@ontabs.local): "check" confere se existe, é isolada (papel user, sem admin) e se a senha pública '
      + 'confere; "reset --yes" a devolve ao estado inicial sem tocar em outras contas (recusa com o OnTabs aberto na 3001).',
    async run({ args, out }) {
      const mode = args.find((a) => a === 'check' || a === 'reset') ?? 'check';
      const dbPath = path.resolve(flag(args, '--db') ?? process.env.ONTABS_DB_PATH ?? path.join(REPO, 'data', 'ontabs-store.json'));
      const { DEMO_EMAIL, DEMO_PASSWORD, DEMO_USER_ID, DEMO_SAMPLES, resetDemoAccount } = await import(moduleUrl(path.join(REPO, 'src', 'server', 'demoAccount.ts')));
      const { verifyPassword } = await import(moduleUrl(path.join(REPO, 'src', 'server', 'auth.ts')));
      const inspect = () => {
        if (!fs.existsSync(dbPath)) return { exists: false, problems: ['banco não encontrado: ' + dbPath + ' (a conta é criada na próxima inicialização do OnTabs)'] };
        const data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        const u = (data.users ?? []).find((x: { email?: string }) => String(x.email).toLowerCase() === DEMO_EMAIL);
        const problems: string[] = [];
        if (!u) problems.push('conta demo ausente (é criada na próxima inicialização do OnTabs)');
        else {
          if (u.id !== DEMO_USER_ID || !u.isDemo) problems.push('o e-mail demo pertence a uma conta que NÃO é a demo');
          if (u.role !== 'user') problems.push('papel inesperado: ' + u.role);
          if (!verifyPassword(DEMO_PASSWORD, u.passwordHash, u.salt)) problems.push('a senha pública não confere');
          if ('password' in u) problems.push('campo de senha em texto puro presente');
        }
        const songs = (data.songs ?? []).filter((x: { userId: string }) => x.userId === DEMO_USER_ID).map((x: { id: string }) => x.id);
        const missing = DEMO_SAMPLES.map((d: { songId: string }) => d.songId).filter((id: string) => !songs.includes(id));
        if (u && missing.length) problems.push('exemplos ausentes: ' + missing.join(', '));
        // Red Team D011 F-06: exemplo sem tablatura também é problema (antes: PASS)
        const tabs = new Set((data.tablatures ?? []).filter((t: { userId: string }) => t.userId === DEMO_USER_ID).map((t: { id: string }) => t.id));
        const missingTabs = DEMO_SAMPLES.map((d: { tabId: string }) => d.tabId).filter((id: string) => !tabs.has(id));
        if (u && missingTabs.length) problems.push('exemplos sem tablatura: ' + missingTabs.join(', '));
        return { exists: Boolean(u), role: u?.role, isDemo: u?.isDemo, demoSongs: songs.length, missingSamples: missing, problems };
      };
      if (mode === 'check') { const d = inspect(); return { status: d.problems.length ? 'FAIL' : 'PASS', details: { db: dbPath, ...d } }; }
      if (!args.includes('--yes')) return { status: 'ERROR', details: { error: 'reset altera o banco: confirme com --yes', db: dbPath } };
      // Red Team D011 F-10: confere a 3001 SEMPRE (antes: pulava com --db) e também a porta indicada em --port
      for (const port of [3001, Number(flag(args, '--port')) || 0].filter((x) => x > 0)) {
        const h = await httpJson(`http://127.0.0.1:${port}/api/health`);
        if (h) return { status: 'ERROR', details: { error: `feche o OnTabs (porta ${port} respondendo) antes do reset, para não haver duas escritas no banco` } };
      }
      // cópia do banco exatamente como estava, com hash, antes de qualquer escrita
      const bkDir = path.join(out, 'backup-antes-do-reset'); fs.mkdirSync(bkDir, { recursive: true });
      const bkFile = path.join(bkDir, path.basename(dbPath)); fs.copyFileSync(dbPath, bkFile);
      if (sha256File(bkFile) !== sha256File(dbPath)) return { status: 'ERROR', details: { error: 'cópia prévia do banco não confere; reset cancelado' } };
      const bk = { evidenceDir: path.relative(REPO, bkFile), sha256: sha256File(bkFile) };
      const { Database } = await import(moduleUrl(path.join(REPO, 'src', 'server', 'db.ts')));
      const uploads = process.env.ONTABS_UPLOADS_DIR ? path.resolve(process.env.ONTABS_UPLOADS_DIR) : path.join(REPO, 'uploads');
      const r = resetDemoAccount(new Database(dbPath), uploads);
      const d = inspect();
      return { status: r.provision.status !== 'CONFLICT_REAL_ACCOUNT' && !d.problems.length ? 'PASS' : 'FAIL', details: { db: dbPath, reset: r, after: d, backup: bk } };
    },
  },
  {
    id: 'WF-11', name: 'e2e', timeoutSec: 900,
    writes: 'evidências; backend isolado com banco e uploads temporários (descartados ao fim); com --url, a conta demo da instância alvo',
    goal: 'Jornada real no navegador com a conta demo (login → conversão → edição → áudio medido → salvar → refresh → exportar → sair) '
      + 'e cobertura de todas as rotas (visitante e demo). Use --url para rodar contra o OnTabs aberto ou a URL do túnel.',
    async run({ args, out }) {
      const target = flag(args, '--url');
      const be = target ? null : await startIsolatedBackend();
      const base = target ?? be!.url;
      const extra = flag(args, '--chrome') ? ['--chrome', flag(args, '--chrome')!] : [];
      try {
        const j = run(process.execPath, ['scripts/e2e/d011ProductJourney.mjs', '--base', base, '--out', path.join(out, 'journey'), ...extra], 600);
        const rc = run(process.execPath, ['scripts/e2e/d011RouteCoverage.mjs', '--base', base, '--out', path.join(out, 'routes'), ...extra], 300);
        const read = (f: string) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
        const jr = read(path.join(out, 'journey', 'journey.json'));
        const rr = read(path.join(out, 'routes', 'route_coverage.json'));
        const details = {
          target: target ?? 'backend isolado',
          journey: jr ? { passed: jr.passed, failed: jr.failed, failedSteps: jr.steps?.filter((s: { status: string }) => s.status !== 'PASS').map((s: { id: string; error?: string }) => `${s.id}: ${s.error}`) } : { error: j.stderr.slice(-500) || j.stdout.slice(-500) },
          routes: rr ? { total: rr.total, failed: rr.failed } : { error: rc.stderr.slice(-500) },
        };
        return { status: j.code === 0 && rc.code === 0 ? 'PASS' : j.code === 2 || rc.code === 2 ? 'ERROR' : 'FAIL', details };
      } finally { await be?.stop(); }
    },
  },
  {
    id: 'WF-12', name: 'full-qa', timeoutSec: 3600, writes: 'o que cada etapa escreve (artifacts/ops/, dist/, bancos temporários)',
    goal: 'Ponto único de QA completo: doctor → build → testes (suíte completa) → e2e → security → a11y → restore-verify → report. '
      + 'Não para no primeiro erro; o resultado lista cada etapa.',
    async run({ args }) {
      const url = flag(args, '--url');
      const steps: [string, string[]][] = [
        ['doctor', []], ['build', []], ['test-affected', ['--full']], ['e2e', url ? ['--url', url] : []],
        ['security', url ? ['--url', url] : []], ['a11y', []], ['restore-verify', []],
      ];
      const rows: { workflow: string; status: Status; seconds: number; evidence: string }[] = [];
      for (const [name, a] of steps) {
        const r = await runWorkflow(name, a);
        rows.push({ workflow: name, status: r.status, seconds: r.seconds, evidence: r.evidenceDir });
        console.error(`[full-qa] ${name}: ${r.status} (${r.seconds}s)`);
      }
      await runWorkflow('report');
      // doctor reprova com a árvore Git suja (ex.: durante desenvolvimento) — isso não invalida o produto, mas aparece
      return { status: rows.every((r) => r.status === 'PASS') ? 'PASS' : 'FAIL', details: { rows } };
    },
  },
  {
    id: 'WF-09', name: 'report', timeoutSec: 30, writes: 'artifacts/ops/latest_report.json',
    goal: 'Consolida o último resultado de cada workflow num relatório único.',
    async run() {
      const root = opsRoot();
      const latest: Record<string, WorkflowResult> = {};
      for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).sort()) {
        const f = path.join(root, d, 'result.json');
        if (fs.existsSync(f)) { const r = JSON.parse(fs.readFileSync(f, 'utf8')) as WorkflowResult; if (r.workflow !== 'report') latest[r.workflow] = r; }
      }
      const rows = Object.values(latest).map((r) => ({ id: r.id, workflow: r.workflow, status: r.status, at: r.startedAt, seconds: r.seconds }));
      fs.mkdirSync(root, { recursive: true });
      fs.writeFileSync(path.join(root, 'latest_report.json'), JSON.stringify({ at: new Date().toISOString(), rows }, null, 2));
      return { status: rows.some((r) => r.status === 'FAIL' || r.status === 'ERROR') ? 'FAIL' : 'PASS', details: { rows } };
    },
  },
];

export async function runWorkflow(name: string, args: string[] = []): Promise<WorkflowResult> {
  const wf = WORKFLOWS.find((w) => w.name === name || w.id === name);
  if (!wf) throw new Error(`workflow desconhecido: ${name}`);
  const startedAt = new Date().toISOString();
  // ONTABS_OPS_OUT: os testes da própria automação gravam em pasta temporária, sem misturar com execuções reais
  const out = path.join(opsRoot(), `${startedAt.replace(/[:.]/g, '-')}_${wf.name}`);
  const dryRun = args.includes('--dry-run');
  if (!dryRun) fs.mkdirSync(out, { recursive: true });
  const t0 = Date.now();
  let status: Status; let details: Record<string, unknown>;
  try {
    const timer = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('__TIMEOUT__')), wf.timeoutSec * 1000).unref());
    ({ status, details } = await Promise.race([wf.run({ args, out, dryRun }), timer]));
  } catch (e) {
    const msg = String((e as Error).message);
    status = msg === '__TIMEOUT__' ? 'TIMEOUT' : 'ERROR'; details = { error: msg };
  }
  const result: WorkflowResult = { id: wf.id, workflow: wf.name, status, startedAt, seconds: Math.round((Date.now() - t0) / 100) / 10, details, evidenceDir: dryRun ? '(simulação: nada gravado)' : path.relative(REPO, out) };
  if (!dryRun) fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2));
  return result;
}

const EXIT: Record<Status, number> = { PASS: 0, DRY_RUN: 0, SKIPPED_RECENT: 0, FAIL: 1, ERROR: 2, TIMEOUT: 3 };
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(SELF);
if (isMain) {
  const [name, ...rest] = process.argv.slice(2);
  if (!name || name === 'list' || name === '--help') {
    for (const w of WORKFLOWS) console.log(`${w.id}  ${w.name.padEnd(15)} ${w.goal}\n${' '.repeat(22)}escreve: ${w.writes} · timeout ${w.timeoutSec}s`);
    process.exit(0);
  }
  runWorkflow(name, rest).then((r) => { console.log(JSON.stringify(r, null, 2)); process.exit(EXIT[r.status]); }).catch((e) => { console.error(String(e)); process.exit(2); });
}
