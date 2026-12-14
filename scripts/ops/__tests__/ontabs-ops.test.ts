// Testes da camada de automação (Diretiva final §5/§6): os workflows precisam funcionar, não só existir.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runWorkflow, WORKFLOWS } from '../ontabs-ops.mts';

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
