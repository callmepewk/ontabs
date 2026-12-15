# FINAL_MERGE_EVIDENCE — Diretiva 010

Estado em 2026-12-14, 22:50 (horário de Brasília): **BLOCKED_CREDENTIALS**. Nenhuma integração foi feita nem simulada.

## 1. Identidade do candidato (pré-merge)

| Verificação | Resultado |
|---|---|
| Commit candidato (clone na nuvem) | `git rev-parse HEAD` = `bf1036647a548994d78ce446c5900a0c4b1a796d`, no branch `recovery/core-remediation`; árvore limpa, exceto o relatório do Red Team da rodada 2 (fora do commit auditado, de propósito) e `*.tsbuildinfo` |
| Red Team | `RED_TEAM_APPROVED_FOR_MERGE` para **`bf1036647a548994d78ce446c5900a0c4b1a796d`**; relatório em `red_team_round2_bf10366/` |
| Validação Windows | `windows_native_2026-12-14_224044`: todas as etapas OK, de 01 a 13; launcher `remoto=OK`, `OK_VIA_PUBLIC_DNS` e `OK` (o 2º ciclo aceitou o critério P3 RT-06); 12b restore-verify OK; 13 segurança 37/37 |
| Impressão digital (manifesto) | O `summary.json` do Windows registra `manifestContentHash = 3650531B…CB6A2A`. Recalculei o mesmo algoritmo na nuvem, sobre os 492 arquivos do manifesto em `bf10366` (incluindo a ordenação do PowerShell, que ignora "-"): **idêntico** |
| Árvore inteira (722 arquivos de `bf10366`) × PC | 705 blobs idênticos (`git hash-object`). 15 diferem **só** por CRLF: o conteúdo é igual após normalizar as quebras de linha, e os arquivos não são modificados desde outubro (`docs/assurance/*`, `.github/CODEOWNERS`, 3 arquivos de `src/engine`). Os 2 restantes são `tsconfig.*.tsbuildinfo`, artefatos regravados pelo build da validação |
| Arquivos alterados depois do início da validação (01:40:44Z) | Só os artefatos de build `tsconfig.*.tsbuildinfo` e `vite.config.js` (este no `.gitignore`); nenhum arquivo do commit |
| `gitHead` no `summary.json` | `1350deb` — o repositório Git do PC não recebeu commits (eles foram feitos no clone da nuvem); o conteúdo validado é o do manifesto acima |
| Dados reais do PC | `data/ontabs-store.json` = `ae9a1c4f…`, inalterado desde 12/12 |

## 2. Estado remoto

- `git fetch origin`: `refs/heads/main` = `1948239b47be819504fe183caad13a8d3392ef13`, sem trabalho novo.
- `git merge-base --is-ancestor 1948239 bf10366` = verdadeiro. A integração é um **avanço rápido**: a `main` passa a ser exatamente o SHA auditado e validado, sem commit de merge e sem perder nada da `main`.

## 3. Bloqueio

- `git push --dry-run` na nuvem retornou **HTTP 403**: o proxy Git desta sessão não tem credencial para `callmepewk/ontabs`.
- `add_repo` (acesso de escrita) retornou: *"link your GitHub account to let Claude access repositories"*.

Nada foi enviado.

## 4. Caminho preparado (sem simular nada)

No PC estão:

- `INTEGRAR_NA_MAIN.bat` + `scripts\integrar_main_d010.ps1`;
- `artifacts\claude_transfer\ontabs_bf10366.bundle` (SHA-256 `EE098636…2D33A3`; contém só os 3 commits `c31e5a7`, `64c8424` e `bf10366` sobre `1350deb`, que o PC já tem).

O script usa as credenciais Git do próprio PC e:

1. confere o hash do pacote;
2. importa o candidato e exige o SHA `bf10366`;
3. faz `git fetch origin`;
4. só prossegue se a `main` remota for ancestral do candidato;
5. faz o push sem `--force` do branch e da `main`;
6. confere no GitHub (`ls-remote`) que `main = bf10366`;
7. grava `artifacts\claude_transfer\merge_receipt_d010.json`.

O script não faz checkout nem reset, e não toca no diretório de trabalho, em `data\` nem em `uploads\`. O fluxo foi testado na nuvem contra um "origin" simulado com `main = 1948239`: avanço rápido até `bf10366`, confirmado pelo `ls-remote`.

Higiene: um `git fetch` meu, feito pela ponte, havia deixado `.git/objects/maintenance.lock`. Movi o arquivo para `.git/stale-maintenance-lock-from-claude`, sem apagar nada.

## 5. Pós-merge

Ainda não executado: depende do push. Depois dele, os passos são:

1. confirmar `main = bf10366` no GitHub;
2. clonar a `main` limpa;
3. rodar `npm ci`, `tsc`, lint, build, Vitest completo, E2E, segurança e backup/restore;
4. registrar o resultado aqui.
