// Testes da camada de automação (Diretiva final §5/§6): os workflows precisam funcionar, não só existir.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { runWorkflow, WORKFLOWS, moduleUrl, REPO, isSafeRelative } from '../ontabs-ops.mts';

process.env.ONTABS_OPS_OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-ops-out-'));

function fixtureRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-ops-fixture-'));
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  fs.mkdirSync(path.join(root, 'uploads', 'audio'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data', 'ontabs-store.json'), JSON.stringify({ users: [{ id: 'u1' }], songs: [{ id: 'song_1' }], tablatures: [], setlists: [] }));
  fs.writeFileSync(path.join(root, 'data', 'test-fixture.json'), '{}');
  fs.writeFileSync(path.join(root, 'uploads', 'audio', 'song_1.wav'), Buffer.alloc(2048, 7));
  return root;
}

describe('ontabs-ops — camada única de automação', () => {
  it('cada workflow tem id estável, timeout e escopo de escrita declarados, sem nomes repetidos', () => {
    const ids = WORKFLOWS.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(WORKFLOWS.map((w) => w.name)).size).toBe(ids.length);
    for (const w of WORKFLOWS) { expect(w.id).toMatch(/^WF-\d{2}$/); expect(w.timeoutSec).toBeGreaterThan(0); expect(w.writes.length).toBeGreaterThan(3); }
  });

  it('backup ignora fixtures de teste, e restore-verify confere hashes e abre o banco restaurado', async () => {
    const root = fixtureRoot();
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-ops-dest-'));
    const dry = await runWorkflow('backup', ['--root', root, '--dest', dest, '--dry-run']);
    expect(dry.status).toBe('DRY_RUN');
    expect(fs.readdirSync(dest)).toHaveLength(0); // simulação não grava
    const b = await runWorkflow('backup', ['--root', root, '--dest', dest]);
    expect(b.status).toBe('PASS');
    expect(b.details.files).toBe(2); // ontabs-store.json + song_1.wav (test-fixture.json fica fora)
    const r = await runWorkflow('restore-verify', ['--dest', dest]);
    expect(r.status).toBe('PASS');
    expect(r.details.restoredDatabase).toMatchObject({ users: 1, songs: 1 });
  });

  it('HD-09 · backup automático: não repete se já há backup recente; a retenção apaga SÓ backups antigos deste workflow', async () => {
    const root = fixtureRoot();
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-ops-dest-'));
    fs.mkdirSync(path.join(dest, 'fotos-do-usuario'));
    fs.writeFileSync(path.join(dest, 'fotos-do-usuario', 'a.jpg'), 'x');
    fs.mkdirSync(path.join(dest, 'ontabs-backup-2000-01-01T00-00-00-000Z')); // sem manifesto: não é deste workflow
    const made: string[] = [];
    for (let i = 0; i < 3; i++) {
      const b = await runWorkflow('backup', ['--root', root, '--dest', dest, '--keep', '2']);
      expect(b.status).toBe('PASS');
      made.push(path.basename(String(b.details.target)));
      await new Promise((r) => setTimeout(r, 15));
    }
    const left = fs.readdirSync(dest).sort();
    expect(left).toContain('fotos-do-usuario');
    expect(left).toContain('ontabs-backup-2000-01-01T00-00-00-000Z');
    expect(left).not.toContain(made[0]); // o mais antigo saiu pela retenção
    expect(left).toContain(made[1]);
    expect(left).toContain(made[2]);
    expect(left.some((d) => d.endsWith('.partial'))).toBe(false);
    const skip = await runWorkflow('backup', ['--root', root, '--dest', dest, '--skip-if-recent-hours', '24']);
    expect(skip.status).toBe('SKIPPED_RECENT');
  });

  it('restore-verify reprova um backup corrompido', async () => {
    const root = fixtureRoot();
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-ops-dest-'));
    const b = await runWorkflow('backup', ['--root', root, '--dest', dest]);
    fs.appendFileSync(path.join(String(b.details.target), 'uploads', 'audio', 'song_1.wav'), 'x');
    const r = await runWorkflow('restore-verify', ['--from', String(b.details.target)]);
    expect(r.status).toBe('FAIL');
    expect(r.details.hashMismatches).toEqual(['uploads/audio/song_1.wav']);
  });

  // ── Diretiva 009: restore-verify falhou no Windows ("Received protocol 'c:'") ──
  it('D009 · caminho absoluto do Windows vira URL file:// válida (espaços, acentos, #, %, &, UNC)', () => {
    expect(moduleUrl('C:\\Users\\pedro\\OneDrive\\Desktop\\ontabs-app\\src\\server\\db.ts', true))
      .toBe('file:///C:/Users/pedro/OneDrive/Desktop/ontabs-app/src/server/db.ts');
    expect(moduleUrl('C:\\Users\\Pedro Silva\\Área de Trabalho\\ontabs #1 & 100%\\src\\server\\db.ts', true))
      .toBe('file:///C:/Users/Pedro%20Silva/%C3%81rea%20de%20Trabalho/ontabs%20%231%20&%20100%25/src/server/db.ts');
    expect(moduleUrl('\\\\servidor\\compartilhado\\ontabs\\db.ts', true)).toBe('file://servidor/compartilhado/ontabs/db.ts');
    for (const u of [moduleUrl('D:\\x y\\db.ts', true), moduleUrl('/home/a b/db.ts', false)]) {
      expect(new URL(u).protocol).toBe('file:'); // nunca "c:" / "d:"
    }
    expect(REPO).not.toMatch(/%[0-9A-F]{2}/); // o caminho do repositório não fica codificado
  });

  it('D009 · restore-verify íntegro restaura isolado, abre o banco com o código atual e confere os bytes', async () => {
    const root = fixtureRoot();
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-ops-dest-'));
    const b = await runWorkflow('backup', ['--root', root, '--dest', dest]);
    const r = await runWorkflow('restore-verify', ['--from', String(b.details.target)]);
    expect(r.status).toBe('PASS');
    expect(r.details.hashMismatches).toEqual([]);
    expect(r.details.restoredDatabase).toMatchObject({ users: 1, songs: 1 });
    // a origem não foi tocada
    expect(JSON.parse(fs.readFileSync(path.join(root, 'data', 'ontabs-store.json'), 'utf8')).songs).toHaveLength(1);
  });

  it('D009 · de uma cópia do projeto em pasta com espaços e caracteres especiais (processo separado): íntegro passa, alterado reprova, banco real intocado', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs D009 ção #1 & 100% '));
    const repo = path.join(base, 'ontabs app');
    for (const rel of ['scripts/ops/ontabs-ops.mts', 'src/server/db.ts', 'src/server/accessStateMachine.ts', 'package.json']) {
      fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
      fs.copyFileSync(path.join(REPO, rel), path.join(repo, rel));
    }
    fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(repo, 'node_modules'), 'junction');
    // "banco real" da cópia: não pode ser aberto nem alterado pelo restore-verify
    fs.mkdirSync(path.join(repo, 'data'));
    const realStore = path.join(repo, 'data', 'ontabs-store.json');
    fs.writeFileSync(realStore, JSON.stringify({ users: [{ id: 'real' }], songs: [], tablatures: [] }));
    const realHash = crypto.createHash('sha256').update(fs.readFileSync(realStore)).digest('hex');
    const root = path.join(base, 'origem dos dados ç');
    fs.cpSync(fixtureRoot(), root, { recursive: true });
    const dest = path.join(base, 'backups ç #');
    const out = path.join(base, 'saida ops');
    const tsx = path.join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const ops = (args: string[]) => {
      const r = spawnSync(process.execPath, [tsx, path.join(repo, 'scripts', 'ops', 'ontabs-ops.mts'), ...args], {
        cwd: repo, encoding: 'utf8', timeout: 60_000, env: { ...process.env, VITEST: '', ONTABS_OPS_OUT: out, ONTABS_DB_PATH: '' },
      });
      const json = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
      return { code: r.status, json };
    };
    const b = ops(['backup', '--root', root, '--dest', dest]);
    expect(b.code).toBe(0);
    const ok = ops(['restore-verify', '--from', b.json.details.target]);
    expect(ok.json.status).toBe('PASS');
    expect(ok.code).toBe(0);
    expect(ok.json.details.restoredDatabase).toMatchObject({ users: 1, songs: 1 });
    fs.appendFileSync(path.join(b.json.details.target, 'data', 'ontabs-store.json'), ' ');
    const bad = ops(['restore-verify', '--from', b.json.details.target]);
    expect(bad.json.status).toBe('FAIL');
    expect(bad.code).toBe(1);
    expect(bad.json.details.hashMismatches).toEqual(['data/ontabs-store.json']);
    expect(crypto.createHash('sha256').update(fs.readFileSync(realStore)).digest('hex')).toBe(realHash);
    expect(fs.readdirSync(path.join(repo, 'data'))).toEqual(['ontabs-store.json']); // nada criado ao lado do banco real
  }, 90_000);

  // ── Correções do Red Team D008 ──
  it('RT-03 · banco restaurado ilegível (ou ausente) REPROVA, mesmo com os hashes do manifesto batendo', async () => {
    const root = fixtureRoot();
    fs.writeFileSync(path.join(root, 'data', 'ontabs-store.json'), '{ isto não é json');
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-ops-dest-'));
    const b = await runWorkflow('backup', ['--root', root, '--dest', dest]);
    const r = await runWorkflow('restore-verify', ['--from', String(b.details.target)]);
    expect(r.status).toBe('FAIL');
    expect(String(r.details.reason)).toMatch(/ilegível/);
    const root2 = fixtureRoot();
    fs.rmSync(path.join(root2, 'data', 'ontabs-store.json'));
    const b2 = await runWorkflow('backup', ['--root', root2, '--dest', dest]);
    expect((await runWorkflow('restore-verify', ['--from', String(b2.details.target)])).status).toBe('FAIL');
  });

  it('RT-07 · manifesto com "../" ou caminho absoluto reprova sem gravar fora da pasta isolada', async () => {
    for (const bad of ['../fora.txt', 'data/../../fora.txt', '/etc/x', 'C:\\x', 'C:/x', 'a\\..\\b', '']) expect(isSafeRelative(bad)).toBe(false);
    expect(isSafeRelative('uploads/audio/song_1.wav')).toBe(true);
    const root = fixtureRoot();
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-ops-dest-'));
    const b = await runWorkflow('backup', ['--root', root, '--dest', dest]);
    const target = String(b.details.target);
    const manPath = path.join(target, 'backup-manifest.json');
    const man = JSON.parse(fs.readFileSync(manPath, 'utf8'));
    const marker = `ontabs-rt07-${Date.now()}.txt`;
    fs.writeFileSync(path.join(target, 'x.txt'), 'x');
    man.files[`../../${marker}`] = man.files['uploads/audio/song_1.wav'];
    fs.writeFileSync(manPath, JSON.stringify(man));
    const r = await runWorkflow('restore-verify', ['--from', target]);
    expect(r.status).toBe('FAIL');
    expect(fs.existsSync(path.join(os.tmpdir(), marker))).toBe(false);
  });

  it('RT-08 · backup com data no futuro não conta como recente (o backup automático não fica pulando para sempre)', async () => {
    const root = fixtureRoot();
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-ops-dest-'));
    const fake = path.join(dest, 'ontabs-backup-2099-01-01T00-00-00-000Z');
    fs.mkdirSync(fake);
    fs.writeFileSync(path.join(fake, 'backup-manifest.json'), JSON.stringify({ kind: 'ONTABS_BACKUP', createdAt: '2099-01-01T00:00:00.000Z', files: {} }));
    const r = await runWorkflow('backup', ['--root', root, '--dest', dest, '--skip-if-recent-hours', '24']);
    expect(r.status).toBe('PASS');
  });

  it('restore-verify sem backup é ERRO de pré-condição (não PASS)', async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'ontabs-ops-empty-'));
    expect((await runWorkflow('restore-verify', ['--dest', empty])).status).toBe('ERROR');
  });

  it('doctor devolve o diagnóstico estruturado sem ler o código de convite', async () => {
    const d = await runWorkflow('doctor');
    expect(['PASS', 'FAIL']).toContain(d.status);
    expect(d.details).toHaveProperty('node');
    expect(d.details).toHaveProperty('registrationMode');
    expect(JSON.stringify(d.details)).not.toMatch(/INVITE_CODE/);
  });

  it('workflow desconhecido é recusado', async () => {
    await expect(runWorkflow('nao-existe')).rejects.toThrow(/desconhecido/);
  });
});
