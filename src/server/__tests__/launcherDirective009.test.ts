// Diretiva 009 — contrato do acesso remoto no launcher (verificação estática; o comportamento real é provado
// na validação nativa do Windows, passo 08). Não há PowerShell no ambiente de nuvem.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const raw = fs.readFileSync(path.resolve(process.cwd(), 'scripts', 'start_tunnel.ps1'));
const ps = raw.toString('utf8');
const tunnelBlock = ps.slice(ps.indexOf('5/5 Quick Tunnel (aponta'), ps.indexOf('ONTABS PRONTO'));

describe('Diretiva 009 — launcher: falha externa diagnosticada, nunca mascarada', () => {
  it('PS 5.1: UTF-8 com BOM e CRLF', () => {
    expect([...raw.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(ps.includes('\r\n')).toBe(true);
    expect(/[^\r]\n/.test(ps)).toBe(false);
  });

  it('só testa o acesso remoto depois de a Cloudflare registrar a conexão do túnel', () => {
    expect(tunnelBlock).toMatch(/Registered tunnel connection/);
    expect(tunnelBlock.indexOf('Registered tunnel connection')).toBeLessThan(tunnelBlock.indexOf('Get-HttpProbe "$publicUrl/api/health"'));
  });

  it('classifica a falha (DNS, conexão, tempo esgotado, TLS, HTTP) em vez de "0"', () => {
    for (const s of ["'NameResolutionFailure'", "$cat = 'DNS'", "$cat = 'CONNECT'", "$cat = 'TIMEOUT'", "$cat = 'TLS'", 'Category = "HTTP_$code"']) expect(ps).toContain(s);
    expect(tunnelBlock).toContain("'FAILED_' + $probe.Category");
    expect(tunnelBlock).toContain('REMOTE_HEALTH=$remoteStatus');
  });

  it('distingue cache de DNS local de falha real, sem operação administrativa', () => {
    expect(tunnelBlock).toContain('Resolve-DnsName -Name $hostName -Server 1.1.1.1 -DnsOnly');
    expect(tunnelBlock).toContain('--resolve "$($hostName):443:$publicIp"');
    for (const s of ['FAILED_DNS_PUBLIC', 'FAILED_DNS_LOCAL_AND_PATH', 'FAILED_DNS_LOCAL_UNVERIFIED', 'OK_VIA_PUBLIC_DNS']) expect(tunnelBlock).toContain(s);
    expect(ps).not.toMatch(/flushdns|Clear-DnsClientCache|RunAs|-Verb\s+RunAs/i);
  });

  it('no teste (-TestOnly), só OK ou OK_VIA_PUBLIC_DNS (200 real pela internet) passam; o resto sai com 4', () => {
    const test = ps.slice(ps.indexOf('if ($TestOnly) {'));
    expect(test).toContain("$remoteFinal -ne 'OK' -and $remoteFinal -ne 'OK_VIA_PUBLIC_DNS'");
    expect(test).toContain('$exitCode = 4');
    expect(tunnelBlock).toContain("if ($viaPublic -eq '200')");
  });

  it('falha do túnel não derruba o app local (nenhum exit/throw no bloco do túnel)', () => {
    expect(tunnelBlock).not.toMatch(/\bexit\b|\bthrow\b/);
    expect(tunnelBlock).toContain('O OnTabs segue funcionando nesta máquina');
  });
});
