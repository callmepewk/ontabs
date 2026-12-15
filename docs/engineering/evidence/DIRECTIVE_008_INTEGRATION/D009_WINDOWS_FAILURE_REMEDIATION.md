# D009 — Correção das falhas da validação nativa do Windows (14/12/2026, 19:58)

- **Candidato validado:** `c31e5a7`.
- **Evidência de origem:** `docs/engineering/evidence/ONTABS_MASTER_EVOLUTIONARY_CLOSURE/windows_native_2026-12-14_195857/`.
- **Logs do launcher** (lidos somente leitura com permissão do CTO): `%LOCALAPPDATA%\Temp\ontabs-startup\20261214_200217\`.

## 1. restore-verify — bloqueador principal

**O que falhou.** A mensagem foi `Only URLs with a scheme in: file, data, and node are supported by the default ESM loader … Received protocol 'c:'`.

**Causa.** Para abrir o banco restaurado, o workflow `restore-verify` fazia `import(path.join(REPO, 'src', 'server', 'db.ts'))`. No Linux, um caminho absoluto (`/home/...`) é aceito pelo `import()`. No Windows, `C:\...` é lido como uma URL de protocolo `c:`. Por isso todos os testes e execuções na nuvem passavam: o defeito só aparece no Windows.

**Dois defeitos latentes do mesmo grupo, encontrados na investigação:**

- `REPO` e a detecção de "script principal" usavam `new URL(import.meta.url).pathname`. Esse valor deixa espaços e acentos codificados (`%20`). Rodado de uma pasta com espaço, o `ontabs-ops` **não executava nada e saía com código 0** (falso verde).
  - Reprodução com o código de `c31e5a7`: cópia em `/tmp/ontabs old #1 ç …/repo x`, comando `ontabs-ops claims` → saída vazia, `exit=0`.
- O `import()` de `db.ts` também cria a instância padrão do banco. Sem `ONTABS_DB_PATH`, ela abriria o `data/ontabs-store.json` **real** durante a verificação.

**Correção** (`scripts/ops/ontabs-ops.mts`):

- `moduleUrl()` usa `pathToFileURL` e gera `file:///C:/…`, com espaços, acentos, `#`, `%` e `&` codificados, e também funciona com caminhos UNC.
- `REPO` e `isMain` passam a vir de `fileURLToPath`.
- Antes do `import()`, `ONTABS_DB_PATH` aponta para a **cópia restaurada**, e o valor anterior é recolocado depois.

**Testes** (`scripts/ops/__tests__/ontabs-ops.test.ts`, 18/18):

| Exigência da D009 | Teste |
|---|---|
| Caminhos absolutos Windows, com espaços e caracteres especiais | `D009 · caminho absoluto do Windows vira URL file:// válida` (inclui UNC; nunca protocolo `c:`/`d:`; `REPO` sem `%xx`) |
| Backup íntegro, restauração isolada, banco aberto pelo código atual | `D009 · restore-verify íntegro…` (PASS, 0 divergências, banco restaurado aberto: usuários e músicas contados; origem intocada) |
| Backup com arquivo alterado | o mesmo teste em processo separado + `restore-verify reprova um backup corrompido` (FAIL, código 1, divergência apontada) |
| Pasta com espaços e caracteres especiais, processo separado | `D009 · de uma cópia do projeto em pasta com espaços…` (pasta `ontabs D009 ção #1 & 100% …/ontabs app`; íntegro = PASS/0, alterado = FAIL/1, hash do "banco real" da cópia igual antes e depois, nenhum arquivo criado ao lado dele) |

**Nova rodada em diretório temporário novo**, com uma cópia do banco da nuvem (57 usuários, 56 músicas, 87 tablaturas, 3 setlists) numa origem `origem real ç #…` e destino `destino novo #…`:

- backup PASS;
- restore-verify PASS, 0 divergências, banco aberto;
- 1 byte alterado → FAIL;
- hash da origem igual antes e depois.

Evidência em `raw_d009/ops/ops_backup.json`, `ops_restore.json` e `ops_restore_tampered.json`.

**Limite.** Não há Windows na nuvem. A prova no Windows é o passo 12 da próxima `VALIDAR_ONTABS_WINDOWS.bat`.

## 2. Vitest — falha intermitente (1ª rodada 603/604, 2ª 604/604)

**Teste exato:** `src/server/__tests__/bffDirective006.test.ts › Diretiva 006 — P0 residual e LGPD › O último owner nunca é removido (regra pura + bootstrap)`, na linha 233: `expected 200 to be 409`.

**Causa** (estado compartilhado entre rodadas, reproduzida de forma determinística):

- O teste criava um banco isolado num caminho **fixo dentro do projeto**, `data/test-bff-directive006-solo.json`, sem limpar antes.
- Se esse arquivo sobrou de uma rodada anterior interrompida, a nova rodada o carrega. Ela grava de novo o owner `usr_solo`, o que deixa **2 owners** no arquivo.
- Com 2 owners, o rebaixamento é permitido (200 em vez de 409). No fim, o `finally` apaga o arquivo, e a rodada seguinte passa.

**Reprodução na nuvem:**

- com o arquivo deixado por uma rodada anterior → `expected 200 to be 409`;
- rodando de novo em seguida → passa.

É exatamente o padrão do Windows. O momento exato em que o arquivo sobrou no PC não pode mais ser provado, porque a rodada 1 o apagou. A pasta `data/` do PC hoje não tem sobras.

**O mesmo risco existia em outros lugares:**

- 9 suítes usavam bancos em caminhos fixos sob `data/`, ao lado do banco real e dentro do OneDrive.
- As suítes de servidor gravavam áudio (e contavam arquivos) no `uploads/` **real**.

**Correção:**

- Todos os bancos de teste vão para `os.tmpdir()`, com nome único por processo e instante.
- Dentro do Vitest, `uploadsRootDir()` usa uma pasta temporária exclusiva de cada arquivo de teste, e os testes a consultam pela mesma função.
- Um `globalSetup` remove, ao fim, só o que aquela rodada criou.

**Regressão.** Foram 3 rodadas consecutivas da suíte completa, cada uma com 599 aprovados, 14 pulados e 0 falhas (`raw_d009/vitest_run1..3.txt`). Os pulados são HDemucs e as suítes que exigem a biblioteca local do CTO.

## 3. Quick Tunnel — 1º ciclo com saída 4 (ciclos 2 e 3 com saída 0)

**O que o log do cloudflared mostra no ciclo 1** (`20261214_200217\tunnel.log`):

- URL criada às 23:02:23Z;
- pré-checagens de DNS, UDP/QUIC, TCP e API todas PASS;
- `Registered tunnel connection … location=poa01` no mesmo segundo;
- nenhum erro.

Ou seja, **o túnel e a conexão com a Cloudflare estavam no ar.** O launcher, porém, recebeu "sem resposta HTTP" (status 0) em todas as tentativas por 45 s.

**Por que não dá para classificar a causa com a evidência existente:** o launcher antigo transformava qualquer falha em `0`, sem distinguir DNS, conexão, tempo esgotado ou TLS. A hipótese mais compatível é DNS:

- o launcher consultou o nome novo `*.trycloudflare.com` logo que a URL apareceu;
- o Windows guarda em cache a resposta "não existe";
- os ciclos seguintes, com nomes novos, funcionaram.

Mesmo assim, isso fica registrado como **hipótese não comprovada**, e o ciclo 1 continua contado como **falha**.

**Correção** (`scripts/start_tunnel.ps1`):

- **Espera do registro.** O acesso remoto só é testado depois de `Registered tunnel connection` aparecer no log (até 30 s).
- **Categorias de falha.** `Get-HttpProbe` devolve `HTTP_<código>`, `DNS`, `CONNECT`, `TIMEOUT`, `TLS` ou `OTHER_<status>`, com a mensagem.
- **Diagnóstico de DNS sem operação administrativa.** Se a falha for DNS, o launcher consulta o DNS público com `Resolve-DnsName … -Server 1.1.1.1 -DnsOnly`, sem cache. Depois testa o caminho real pela internet com `curl.exe --resolve` usando esse endereço. O resultado vira uma de quatro categorias:
  - `OK_VIA_PUBLIC_DNS`: a internet chega ao OnTabs, com `/api/health` = 200 de verdade; só o cache deste PC está atrasado. Há aviso, e funciona em outros aparelhos.
  - `FAILED_DNS_PUBLIC`: o nome não existe nem no DNS público.
  - `FAILED_DNS_LOCAL_AND_PATH`: o DNS público resolve, mas o caminho não responde 200.
  - `FAILED_DNS_LOCAL_UNVERIFIED`: não há `curl.exe` para testar.
- **Registro.** O resultado vai para `summary.json` (`TUNNEL_REMOTE_HEALTH` + `tunnelDiagnostics`) e para uma linha `REMOTE_HEALTH=…`, que o `VALIDAR` copia para a nota do passo 08 (`remoto=…`).
- **Nada é mascarado.** No `-TestOnly`, só `OK` e `OK_VIA_PUBLIC_DNS` (200 real) passam; qualquer outra categoria sai com 4.
- **Propriedade preservada.** O bloco do túnel não tem `exit`/`throw`, e o app local continua. O teste estático `launcherDirective009.test.ts` (6/6) verifica isso.

**Limite.** O comportamento real só se prova no Windows (passo 08). Não há PowerShell na nuvem, e baixá-lo foi bloqueado pela rede.

## 4. Regressão e integridade (nuvem, candidato corrigido)

| Verificação | Resultado | Evidência |
|---|---|---|
| `tsc -b` | 0 erros | — |
| ESLint | 0 erros (219 avisos já existentes) | — |
| Vitest completo × 3 consecutivas | 599/599 + 14 pulados, 3 vezes | `raw_d009/vitest_run1..3.txt` |
| Build | PASS | `raw_d009/ops/ops_build.json` |
| E2E de navegador (cookie de sessão, upload, tab, Play) | PASS, 0 CSP/console/HTTP | `raw_d009/e2e_closure.txt` |
| Backup + restore-verify + adulterado | PASS / PASS / FAIL esperado | `raw_d009/ops/` |
| Segurança | 37/37 | `raw_d009/ops/ops_security.json` |
| Acessibilidade | PASS | `raw_d009/ops/ops_a11y.json` |
| Dados reais do PC | `data/ontabs-store.json` = `ae9a1c4f…0569`, inalterado desde 12/12 02:20 UTC (a validação de 14/12 não o tocou); `uploads/` = 3 arquivos, impressão `285e05d3…efc4` | conferir de novo após a próxima validação |

## 5. Candidato

As correções alteram arquivos de `c31e5a7`, então há **novo candidato**: o SHA está em `FINAL_MERGE_EVIDENCE.md` e no relatório do Red Team.

**Atenção sobre o Red Team:** a auditoria independente de `c31e5a7` **não terminou**. O agente auditor foi interrompido por limite de uso antes de emitir veredito. Portanto **não existe aprovação de nenhum commit até aqui**. A auditoria será feita sobre o SHA exato do novo candidato.
