# RED TEAM — Rodada 2 (reteste dirigido) — SHA `bf1036647a548994d78ce446c5900a0c4b1a796d`

## 1. Identidade, escopo e ambiente
- **Auditor:** subagente Claude independente (general-purpose), em contexto separado do executor. Os casos são meus: os da rodada 1 e as variantes novas, em `/home/claude/redteam_out_r2/harness/`.
- **Escopo:** reteste dirigido de RT-01..RT-05, RT-07, RT-08 e RT-10, procurando variantes que contornem as correções. Também um smoke das áreas que passaram na rodada 1 e uma rodada da suíte do desenvolvedor. Não é uma nova auditoria ampla.
- **Alegações do executor:** `docs/engineering/evidence/DIRECTIVE_008_INTEGRATION/RED_TEAM_ROUND1_REMEDIATION.md`, tratadas como alegações a refutar.
- **Commit auditado:** `bf10366`, filho de `64c8424`.
  - HEAD no início: `raw/00_head_start.txt`.
  - HEAD no fim e `git status --porcelain` vazio: `raw/99_git_end.txt`.
- **Ambiente:** cópia `git archive` em `/home/claude/redteam_out_r2/work`, com o build feito ali (`raw/01_build.txt`). Os bancos e uploads foram sempre temporários. Não há Windows: o RT-04 foi verificado por simulação com `path.win32` e por raciocínio estático.
- **Diff de código:** `raw/diff_server.txt` e `git diff 64c8424 bf10366 -- scripts/ops/ontabs-ops.mts scripts/start_tunnel.ps1`.
  - `routes.ts`: estáticos, convite, adoção do conteúdo de visitante, bootstrap.
  - `db.ts`: `reassignVisitorContent`.
  - `ontabs-ops.mts`.
  - `vitestGlobalSetup.ts`.
  - Uma mensagem no `start_tunnel.ps1`.
  - Testes.

## 2. Situação dos achados
| ID | Sev. (R1) | Situação R2 | Evidência e casos |
|---|---|---|---|
| RT-01 | P1 | **FIXED_VERIFIED** | Caso original Q03: a conta Free continua com 1 música depois de 3 logins com bibliotecas de visitante (`raw/b_quota_session_time.txt`, `raw/B_quota_session_time.json`). Variantes em `raw/B2_rt01_variants.json`, todas mantidas: ver abaixo. |
| RT-02 | P2 | **FIXED_VERIFIED** | Caso original V02: depois de 10 erros vem 429, e o código **certo** também recebe **429**; a conta não é criada (`raw/C_tunnel.json`). Variantes: ver abaixo. |
| RT-03 | P2 | **FIXED_VERIFIED** para corrupção real; sobra o NEW P3 RT-03b | `raw/D2_backup/results.txt`. Ver abaixo. |
| RT-04 | P2 (suspeito) | **FIXED_VERIFIED** (simulação + estático; não testado em Windows real) | `raw/F2_rt04.txt`, `raw/F2_rt04.json`. Ver abaixo. |
| RT-05 | P3 | **FIXED_VERIFIED** | Pasta alheia criada durante a rodada e pasta pré-existente tocada: as duas sobreviveram. Nenhuma sobra nova no `/tmp`. Sentinelas OK (`raw/14_summary.txt`). |
| RT-07 | P3 | **FIXED_VERIFIED** | `../x`, `data/../../x`, absoluto, `C:\x`, `data/./x` e `a//b` → FAIL, sem nada gravado fora (`raw/D2_backup/results.txt`). |
| RT-08 | P3 | **FIXED_VERIFIED** | Com o manifesto de 2999 presente, o backup roda (PASS). A pasta futura é ignorada pela retenção. |
| RT-10 | P3 | **FIXED_VERIFIED** | Bootstrap com segredo de 3 caracteres → 503 (`raw/C_tunnel.json` X08). |
| RT-06 | P3 | NOT_FIXED (só a mensagem mudou) | `OK_VIA_PUBLIC_DNS` continua aceito no `-TestOnly` e no gate. A mensagem ficou honesta. Não bloqueia. |
| RT-09, RT-11, RT-12, RT-13 | P3 | NOT_FIXED (fora do diff) | O comportamento é o mesmo da R1 (`raw/e_integrity.txt` G02; `raw/a_session_authz.txt` C15; `raw/c2_origin_host.txt`). Não bloqueiam. |
| RT-02b | — | **NEW P3** (documentado pelo executor) | Ver abaixo. |
| RT-03b | — | **NEW P3** | Ver abaixo. |

**RT-01 — variantes (todas mantidas).**
- Login em sequência com 3 bibliotecas de visitante, numa conta já no limite: nada é movido.
- Laço adotar/apagar: para em 5 (cota mensal Free). Cada adoção é cobrada, e depois a conversão normal recebe 403.
- 10 logins **concorrentes** com 10 bibliotecas de visitante: a conta fica com 1 música e 1 análise.
- Virada de mês: o contador antigo é ignorado e a adoção é cobrada no mês atual. No mesmo mês, com a cota esgotada, nada é movido.
- Trial com 60/60 análises: nada é movido. Trial com folga: a música é movida e cobrada.
- Cadastro: a música é movida e cobrada.
- O excedente fica com o visitante; nada é apagado.

**RT-02 — variantes.**
- Rotação de `X-Forwarded-For` vindo de par não confiável: não zera o balde (X07).
- Entradas à esquerda no XFF: ignoradas (X01).
- Ataque distribuído (11 IPs × 10 tentativas): o teto global para em 100 erros avaliados por hora (`raw/C3_rt02_global.json`).

**RT-03 — o que mudou.**
- Agora dão FAIL: arquivo vazio, 4 KB de NUL, JSON truncado, JSON com BOM, `[]` e `users` como objeto.
- Íntegro continua PASS, e adulterado continua FAIL.
- Store de 40 MB (120 mil usuários): PASS em 1 s.
- O resto está no RT-03b.

**RT-04 — o que foi testado.**
- Cada variante foi testada no servidor real (Linux) e na mesma lógica do filtro, copiada literalmente de `routes.ts@bf10366`, simulada com `path.win32`:
  - `.map.`, `.map..`, `::$DATA`, `:$DATA`, `%20`, `.%20`, `/`, `%5C` (no meio e no fim);
  - maiúsculas/minúsculas, 8.3 `INDEX-~1.MAP` e `ASSETS~1`;
  - `%00`, `%2e`, `.ma%70`, `assets./`.
- Todas dão 404, ou nunca chegam à leitura de arquivo, porque qualquer caractere fora de `[A-Za-z0-9._-/]` ou segmento terminado em `.`/espaço impede a leitura.
- As únicas leituras que sobram são de `…js.map_` e `…js.mapx`. Esses arquivos não existem e o Windows não os resolve para `.map`: não há casamento aproximado de nomes, e um nome 8.3 exige `~`, que é bloqueado. No Linux caem no SPA.
- Nenhum arquivo de `dist/` (fora os `.map`) tem caractere fora do conjunto seguro, então não há regressão de assets.

**RT-02b — trava global do convite.** Qualquer pessoa que alcance o túnel pode, com 100 códigos errados vindos de 10 ou mais IPs, fechar o cadastro por convite para todos durante 1 hora, e repetir isso indefinidamente. Um convidado legítimo com o código **certo** recebe 429 (`raw/C3_rt02_global.json` R02-G2). Quem já tem conta não é afetado. O efeito colateral está documentado no RED_TEAM_ROUND1_REMEDIATION.md, e o coordenador o aceita se documentado.

**RT-03b — validação rasa do store no `restore-verify`.** Um store que é JSON válido mas tem a forma errada ainda dá PASS. Exemplos: elementos `null`, número ou string em `users`/`songs`; ou ausência de `visitorUsage` e `tablatures`. Com esse store, toda rota da API, inclusive `/api/health`, responde 500 (`raw/D3_operability.json`). **Não bloqueia**, porque:
- os modos reais de corrupção em disco (truncamento, NUL, vazio, BOM) são rejeitados;
- o app sempre grava todas as coleções, então essa forma só surge por edição manual ou bug.

Recomendação: validar o schema completo, ou subir o servidor contra a cópia e chamar `/api/health`.

## 3. Regressões (smoke do que passou na rodada 1)
- **Sessão/CSRF, autenticação, isolamento, IDOR/escalada, estáticos, upload, segredos e exclusão de conta:** 65/65 casos da R1 mantidos (`raw/a_session_authz.txt`).
- **Quotas, expiração/renovação, legado e concorrência:** 13/13 mantidos (`raw/b_quota_session_time.txt`).
- **Túnel:** convite forçado e fechado sem código, XFF/XFP: N01–N06, V01, X01–X03 e X05–X07 mantidos (`raw/c_tunnel.txt`).
  - O X04 aparece como FAIL só por limitação do harness: o `fetch` do Node não permite trocar o `Host`.
  - O teste equivalente com `http` cru passou (`raw/c2_origin_host.txt`: mesmo host 201, outro subdomínio 403).
- **Integridade:** G01, H03 e H04 mantidos (`raw/e_integrity.txt`).
- **Dados reais:** sentinelas `data/ontabs-store.json` e `uploads/` intactas depois da suíte completa e do ops. Nenhum arquivo da árvore modificado (`raw/14_summary.txt`, `raw/D2_backup/results.txt`).
- **Suíte do desenvolvedor** (apenas sinal, uma rodada): **616 aprovados, 14 pulados, exit 0** (`raw/14_vitest_run.txt`).

## 4. Validade das conclusões da rodada 1 para o escopo não tocado
O diff de `bf10366` contra `64c8424` toca só:
- `routes.ts`: filtro de estáticos, bloco do convite, adoção do visitante, mínimo do bootstrap;
- `db.ts`: `reassignVisitorContent`;
- `ontabs-ops.mts`: `listBackups` e `restore-verify`;
- `vitestGlobalSetup.ts`;
- uma mensagem no `start_tunnel.ps1`;
- testes e documentos.

Os pontos não tocados continuam valendo para `bf10366`, e a reexecução dos harnesses confirmou o comportamento dinâmico:
- sessão (`sessionCookies.ts`, `auth.ts`) e CSRF/Origin no dispatcher;
- autorização das rotas;
- validação de mídia;
- persistência atômica;
- `deliver_git.ps1`, `validate_native_windows.ps1` e `manifest_hash.ps1`;
- textos de UI.

Ficam abertos, todos P3, sem bloquear: RT-06, RT-09, RT-11, RT-12, RT-13, RT-02b e RT-03b.

## 5. Veredito
Pelos mesmos critérios da rodada 1, não sobra nada que bloqueie:
- nenhum P0/P1 aberto;
- nenhum P2 que comprometa requisito obrigatório;
- nenhuma promessa comercial materialmente falsa;
- nenhuma perda de dados demonstrada.

Os P1 e P2 da rodada 1 (RT-01, RT-02, RT-03 e o RT-04 suspeito) foram verificados como corrigidos pelos meus casos e variantes. O que resta é P3. Ressalva: o RT-04 foi provado por simulação e estática; a prova num Windows real continua recomendada no passo de validação nativa.

VERDICT: RED_TEAM_APPROVED_FOR_MERGE

## 6. Declaração de não modificação
Não alterei nada em `/home/claude/redteam`, `/home/claude/cand` ou `/home/claude/local/ontabs`. Não fiz commit nem push. Não usei ferramentas de dispositivo, remotas ou de navegador. Não abri dados reais.
- Todos os processos que iniciei foram encerrados (nenhum `server.ts` ou `vitest` ficou rodando).
- Removi do `/tmp` os diretórios temporários que criei.

Saída final:
```
HEAD:
bf1036647a548994d78ce446c5900a0c4b1a796d
status --porcelain:
(end)
```
