// Diretiva 009 + RT-05 (Red Team D008): cada rodada do Vitest usa UMA pasta temporária própria. Antes de os
// workers subirem, TMPDIR/TEMP/TMP apontam para ela (os.tmpdir() dos testes, dos workers e dos processos filhos
// cai lá); no fim a pasta inteira é removida. Antes, a limpeza apagava por prefixo + data de modificação e podia
// levar arquivos de OUTRO processo — e ainda deixava ~14 pastas para trás por rodada.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export default function setup(): () => void {
  const saved = { TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, TMP: process.env.TMP };
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), `ontabs-vitest-run-${crypto.randomBytes(3).toString('hex')}-`));
  process.env.TMPDIR = runDir;
  process.env.TEMP = runDir;
  process.env.TMP = runDir;
  process.env.ONTABS_VITEST_RUN_DIR = runDir;
  return () => {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    delete process.env.ONTABS_VITEST_RUN_DIR;
    try { fs.rmSync(runDir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* fica para o sistema limpar */ }
  };
}
