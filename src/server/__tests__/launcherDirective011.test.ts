// D011: a validação nativa roda a jornada do produto (local e pelo túnel) sem tocar nos dados reais.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../../..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');

describe('validação Windows e inicializador (D011)', () => {
  const v = read('scripts/validate_native_windows.ps1');
  const t = read('scripts/start_tunnel.ps1');

  it('PS1 continuam em UTF-8 com BOM e CRLF (Windows PowerShell 5.1)', () => {
    for (const f of ['scripts/validate_native_windows.ps1', 'scripts/start_tunnel.ps1']) {
      const b = fs.readFileSync(path.join(root, f));
      expect(b.subarray(0, 3).toString('hex')).toBe('efbbbf');
      expect(b.toString('utf8').replace(/\r\n/g, '').includes('\n')).toBe(false);
    }
  });

  it('jornada e cobertura de rotas rodam contra o build local (07b/07c) e a demo é conferida (14)', () => {
    expect(v).toMatch(/07b_product_journey.*d011ProductJourney\.mjs --base http:\/\/127\.0\.0\.1:3001/);
    expect(v).toMatch(/07c_route_coverage.*d011RouteCoverage\.mjs/);
    expect(v).toMatch(/14_demo_account.*ontabs-ops\.mts demo check --db/);
  });

  it('o inicializador sobe com banco/uploads temporários antes dos ciclos e os remove depois', () => {
    const sandboxAt = v.indexOf("$env:ONTABS_DB_PATH = Join-Path $qaSandbox 'store.json'");
    const cyclesAt = v.indexOf('# 08 — três ciclos completos');
    const killAt = v.indexOf('# 11 — matar o inicializador');
    const cleanupAt = v.indexOf("Remove-Item Env:ONTABS_DB_PATH, Env:ONTABS_UPLOADS_DIR -ErrorAction SilentlyContinue\r\n  Remove-Item -Recurse -Force $qaSandbox");
    expect(sandboxAt).toBeGreaterThan(0);
    expect(sandboxAt).toBeLessThan(cyclesAt);
    expect(cleanupAt).toBeGreaterThan(killAt);
  });

  it('QA pelo túnel só roda em -TestOnly, quando pedida, e só com acesso remoto confirmado; falha muda o código de saída', () => {
    const i = t.indexOf('if ($env:ONTABS_QA_E2E_OUT -and $publicUrl');
    expect(i).toBeGreaterThan(t.indexOf('if ($TestOnly) {'));
    expect(t.slice(i, i + 200)).toMatch(/\$remoteFinal -eq 'OK' -or \$remoteFinal -eq 'OK_VIA_PUBLIC_DNS'/);
    expect(t).toMatch(/TUNNEL_PRODUCT_E2E=/);
    expect(t).toMatch(/\$exitCode = 5/);
  });
});
