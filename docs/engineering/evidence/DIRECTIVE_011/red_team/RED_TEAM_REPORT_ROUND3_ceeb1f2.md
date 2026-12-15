# Red Team independente — Diretiva 011, rodada 3

- **Commit revisado:** `ceeb1f2` ("fix(d011-red-team-r2): notas repetidas, harmônicos e acordes 'harmônicos' na transcrição"), sobre `f400ea1`; comparações com `f400ea1` (rodada 2) e `c466164` (rodada 1)
- **Checkout do auditor:** `/home/claude/redteam` (detached em ceeb1f2; efeito colateral: `tsconfig.*.tsbuildinfo` reescritos pelo `tsc -b`)
- **Data:** 2026-12-15
- **Veredito:** **REPROVADO** — os achados de transcrição da rodada 2 estão resolvidos (N-01..N-04 corrigidos; N-05/N-06 parciais P3) e não há P0/P1, mas resta um **P2 de integridade/disponibilidade**: o teto de 5000 notas por tab da conta demo pública (F-03) não vale para `/api/music/convert`. Com 9 conversões o banco foi a 71 MB e toda escrita de qualquer usuário ficou ~35× mais lenta.

## 1. Ambiente

- Node v22, Chrome `/usr/bin/google-chrome` (headless/Playwright), `node_modules` = symlink para `/home/claude/local/ontabs/node_modules`.
- Build `npx vite build` → OK.
- Backends próprios, sempre com cópia do banco real (o original nunca foi alterado):
  - A: porta 3490, `/tmp/redteam3-a` — API, tetos, desempenho
  - B: porta 3491, `/tmp/redteam3-b` — E2E, cobertura de rotas, conversões no navegador
- Encerrados ao final (identificados por `ONTABS_DB_PATH=/tmp/redteam3-*` no ambiente do processo). Os servidores restantes na máquina (porta 3201, `/tmp/d011/rt`) não são meus e não foram tocados.
- Código de comparação: `/tmp/redteam2-old/src` (c466164) e `/tmp/redteam3-f400/src` (f400ea1), extraídos com `git archive`.
- Scripts: `/home/claude/redteam_d011/scripts2/`:
  - rodada 2, reexecutados: `engine4/5/6.mts`, `browser3.mjs` (adaptado para `browser4.mjs`), `t10.mjs`
  - novos: `engine7/7b/7c.mts` (melodias aleatórias), `engine8.mts` (arpejos soando), `engine9.mts`/`engine10.mts` (ataques falsos: cliques, tremolo, metrônomo), `engine11.mts` (taxas 16–96 kHz), `perf.mts` (5–10 min), `t11/t12/t13.mjs` (custo do 422, teto de notas na conversão, lentidão do banco)

## 2. Comandos e resultados

| Comando | Resultado |
|---|---|
| `npx tsc -b` | exit 0 |
| `npx eslint src --quiet` | exit 0 |
| `npx vitest run` | exit 0 — **Test Files 71 passed, 2 skipped (73); Tests 672 passed, 14 skipped (686)** |
| `node scripts/e2e/d011ProductJourney.mjs --base http://127.0.0.1:3491 --out /tmp/redteam3-e2e` | **25/25 PASS** (inclui CONV-05 linha de baixo com nota repetida e CONV-06 Ré aberto) |
| `node scripts/e2e/d011RouteCoverage.mjs --base http://127.0.0.1:3491 --out /tmp/redteam3-e2e-routes` | **34/34 conformes** |
| `ONTABS_OPS_OUT=/tmp/redteam3-ops npx tsx scripts/ops/ontabs-ops.mts security` | **PASS — total 37, failed 0** |

## 3. Status dos achados da rodada 2

| ID | Sev. r2 | Status | Evidência (ceeb1f2) |
|---|---|---|---|
| N-01 notas repetidas fundidas | P2 | **CORRIGIDO** (resíduo P3) | Matriz `engine6.mts` (192 casos de 8 notas repetidas): **ok 175 / inv 0** contra **c466164 ok 152 / inv 15** (f400ea1 tinha ok 14 / inv 128). C4 8× a 150 ms → 8; A3 em semínimas → 4 nas 3 taxas; KS E2 8×, A2 4× → corretos. Navegador: `repeated_A3_quarters.wav` → **4 notas** (corda 4 casa 7). Resíduo: E2 aditivo em colcheias com decaimento lento → 1 nota a 44,1/48 kHz (8 a 22,05). Em melodias aleatórias, ~75 % das notas perdidas são repetições (ver R3-02). |
| N-02 nota trocada por harmônico | P2 | **CORRIGIDO** | `engine5.mts`: E1 e A1 repetidos, linha E1 E1 G1 A1 B1 A1 G1 E1 e riff E2…C#3 → **nenhuma nota inventada** em 3 taxas × 2 seeds. Navegador: `ks_bass_E1_8ths.wav` → **8× corda 4 casa 0**, sem cifra inventada; `ks_gtr_riff.wav` → exato. Melodias aleatórias (`engine7.mts`, 45 casos, 392 notas): **0 notas inventadas** em todas as taxas (c466164: 11/2/1; f400ea1: 3/8/6). |
| N-03 acorde "harmônico" vira nota grave | P2 | **CORRIGIDO** | Ré aberto (aditivo e KS), tríades C/D, terças C4+E4, E3+G#3, D4+F#4 → **0 notas e cifra** (C, D, E…) em todas as taxas. Navegador: `open_D_strum.wav` → 0 notas, cifra **D**, aviso "1 trecho… viraram 1 cifra". Resíduo P3: o strum de Sol (seed 3) no navegador sai como 3 notas G2/B2/G2 (notas do acorde, não inventadas). |
| N-04 tab vazia "pronta" | P3 | **CORRIGIDO** | `t10.mjs`: só midi 38 em guitarra → **422**; só midi 90 em baixo → **422**; análises do usuário = 3 (só as conversões válidas). O 422 roda `optimizeFretSequence` antes da cota: 20 000 notas → 38 ms; 10 em paralelo → 212 ms (custo desprezível). |
| N-05 corridas/legato somem | P3 | **PARCIAL** | Semicolcheias de 125 ms → 8/8 (22,05 e 44,1 kHz), 7/8 (48 kHz); legato de 150 ms/nota → 6/8 (antes 0–1). Semicolcheias de 100 ms → 0 notas a 44,1/48 kHz (o trecho é lido como polifônico). A mensagem agora é honesta ("…notas rápidas/ligadas demais…"; confirmada no navegador com `fast_run_16ths.wav`). |
| N-06 qualidade da cifra | P3 | **PARCIAL** | A5 → **A5** (antes Asus2); E3+G#3 → **E** (antes Emaj7). Ainda: Em (KS) → "Bsus4" ou "E" em algumas seeds/taxas; Ré KS a 48 kHz → "Asus4"; Fá → "F5"; E5 → "E"/"Bsus4". |

### Achados da rodada 1 ainda abertos

| ID | Status r3 | Observação |
|---|---|---|
| F-03 | **PARCIAL → P2 residual (R3-01)** | Tetos de músicas/tabs/repertórios/práticas e 413 em `POST /api/tabs` funcionam (37×200 + 13×403 no teto de 40 tabs; 20k notas → 413). Mas a conversão não respeita as 5000 notas/tab — ver R3-01. |
| F-07 | PARCIAL (P3, sem mudança) | `logout-all` → 403; a demo ainda sobrescreve a tab de exemplo com 5000 notas lixo → 200, sem reposição automática. |
| F-08 | PARCIAL (P3, sem mudança) | Silêncio → 422 sem custo, BPM "não identificado"; o tom ainda é estimado com uma classe de altura só (A3 repetido → `keyEstimated: true`, tom A). |
| F-10 | PARCIAL (P3, sem mudança no código) | Sem `--port`, servidor em porta ≠ 3001 não é detectado e desfaz o reset (demonstrado na rodada 2). |
| F-11 | resíduo P3 (sem mudança) | Aceitos: `demօ@ontabs.local` (armênio), `demo@ontabs.local‬`, `‪demo@ontabs.local`, `demo@ontabs.local%00` → 201. `dem0@…` → 409. |

## 4. Achados novos (rodada 3)

| ID | Sev. | Título |
|---|---|---|
| R3-01 | **P2** | Conta demo pública contorna o teto de 5000 notas/tab via `/api/music/convert` (até 50 000 notas/conversão): o banco cresce dezenas de MB por hora e todas as escritas do servidor ficam ~35× mais lentas |
| R3-02 | P3 | Ataque por surto de agudos divide notas sustentadas em várias quando há cliques/ruídos transientes (metrônomo audível, palhetada raspando) |
| R3-03 | P3 | Falsos "acordes" em linhas de uma nota só (uma nota trocada por cifra), ~1 a cada 60 notas em material longo |
| R3-04 | P3 | Arpejos graves deixados soando ainda geram notas inexistentes (melhor que c466164, pior que f400ea1); notas agudas (C6) lidas uma oitava abaixo |

### R3-01 — P2 — Teto de notas da demo contornado pela conversão (degrada o servidor para todos)
- **Onde:** `src/server/routes.ts` — `DEMO_MAX_NOTES_PER_TAB` (5000) só é checado em `POST /api/tabs`. `POST /api/music/convert` aceita até `LIMITS.maxNotesPerTab` = 50 000 notas e grava a tab (`db.createSong` + `db.saveTab`). O banco é um JSON único regravado inteiro e de forma síncrona a cada escrita.
- **Reprodução:** `B=http://127.0.0.1:3490 node /home/claude/redteam_d011/scripts2/t12.mjs` (login público `demo@ontabs.local`/`1234`; 50 000 notas por conversão), depois `t13.mjs` nos backends A e B.
- **Observado:**
  - 9 conversões → 200, cada tab com **40 823 notas**; depois 429 (limite de 10/h).
  - `store.json` de A: **70,9 MB** (B, sem abuso: 2,8 MB).
  - O tempo de cada conversão cresce de 715 para 1947 ms.
  - Outro usuário em A: cadastro **1525 ms** e cada escrita de repertório **~490 ms**, contra 110 ms e ~14 ms em B (≈ 35×). A gravação síncrona bloqueia o event loop, então leituras concorrentes também esperam.
  - Com o teto de 20 músicas, a demo chega a ~150 MB em ~2 horas, e o efeito acumula a cada hora em que o limite reinicia.
- **Esperado:** o teto da demo valer também na conversão (como o próprio F-03 pretendia: "a credencial pública não pode virar depósito"). Idealmente, também um teto por conta para notas totais.
- **Por que P2:** é a mesma classe do F-03 da rodada 1 (P2): a credencial pública degrada o produto para todos os usuários.

### R3-02 — P3 — Notas sustentadas partidas por transientes
- `engine9.mts`/`engine10.mts`, A3 sustentado 3–4 s:
  - com cliques de ruído de 4 ms → 2–6 notas (amplitude 0,08) e **10 notas** (0,25); f400ea1 dá 1 e c466164 dá 1–2;
  - com metrônomo de 2 kHz (amp 0,08) → 3 notas (c466164: 1);
  - KS G3 com metrônomo → 2–5 notas (c466164: 1–4);
  - com "palhetada raspando" (varredura aguda) → 2–3 notas.
- Melodias com metrônomo seguem quase sempre corretas (8/8; um caso 10/8 a 22,05 kHz).
- Causa: `hfOnset` (envelope do sinal derivado, subida ≥ 2× em 2 passos) não exige mudança de altura nem subida do envelope total.
- Tremolo de 7 Hz → 21 notas, igual a c466164 (pré-existente).

### R3-03 — P3 — Falso acorde em linha monofônica
- Em `perf.mts` (linha KS aleatória com ruído de fundo 0,001): **7 cifras** em 5 min e **9** em 10 min, numa entrada sem nenhum acorde (notas 507/511 e 1002/1010).
- Em `engine7c.mts`: uma nota de baixo virou cifra "C#", e um F#2 isolado virou "F#5".
- Nas melodias aleatórias: falseChord 4/2/1 (22,05/44,1/48 kHz).
- A nota real some e uma cifra inexistente é gravada como `IDENTIFIED_FROM_AUDIO`.

### R3-04 — P3 — Arpejos graves soando; agudos
- `engine8.mts` (arpejos de 4 notas deixados soando, 12 tonalidades, aditivo + KS), notas inventadas por taxa 22,05 / 44,1 / 48 kHz:
  - ceeb1f2: **25 / 23 / 25**
  - f400ea1: 12 / 15 / 12
  - c466164: 33 / 95 / 109
- É uma limitação conhecida da estratégia de uma nota por vez; não é regressão frente à rodada 1.
- `engine11.mts`: C6 (84) lido como C5 (72) em todas as taxas.
- A 88,2/96 kHz caem notas pela redução dupla. **Não se aplica no produto**: o navegador decodifica para a taxa do AudioContext (44,1/48 kHz).

### Verificado sem problema
- **Desempenho** (passo de 40 ms + redução de taxa): 5 min a 44,1 kHz → **3,6 s** (f400ea1: 5,7 s); 10 min a 48 kHz → **8,2 s** (f400ea1: 13,0 s). Recall de 99 %.
- **Redução acima de 32 kHz:** 32/44,1/48 kHz dão os mesmos resultados que 22,05 kHz (melodia e baixo idênticos).
- **Melodias aleatórias** (`engine7b.mts`, tolerância de 150 ms): ceeb1f2 acerta 364/392 notas (44,1 kHz) e 366/392 (48 kHz), com 0 inventadas; c466164 acerta 379/381 com 2/1 inventadas. A pequena perda de recall é quase toda em notas repetidas do timbre aditivo (21 de 28 perdas).
- **Timbres de nota única:** sem falso polifônico (KS E1…E4, aditivo rico, fundamental fraca, inarmonicidade, vibrato, distorção `tanh`). Arpejo agudo C3-E3-G3-C4 → correto a 22,05 e 44,1 kHz (a 48 kHz, 5 notas com F#3 duplicado, ver R3-04).
- **API:** `analysis` não é forjável; `audioChords` com injeção é descartado; 200 000 cifras → 500; 422 sem custo (inclusive 12× seguidos pela demo); `/api/entitlement/status` anônimo → `LOGIN_REQUIRED`; ids reservados; `logout-all` da demo → 403.

## 5. Veredito

**REPROVADO.** A transcrição está muito melhor que nas duas rodadas anteriores:
- notas repetidas: 175/192 corretas, 0 com nota inventada;
- nenhuma nota inventada nas melodias e linhas de baixo testadas;
- acordes abertos viram cifras;
- 25/25 no E2E.

N-01..N-04 estão corrigidos e o que resta da transcrição é P3. O bloqueio é **R3-01 (P2)**: o teto de notas da conta demo pública não vale para `/api/music/convert`. Medi um banco de 71 MB após 9 conversões e escritas ~35× mais lentas para todos os usuários. É o mesmo tipo de problema do F-03 (P2) da rodada 1.

Correção mínima para aprovar:
1. Aplicar `DEMO_MAX_NOTES_PER_TAB` (e de preferência um teto total de notas por conta demo) também em `/api/music/convert`.
2. Teste cobrindo esse caminho.

Os P3 (R3-02..04, F-07, F-08 tom, F-10, F-11 resíduo, N-05, N-06) podem ficar como dívida declarada.
