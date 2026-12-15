# Red Team independente — Diretiva 011, rodada 5 (consolidação final)

- **Commit revisado:** `53e2410` ("fix(d011-red-team-r4): teto de bytes da conta demo em todas as escritas; idempotência expira"), sobre `424cd6a`
- **Checkout do auditor:** `/home/claude/redteam` (detached em 53e2410)
- **Data:** 2026-12-15
- **Veredito final da candidata D011 em `53e2410`:** **APROVADO** — nenhum P0/P1 e nenhum P2 aberto. Restam apenas P3 (seção 5), nenhum bloqueante.

## 1. Ambiente

- Build `npx vite build` → OK.
- Backends próprios, todos com cópia do banco real (o original nunca foi alterado):
  - A: porta 3690, `/tmp/redteam5-a` — abuso por todas as rotas de escrita
  - B: porta 3691, `/tmp/redteam5-b` — paralelo e idempotência
  - C: porta 3692, `/tmp/redteam5-c` — banco novo para E2E, rotas e security
- Os três foram encerrados ao final (só processos com `ONTABS_DB_PATH=/tmp/redteam5-*`; os servidores de terceiros na 3201 não foram tocados).
- Scripts: `/home/claude/redteam_d011/scripts2/`:
  - novos: `t16.mjs` (todas as rotas de escrita da demo), `t17.mjs` (paralelo + idempotência)
  - reexecutado: `t13.mjs` (latência de outro usuário)

## 2. Comandos e resultados

| Comando | Resultado |
|---|---|
| `npx tsc -b` | exit 0 |
| `npx eslint src --quiet` | exit 0 |
| `npx vitest run` | exit 0 — **Test Files 71 passed, 2 skipped (73); Tests 675 passed, 14 skipped (689)** |
| `node scripts/e2e/d011ProductJourney.mjs --base http://127.0.0.1:3692 --out /tmp/redteam5-e2e` | **25/25 PASS** |
| `node scripts/e2e/d011RouteCoverage.mjs --base http://127.0.0.1:3692 --out /tmp/redteam5-e2e-routes` | **34/34 conformes** |
| `ONTABS_OPS_OUT=/tmp/redteam5-ops npx tsx scripts/ops/ontabs-ops.mts security` | **PASS — total 37, failed 0** |

## 3. R4-01 / R4-02 — status

### R4-01 (P2) — **CORRIGIDO**
Rotas de escrita inventariadas em `routes.ts`:
- **Guardam dados da conta demo:** `POST /api/tabs`, `POST /api/music/convert`, `POST /api/setlists`, `PUT /api/setlists/:id` e `POST /api/practice` — todas agora passam por `demoOverBudget` (6 MiB). `DELETE` só remove.
- **Bloqueadas para a demo:** plano, conta e verificação de e-mail (`DEMO_RESTRICTED`).
- **Não gravam conteúdo:** `connectors/resolve`, `media/validate` e `consume-free` (410).
- **Login:** cria sessão e um `DEMO_LOGIN` pequenos, com limite de 100 logins por conta a cada 15 min.

Abuso medido (`t16.mjs`, backend A, banco inicial 2,78 MB):

| Tentativa | Resultado | Banco | Bytes da demo |
|---|---|---|---|
| 45 tabs novas de ~4 MB | 1×200, 44×413 | 7,06 MB | 3,89 MB |
| sobrescrever exemplos com ~4 MB | 2×413 (+1×404, id inexistente no meu script) | 7,06 | 3,89 |
| 40 tabs de ~0,99 MB | 2×200, 38×413 | 9,04 | 5,88 |
| 12 repertórios | 9×201, 3×403 (teto 10) | 9,04 | 5,88 |
| `PUT` de repertório com descrição de 1 MB | 10×413 | 9,04 | 5,88 |
| 50 práticas com campo lixo de 200 KB | 50×201 (lixo descartado pela sanitização) | 9,06 | 5,89 |
| 10 conversões de 5000 notas com `Idempotency-Key` | 10×413 | 9,06 | 5,89 |

- **Máximo que a demo consegue causar:** +6,3 MB no arquivo (2,78 → 9,06 MB; o JSON é gravado indentado).
- **Outro usuário depois do abuso** (`t13.mjs`): cadastro 328 ms (backend limpo: 151 ms); escritas 47–67 ms (limpo: 20–31 ms), ~2,3×. Na rodada 4 eram 1,2–1,3 s (~55×).
- **Paralelo** (`t17.mjs`, backend B): 4 sessões da demo × 10 tabs de ~1,9 MB ao mesmo tempo → 3×200, 6×413, 31×503 (limite de envios grandes simultâneos). A demo ficou com **5,71 MB, abaixo do teto de 6,29 MB**: o teto não é ultrapassado. A verificação e a gravação são síncronas no mesmo handler.

### R4-02 (P3) — **CORRIGIDO**
- Usuário comum, 55 conversões com chaves distintas → 55×200, **50 registros guardados** (teto por conta).
- Replay da última com o mesmo corpo → 200 `Idempotent-Replayed: true`; mesma chave com corpo diferente → 409. A idempotência continua funcionando.
- Replay da 1.ª chave, despejada pelo teto → 200 sem replay (refaz a operação, comportamento documentado no código).
- Validade de 24 h: não esperei 24 h; está coberta pelo teste unitário novo e pelo filtro em `saveIdempotencyRecord`.
- Na demo, os registros também contam nos 6 MiB.

### Regressões
- Jornada da demo completa: E2E 25/25 em banco novo, incluindo conversões, edição, salvar, play, exportar e repertório.
- Contas comuns: sem teto de bytes (`demoOverBudget` só vale para `isDemoUser`). Conversão de 20 000 notas e tab de 8000 notas → 200 (verificado na rodada 4; o código desses caminhos não mudou para contas comuns). vitest 675 passed.

## 4. Status consolidado de todos os achados (rodadas 1–5)

| ID | Sev. original | Status em 53e2410 |
|---|---|---|
| F-01 baixo duplicado | P2 | Corrigido |
| F-02 acordes viram notas | P2 | Corrigido (r3; resíduos em N-06/R3-03) |
| F-03 teto da demo | P2 | Corrigido (r5: notas, tabs, repertórios, práticas e bytes) |
| F-04 gate de caminho | P3 | Corrigido |
| F-05 conta real tratada como demo | P3 | Corrigido |
| F-06 provisionamento/`demo check` | P3 | Corrigido |
| F-07 conta demo compartilhada | P3 | **Aberto (P3)** — `logout-all` bloqueado; exemplos ainda podem ser sobrescritos sem reposição automática, e um visitante pode esgotar a cota de 6 MiB/20 músicas/10 análises por hora, deixando a demo em 413/429 para os próximos até `demo reset` |
| F-08 silêncio/metadados | P3 | Corrigido (r4: tom só com ≥ 3 classes e ≥ 4 notas) |
| F-09 status anônimo | P3 | Corrigido |
| F-10 `demo reset` | P3 | **Aberto (P3)** — sem `--port`, servidor em porta ≠ 3001 não é detectado e regrava o arquivo (o launcher usa 3001) |
| F-11 e-mails sósias | P3 | Corrigido (r4, sem falsos positivos) |
| N-01 notas repetidas | P2 | Corrigido (175/192 vs 152/192 no c466164; 0 inventadas) |
| N-02 harmônicos | P2 | Corrigido |
| N-03 acordes harmônicos | P2 | Corrigido |
| N-04 tab vazia | P3 | Corrigido |
| N-05 corridas/legato | P3 | **Aberto (P3)** — 100 ms/nota ainda 0 notas a 44,1/48 kHz; mensagem honesta |
| N-06 qualidade da cifra | P3 | **Aberto (P3)** — Em/Ré/Fá às vezes como Bsus4/Asus4/F5 |
| R3-01 notas pela conversão | P2 | Corrigido |
| R3-02 transientes partem notas | P3 | **Aberto (P3)** — metrônomo/cliques duplicam nota sustentada |
| R3-03 falso acorde em linha monofônica | P3 | **Aberto (P3)** — ~1 cifra falsa a cada ~60–110 notas em material longo |
| R3-04 arpejos graves soando / C6 | P3 | **Aberto (P3)** — limite da análise de uma nota por vez |
| R4-01 bytes da demo | P2 | Corrigido |
| R4-02 idempotência | P3 | Corrigido |

Observações (sem severidade): o áudio enviado pela demo fica em `uploads/` (fora do JSON), até ~20 × 31 MB em disco, e é apagado com a música. O `start_tunnel.ps1` não confere sozinho que o banco é temporário antes da jornada pelo túnel (depende do validador).

## 5. Veredito final

**APROVADO** para a candidata D011 em `53e2410`.
- P0: 0. P1: 0. P2 abertos: 0.
- P3 abertos (dívida declarada, nenhum afeta segurança de conta ou integridade de dados; os de transcrição são limites de qualidade avisados na interface): F-07, F-10, N-05, N-06, R3-02, R3-03, R3-04.
- Recomendado para a próxima diretiva:
  - reposição ou proteção automática dos exemplos e da cota da demo (F-07);
  - `demo reset` detectar qualquer servidor usando o mesmo banco, por exemplo com um lock file (F-10);
  - ataque por agudos exigir também mudança de altura ou de envelope (R3-02).
