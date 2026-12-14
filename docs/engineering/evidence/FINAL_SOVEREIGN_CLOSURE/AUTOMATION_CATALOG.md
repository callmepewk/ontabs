# Catálogo de automação

**Entrada única:** `npx tsx scripts/ops/ontabs-ops.mts <workflow>` (lista: `... list`).

**Códigos de saída:** 0 aprovado · 1 reprovado · 2 erro/pré-condição · 3 tempo esgotado.

**Evidência:** `artifacts/ops/<data>_<workflow>/result.json` (fora do Git). `--dry-run` onde há escrita.

| ID | Workflow | Objetivo | Escreve | Timeout | Última execução (nuvem) |
|---|---|---|---|---|---|
| WF-01 | doctor | Node, dependências, build, porta 3001, Git, cadastro, manifesto | nada | 30 s | FAIL na nuvem: cópia parcial (39 arquivos só existem no PC), esperado |
| WF-02 | test-affected | testes ligados aos arquivos alterados; configuração ⇒ suíte completa | fixtures | 900 s | PASS: 124 testes em 9,4 s (contra 585 em ~110 s) |
| WF-03 | claims | lista de promessas proibidas + código morto | nada | 120 s | PASS |
| WF-04 | a11y | 10 telas × 3 larguras, axe WCAG 2.1 A/AA | evidências; banco temporário | 900 s | PASS: 0/0/0 |
| WF-05 | security | 33 verificações; `--url` para o túnel | banco temporário (ou a instância alvo) | 600 s | PASS 33/33 |
| WF-06 | backup | `data/` + `uploads/` com SHA-256 | destino do backup | 600 s | PASS (19 arquivos) |
| WF-07 | restore-verify | restauração isolada + hashes + banco aberto | pasta temporária | 600 s | PASS |
| WF-08 | build | tipos + build de produção | `dist/` | 600 s | PASS |
| WF-09 | report | consolida o último resultado de cada workflow | `artifacts/ops/latest_report.json` | 30 s | — |

**Windows** (PowerShell, por duplo clique; não duplicam os workflows acima):

| Arquivo | Função |
|---|---|
| `INICIAR_ONTABS.bat` → `scripts/start_tunnel.ps1` | uso normal: app + Quick Tunnel |
| `VALIDAR_ONTABS_WINDOWS.bat` → `scripts/validate_native_windows.ps1` | homologação nativa, 15 etapas |
| `ENTREGAR_ONTABS_GIT.bat` → `scripts/deliver_git.ps1` | gate de entrega + commit/push (Human Gate) |

**Testes da própria automação:** `scripts/ops/__tests__/` (14 testes: contrato dos workflows, backup, corrupção, ausência de backup, doctor, skills).
