// Diretiva 009: os testes usam bancos e pastas de envio temporários (os.tmpdir()). Ao fim da rodada, remove só o
// que ESTA rodada criou (prefixos dos testes do OnTabs + data de modificação a partir do início da rodada).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PREFIXES = ['ontabs-test-', 'ontabs-vitest-'];

export default function setup(): () => void {
  const startedAt = Date.now() - 1000;
  return () => {
    const tmp = os.tmpdir();
    for (const name of fs.readdirSync(tmp)) {
      if (!PREFIXES.some((p) => name.startsWith(p))) continue;
      const full = path.join(tmp, name);
      try {
        if (fs.statSync(full).mtimeMs >= startedAt) fs.rmSync(full, { recursive: true, force: true });
      } catch { /* outro processo pode estar usando; fica para o sistema limpar */ }
    }
  };
}
