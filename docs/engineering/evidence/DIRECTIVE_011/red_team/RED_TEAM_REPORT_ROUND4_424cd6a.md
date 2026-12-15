# Red Team independente — Diretiva 011, rodada 4 (focada)

- **Commit revisado:** `424cd6a` ("fix(d011-red-team-r3): teto de notas da demo também na conversão; tom com base mínima; e-mails sósias"), sobre `ceeb1f2`
- **Checkout do auditor:** `/home/claude/redteam` (detached em 424cd6a)
- **Data:** 2026-12-15
- **Veredito consolidado da candidata D011:** **REPROVADO** — o teto de **notas** agora vale em todo caminho de escrita, sem corrida. Mas a conta demo pública ainda incha o banco por dois outros caminhos de escrita (R4-01, R4-02). Em **22 segundos** a demo levou o banco a **159 MB**, e as escritas de outros usuários ficaram **~55× mais lentas**. É o mesmo efeito do R3-01 (P2), mais rápido.

## 1. Ambiente

- Build `npx vite build` → OK.
- Backends próprios, todos com cópia do banco real (o original nunca foi alterado):
  - A: porta 3590, `/tmp/redteam4-a` — abuso
  - B: porta 3591, `/tmp/redteam4-b` — idempotência, cadastro, navegador
  - C: porta 3592, `/tmp/redteam4-c` — banco novo para E2E, rotas e security
- Os três foram encerrados ao final (só processos com `ONTABS_DB_PATH=/tmp/redteam4-*` no ambiente; os servidores de terceiros na 3201 não foram tocados).
- Scripts: `/home/claude/redteam_d011/scripts2/`:
  - `t14.mjs`: tetos de notas, paralelo, edição
  - `t14b.mjs`: campos que não são notas
  - `t15.mjs`: idempotência
  - `t13.mjs`: latência para outros usuários
  - `browser5.mjs`: F-08 no navegador

## 2. Comandos e resultados

| Comando | Resultado |
|---|---|
| `npx tsc -b` | exit 0 |
| `npx eslint src --quiet` | exit 0 |
| `npx vitest run` | exit 0 — **Test Files 71 passed, 2 skipped (73); Tests 673 passed, 14 skipped (687)** |
| `node scripts/e2e/d011ProductJourney.mjs --base http://127.0.0.1:3592 --out /tmp/redteam4-e2e` | **25/25 PASS** |
| `node scripts/e2e/d011RouteCoverage.mjs --base http://127.0.0.1:3592 --out /tmp/redteam4-e2e-routes` | **34/34 conformes** |
| `ONTABS_OPS_OUT=/tmp/redteam4-ops npx tsx scripts/ops/ontabs-ops.mts security` | **PASS — total 37, failed 0** |

## 3. R3-01 (teto de notas da demo) — status

**Teto de NOTAS: CORRIGIDO.**
- `/api/music/convert` com 5001 notas → **413 DEMO_LIMIT**.
- 10 conversões **em paralelo** de 5000 notas → **3×200 + 7×413**. O banco fica com 15 128 notas da demo, abaixo de 20 000: as verificações e as gravações são síncronas no mesmo handler, então não há corrida.
- Editar a tab de exemplo com 5000 notas quando o total já está alto → **413**.
- Fluxos de contas comuns não são afetados: conversão de 20 000 notas → 200 (18 963 notas mapeadas); tab de 8000 notas → 200.

**Crescimento do banco pela demo: NÃO CORRIGIDO** — os caminhos abaixo não passam pelo teto de notas.

| ID | Sev. | Título |
|---|---|---|
| R4-01 | **P2** | Campos de tab sem teto para a demo (`lyrics`, `chords`, `rhythm`, `measures` com até 1 MB cada; `sections` até 256 KB): 40 tabs + exemplos ≈ 160 MB em segundos |
| R4-02 | P3 (P2 com R4-01) | Registros de idempotência guardam a resposta inteira da conversão para sempre e não contam no teto: com "converter → apagar música" o banco cresce ~1 MB por ciclo, sem limite (~10 MB/h com o limite de 10 análises/h) |

### R4-01 — P2 — Banco inchado por campos que não são notas
- **Onde:** `src/server/requestGuards.ts:92-94` aceita `chords`, `lyrics`, `rhythm` e `measures` até 1 MB de JSON **cada** e `sections` até 256 KB, por tab. `POST /api/tabs` (`routes.ts`) só limita a demo por quantidade de tabs (40) e por notas. Sobrescrever tabs existentes, inclusive os exemplos, não conta no teto de tabs. Não há limite de taxa em `POST /api/tabs`.
- **Reprodução:** `DB=/tmp/redteam4-a/store.json B=http://127.0.0.1:3590 node /home/claude/redteam_d011/scripts2/t14b.mjs` (login público `demo@ontabs.local`/`1234`; cada tab leva ~0,99 MB em `lyrics`, `rhythm`, `measures` e ~0,9 MB em `chords`, com 1 nota).
- **Observado:**
  - 45 tentativas → **33×200 + 12×403** (teto de 40 tabs); a sonda + 2 exemplos sobrescritos → 200.
  - **Banco de 2,8 MB → 150,9 MB em 22 s, 159,4 MB no fim.**
  - Outro usuário (`t13.mjs`): cadastro **3481 ms** (backend limpo: 187 ms) e cada escrita de repertório **1163–1294 ms** (limpo: 21–27 ms), ≈ 55×. A gravação síncrona do JSON inteiro bloqueia o servidor para todos.
- **Por que P2:** é o mesmo problema do R3-01 (credencial pública degradando o produto para todos), agora em 22 s em vez de horas e sem depender do limite de 10 análises/h.
- **Correção sugerida:** teto de **bytes** por conta demo (ex.: tamanho serializado das tabs/músicas dela) ou limites pequenos para esses campos na demo; contar sobrescritas de exemplos.

### R4-02 — P3 — Idempotência sem limite
- **Onde:** `routes.ts` grava `responseData` (música + tab completas) em `idempotencyRecords` em toda conversão com `Idempotency-Key`. O registro não tem validade, não é apagado com a música e não conta em `countNotesByUser`.
- **Reprodução:** `DB=/tmp/redteam4-b/store.json B=http://127.0.0.1:3591 node /home/claude/redteam_d011/scripts2/t15.mjs`.
- **Observado:** 10 ciclos "converter 5000 notas com chave nova → apagar a música". As notas em tabs da demo ficam em 128, mas os registros de idempotência da demo vão a **10 (4,41 MB)** e o arquivo **de 3,8 para 13,3 MB**. Com o limite de 10 conversões/h isso é ~10 MB/h, sem teto (o `demo reset` limpa, mas é manual).
- Sozinho é P3 (lento e com limite de taxa). Deve ser corrigido junto com o R4-01 (validade/limpeza dos registros ou contagem no teto da demo).

### Outros caminhos verificados (limitados)
- Repertórios: 10 por conta; `items` com 20 000 itens → 400; nome > 300 caracteres → 400.
- Práticas: 500 registros pequenos.
- `audioChords` na conversão: até 500 por tab, nomes de até 12 caracteres.
- Áudio enviado (até 42 MB de corpo) vai para `uploads/`, não para o JSON; é apagado com a música; o teto de 20 músicas o limita a ~600 MB em disco (observação).
- Sessões e auditoria `DEMO_LOGIN` crescem por login (registros pequenos; login tem limite por IP).

## 4. F-08 e F-11 (rodada 4)

- **F-08: CORRIGIDO.** No navegador (`browser5.mjs`, usuário comum):
  - A3 repetido 4× → tom `""` e `keyEstimated: false`;
  - baixo E1 8× → tom `""`;
  - riff E2 E2 G2 A2 E2 E2 D3 C#3 → tom **Em**.
- **F-11: CORRIGIDO, sem falsos positivos.**
  - Recusados (409): `demօ@…` (armênio), `…‬`, `‪…`, `…%00`, `demo\u0000@…`, `demo⁦@…`, `ⅾemo@…`, `demo@0ntabs.local`.
  - Aceitos (201): `demo.user@gmail.com`, `ademo@ontabs.local`, `demo1@ontabs.local`, `demo@ontabs.com`, `joão.silva@exemplo.com.br`, `DEMO+news@ontabs.local`, `d.emo@ontabs.local`, `dem@ontabs.local`.

## 5. P3 herdados da rodada 3 — avaliação

| ID | Situação | Bloqueia? |
|---|---|---|
| N-05 corridas de 100 ms / legato parcial | mensagem honesta; 125 ms ok | Não — limite declarado |
| N-06 qualidade da cifra (Em→Bsus4 às vezes) | cifras marcadas como leitura do áudio, editáveis | Não |
| R3-02 notas sustentadas partidas por cliques/metrônomo | duplica notas com transientes externos | Não (dívida; o produto pede "um instrumento só") |
| R3-03 falso acorde em linha monofônica (~1/60 notas em material longo) | perde 1 nota e grava cifra errada | Não (baixa frequência) |
| R3-04 arpejos graves soando / C6 oitava abaixo | melhor que c466164 | Não — limite da análise de uma nota por vez |
| F-07 demo sobrescreve exemplos sem reposição | vandalismo visível aos próximos visitantes | Não sozinho; a correção do R4-01 deveria também repor ou proteger os exemplos |
| F-10 `demo reset` sem `--port` não vê servidor em porta ≠ 3001 | launcher usa 3001 | Não |

Nenhum P3 herdado bloqueia sozinho. O único bloqueio é o R4-01.

## 6. Veredito consolidado da candidata D011

**REPROVADO** (P0: 0; P1: 0; P2 aberto: **1 — R4-01**).

O que está aprovado ao longo das quatro rodadas:
- autenticação/CSRF/IDOR/escalonamento;
- gate de páginas;
- conta demo (restrições, conflito, provisionamento, e-mails sósias, `logout-all`);
- transcrição: baixo, notas repetidas, harmônicos, acordes como cifras, 422 honesto, tom/BPM não identificados;
- E2E 25/25, rotas 34/34, security 37/37, vitest 673 passed.

Para aprovar:
1. Limitar o tamanho total armazenável pela conta demo, incluindo `chords`/`lyrics`/`rhythm`/`measures`/`sections` e sobrescritas dos exemplos.
2. Dar validade (ou limpar com a música e contar no teto) aos registros de idempotência.
3. Teste que comprove o banco limitado (ex.: < ~10 MB atribuíveis à demo) depois de abuso por todos os caminhos de escrita.
