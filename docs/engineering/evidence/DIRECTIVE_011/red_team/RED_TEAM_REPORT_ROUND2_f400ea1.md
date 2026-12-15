# Red Team independente — Diretiva 011, rodada 2

- **Commit revisado:** `f400ea1` (cand/d011, "fix(d011-red-team-r1): …"); comparação com o rodada 1 `c466164`
- **Checkout do auditor:** `/home/claude/redteam` (detached em f400ea1; efeito colateral: `tsconfig.*.tsbuildinfo` reescritos pelo `tsc -b`)
- **Data:** 2026-12-15
- **Veredito:** **REPROVADO** — os 11 achados da rodada 1 foram tratados (8 corrigidos, 3 parciais), mas a correção de F-01/F-02 introduziu **regressões P2 no motor de transcrição** (notas repetidas fundidas e notas trocadas por harmônicos), e a polifonia continua gerando notas inexistentes em vozes comuns de acorde.

## 1. Ambiente

- Node v22, Chrome `/usr/bin/google-chrome` (headless, Playwright de `node_modules`); `node_modules` = symlink para `/home/claude/local/ontabs/node_modules` (verificado).
- Build: `npx vite build` → OK (só o aviso de tamanho de chunk).
- Backends (todos com banco/uploads temporários; `/home/claude/local/ontabs/data/ontabs-store.json` só foi copiado):
  - A: porta 3390, `/tmp/redteam2-a` — sondagens de API/demo/tetos
  - B: porta 3391, `/tmp/redteam2-b` — E2E, cobertura de rotas, conversões no navegador
  - C: porta 3392, `/tmp/redteam2-c` — conta REAL com e-mail `demo@ontabs.local` (F-05)
  - D: porta 3393, `/tmp/redteam2-d` — exemplo da demo sem tab (F-06) e `demo reset` com servidor ligado (F-10)
- Cópia do código de `c466164` para comparação: `/tmp/redteam2-old/src` (via `git archive`).
- Scripts novos: `/home/claude/redteam_d011/scripts2/` (`synth.mts` sintetizador aditivo com inarmonicidade/vibrato + Karplus-Strong; `engine4.mts`, `engine5.mts`, `engine6.mts` e variantes `_old`; `browser2.mjs`, `browser3.mjs`, `browser_r1.mjs`, `anon.mjs`, `t10.mjs`, `mkwav.mts`, `engine3_r2.mts`). WAVs em `/tmp/redteam2-browser`.
- Todos os backends que iniciei estão encerrados (verificado com `ps`: nenhum `server.ts` restante).

## 2. Comandos e resultados (números exatos)

| Comando | Resultado |
|---|---|
| `npx tsc -b` | exit 0, 0 erros |
| `npx eslint src --quiet` | exit 0, 0 problemas |
| `npx vitest run` | exit 0 — **Test Files 71 passed, 2 skipped (73); Tests 661 passed, 14 skipped (675)** |
| `node scripts/e2e/d011ProductJourney.mjs --base http://127.0.0.1:3391 --out /tmp/redteam2-e2e` | **23/23 PASS** |
| `node scripts/e2e/d011RouteCoverage.mjs --base http://127.0.0.1:3391 --out /tmp/redteam2-e2e-routes` | **34/34 conformes** |
| `ONTABS_OPS_OUT=/tmp/redteam2-ops npx tsx scripts/ops/ontabs-ops.mts security` | **PASS — total 37, failed 0** |
| `ontabs-ops demo check --db /tmp/redteam2-d/store.broken.json` (tab de exemplo removida) | **FAIL** "exemplos sem tablatura: tab_demo_riff_pentatonica_em" (correto) |
| `ontabs-ops demo reset --yes --db /tmp/redteam2-d/store.json --port 3393` (servidor ligado) | ERROR "feche o OnTabs (porta 3393 respondendo)" (correto) |
| `ontabs-ops demo reset --yes --db /tmp/redteam2-d/store.json` (servidor ligado na 3393, sem `--port`) | **PASS** — grava; ver F-10 |

A suíte verde e o E2E 23/23 não cobrem notas repetidas, timbre realista (Karplus-Strong) nem acordes abertos — onde estão os achados novos.

## 3. Status dos achados da rodada 1

| ID | Sev. r1 | Status | Evidência |
|---|---|---|---|
| F-01 | P2 | **CORRIGIDO** (no caso reportado) | `engine2.mts`: E1/A1/D2/E2/A2/D3, puro e com harmônicos, a 22,05/44,1/48 kHz → **1 nota cada** (antes 15–26). Navegador (`browser_r1.mjs`): `bass_E1_A1.wav` → **2 notas** (corda 4 casa 0 e 5). Ainda: E1 com inarmonicidade alta (B=2e-3) → F1 (29) + duplicata a 44,1/48 kHz (P3 residual). Ver N-01/N-02 para regressões em baixo. |
| F-02 | P2 | **PARCIAL** | Repro original (`engine3_r2.mts`, strum C→Am): 0 notas, cifras `C@0.104`, `Am@2.101`, 2 trechos polifônicos. Aviso na interface existe (ConverterPage e TabViewer, "uma nota por vez… viraram N cifra(s)"). Mas vozes comuns ainda viram notas inventadas — ver N-03. |
| F-03 | P2 | **CORRIGIDO** | `t2.mjs`: 30 tabs com songId inexistente → **30×404**; tab de 20 000 notas → 404/413; setlists → 9×201 e depois 403 (teto 10); músicas → 17×200 + 8×403 (teto 20). `t10.mjs`: tabs em música própria → 20×200 + 30×403 (teto 40); 20k notas → 413 DEMO_LIMIT; `tab_demo_novo` por usuário comum → 403 RESERVED_ID. Práticas: teto 500 (40×201 no teste). Fluxos legítimos preservados: import sem songId → 200 com música criada; re-salvar tab existente → 200; banco real tem 0 tabs órfãs e 31 legadas sem songId (não afetadas). |
| F-04 | P3 | **CORRIGIDO** | `/Library`, `//library`, `/%6Cibrary`, `/library%20`, `/library.`, `/library%2e`, `/library%09`, `/LIBRARY`, `/Converter`, `/TAB/x`, `/Library/` → 302 login. Os que ainda dão 200 (`/%256Cibrary`, `/library%E2%80%8B`, `/library%00`, `/library;x`, fullwidth) caem em "Página não encontrada" no navegador. Sem falsos positivos: `/`, `/login`, `/register`, `/planos`, `/favicon.svg`, `/playground`, `/tabs`, `/apps` normais; nenhum estático de `dist/` começa com prefixo protegido. |
| F-05 | P3 | **CORRIGIDO** | Backend C: init → `CONFLICT_REAL_ACCOUNT`; senha `1234` → 401; dona real loga e **exclui a própria conta → 200** (antes 403). |
| F-06 | P3 | **CORRIGIDO** | Backend D (tab de exemplo removida): log `RECONCILED (+1 exemplos)`, `GET /api/songs/song_demo_riff_pentatonica_em` traz a tab; `demo check` agora FAIL nesse estado. |
| F-07 | P3 | **PARCIAL** | `logout-all` da demo → **403 DEMO_RESTRICTED**, sessão segue válida. Mas qualquer visitante ainda sobrescreve a tab de exemplo (`POST /api/tabs` id `tab_demo_riff_pentatonica_em` com 5000 notas lixo → 200) e o exemplo só volta com `demo reset` (o init não repõe exemplo existente e alterado). |
| F-08 | P3 | **PARCIAL** | Silêncio e corrida rápida sem notas → 422 `NO_NOTES_DETECTED`, mensagem clara, nenhuma música criada, **análise não descontada** (`analysesThisMonth` = 5 após 5 conversões válidas + 1×422; demo: 12×422 seguidos sem acionar o limite de 10/h). BPM com <6 ataques → "padrão — não identificado". Restam: (a) notas fora da extensão do instrumento passam do 422 e geram tab **vazia "pronta"** que consome análise (N-04); (b) tom estimado com 1 nota só (A3 sustentado → "Tom: A"). |
| F-09 | P3 | **CORRIGIDO** | `/api/entitlement/status` anônimo → `{"accessState":"LOGIN_REQUIRED","isAuthorized":false,...}`. |
| F-10 | P3 | **PARCIAL** | Reset auditado (`DEMO_RESET` no auditLog) e 3001 sempre checada; `--port` recusa. Sem `--port`, um servidor em outra porta não é detectado: reset em D gravou (PASS) e **um único login no servidor ligado regravou o arquivo** — tabs da demo voltaram de 3 para 20 e o registro `DEMO_RESET` sumiu da trilha. O launcher usa 3001, então risco prático baixo. |
| F-11 | P3 | **CORRIGIDO** (com resíduo) | `t3.mjs`: ponto final, zero-width, fullwidth, cirílico, `\n`, `\t`, maiúsculas → 409 EMAIL_RESERVED. Sem falsos positivos (`demo+x@`, `"demo"@`, `demo@xn--ontabs.local` aceitos — são outros endereços). Resíduo: letras de outros alfabetos fora da tabela (ex.: armênio `օ`) e marcas bidi U+202A–202E não são tratadas; `demo@ontabs.local%00` ainda é aceito (validação de formato fraca). |

## 4. Achados novos

| ID | Sev. | Título |
|---|---|---|
| N-01 | **P2** | Regressão: notas repetidas (mesma nota re-palhetada) são fundidas numa só |
| N-02 | **P2** | Regressão: a "correção pela fundamental nova" troca notas certas por harmônicos (3ª/5ª/6ª parcial) — inventa notas em linhas de baixo e riffs |
| N-03 | **P2** | Polifonia não detectada quando as notas do acorde cabem numa série harmônica (ré aberto, tríades fechadas, terças): gera nota grave inexistente |
| N-04 | P3 | Tab vazia "pronta" criada (e análise descontada) quando todas as notas estão fora da extensão do instrumento; o aviso diz "nenhum trecho com várias notas" |
| N-05 | P3 | Corridas rápidas e legato (hammer-on) somem por completo (0 notas → 422 "silêncio") |
| N-06 | P3 | Leitura de acorde do áudio erra a qualidade com frequência (power chord A5 → "Asus2"/"Esus4"; E5 → "Bsus4"; díade E3+G#3 → "Emaj7") |

### N-01 — P2 — Notas repetidas fundidas (regressão)
- **Onde:** `src/engine/noteSegmentation.ts` — `SAME_PITCH_REATTACK_RISE = 2.0` (re-ataque da mesma altura só conta com subida ≥ 6 dB), mais o envelope com janela de ≥ 2,2 períodos de `minFrequency` (31 ms na guitarra), que suaviza o vale entre palhetadas.
- **Reprodução:** `cd /home/claude/redteam && npx tsx /home/claude/redteam_d011/scripts2/engine4.mts` e `engine6.mts`; no navegador `node /home/claude/redteam_d011/scripts2/browser2.mjs` (`repeated_A3_quarters.wav`).
- **Observado (f400ea1 × c466164):** C4 8× a cada 150 ms → **1 nota** (antes 8); A3 4× em semínimas a 120 BPM (500 ms) → **1 nota** (antes 4), igual no navegador (tab salva com 1 nota de 3 s); E2 em colcheias soando → 1 (antes 3). Matriz `engine6.mts` (8 notas repetidas, 8 alturas E1…E4, 2 andamentos, 3 taxas, aditivo + Karplus-Strong): **corretos 14/192 em f400ea1 contra 152/192 em c466164**.
- **Impacto:** notas repetidas (colcheias no baixo, riffs de uma nota só, semínimas) são o padrão mais comum; a transcrição perde a maior parte delas. O teste "C4 repetido 4×" da rodada 1 só passa porque usa decaimento rápido.

### N-02 — P2 — Notas trocadas por harmônicos (regressão)
- **Onde:** `analysePolyphony` → `newFundamental` e a troca em `transcribe` (`segNotes[0] = { ...midi: nf }`): com a nota anterior ainda soando, o "pico novo mais grave" costuma ser uma parcial superior (a fundamental não sobe 1,6× sobre o vazamento da nota anterior). O filtro só exclui oitavas (`% 12 !== 0`), não a 3ª/5ª/6ª parcial (+19, +28, +31 semitons).
- **Reprodução:** `engine5.mts` (Karplus-Strong); navegador: `browser2.mjs`/`browser3.mjs` com `ks_bass_E1_8ths.wav`, Baixo, 44,1 kHz.
- **Observado:** baixo E1 em 8 colcheias → navegador salva **6 notas**: E1, **G#3** (corda 1 casa 13), E1, **D#4** (casa 19), E1, **F#3**, além do acorde inventado **"E7"** pelas notas. No motor: E1 repetido → `[28,47,56,28,47,28]`, `[28,59,28,62,28,47]`…; A1 → `[33,52,33,64,33]`; linha E1 E1 G1 A1 B1 A1 G1 E1 a 48 kHz → `[28,59,31,52,35,33,31,28]`; riff de guitarra E2 E2 G2 A2 E2 E2 D3 C#3 → `40,59…` / `…,71,…` / `…,78,…`. **c466164 acertava todos esses casos (8/8, todas as taxas).**
- **Impacto:** a tab mostra notas que não foram tocadas — exatamente o defeito que F-01/F-02 tinham de eliminar — e afeta o caso de uso declarado ("linhas de baixo, riffs").

### N-03 — P2 — Acordes "harmônicos" viram nota inexistente (F-02 incompleto)
- **Onde:** `analysePolyphony`: se o detector de uma voz devolve um subharmônico comum, todas as notas do acorde parecem harmônicos dele (`harmonics` ±1 semitom) → `foreign < 2` → trecho tratado como monofônico.
- **Reprodução:** `engine5.mts`; navegador `browser3.mjs` (`open_D_strum.wav`).
- **Observado (todas as taxas e seeds):** acorde de Ré aberto (D3 A3 D4 F#4, aditivo e Karplus-Strong) → nota **D2 (38)**; tríade D4 F#4 A4 → D2; terça C4+E4 → **E2 (40)**; tríade C4 E4 G4 → `[48,64,48]` a 44,1/48 kHz; Em/E5/F com algumas seeds → nota única E2/F2; strum de Sol (seed 3) no navegador → 2 notas (B2, G2), não cifra. Na guitarra o D2 cai fora da extensão → N-04.
- **Impacto:** acordes comuns continuam virando notas inventadas, sem aviso de polifonia ("Nenhum trecho com várias notas…" é exibido).

### N-04 — P3 — Tab vazia "pronta" quando as notas estão fora da extensão
- **Onde:** `routes.ts` (`/api/music/convert`): o 422 `NO_NOTES_DETECTED` é checado com as notas cruas; `optimizeFretSequence` descarta depois as notas fora do instrumento.
- **Reprodução:** `t10.mjs`: `notes:[{midi:38}]` em guitarra → **200, tab com 0 notas**, música criada; `midi:90` em baixo → 200, 0 notas. No navegador: `open_D_strum.wav` → tab vazia com BPM/tom e o aviso "Nenhum trecho com várias notas ao mesmo tempo foi encontrado". Consome análise e vaga de música.

### N-05 — P3 — Corridas rápidas e legato somem
- `engine4.mts`/`engine5.mts`: 8 semicolcheias de 125 ms → 0 notas (44,1/48 kHz; 22,05 kHz: 2); de 100 ms → 0; legato (hammer-on, 150 ms/nota) → 0–1 nota. No navegador, `fast_run_16ths.wav` → "Nenhuma nota foi detectada… (silêncio, ruído ou volume muito baixo)" — mensagem falsa. c466164 dava 4/8 (também ruim, mas não zero).

### N-06 — P3 — Qualidade de acorde lida do áudio
- Harmônicos entram nos pesos de classe (`weights[x.m % 12] += x.e` em todos os picos ≤ E5): power chord A2+E3 → "Asus2" (B da 3ª parcial de E3), A5 com Karplus-Strong → "Esus4", E5 → "E"/"Bsus4", E3+G#3 → "Emaj7", Cmaj7 para um C a 48 kHz. Tônica/qualidade erradas ficam gravadas como `IDENTIFIED_FROM_AUDIO`.

### Verificado sem problema (rodada 2)
- `analysis` não é forjável: `POST /api/tabs` nova com `analysis` forjado → não gravado; re-salvar tab convertida com `analysis` alterado → original preservado. (`polyphonicSegments`/`audioChords` vêm do cliente por desenho — análise local — e só afetam os próprios dados.)
- `audioChords`: nomes `<img…>`, `CCCC…`, `H`, `G\0`, objeto → descartados; timestamp negativo/duração 1e9 descartados; confiança presa em 0..1; 200 000 entradas → 500 gravadas; `polyphonicSegments:'1e9'` → limitado a 100000. Sem injeção.
- 422 não consome cota nem o limite por hora da demo; mídia inválida continua 400.
- Ids reservados: `tab_demo_*` só se aplicam à criação por não-demo; catálogo `tab_demo_canon_rock` continua 403 (dono "system"); setlists têm id gerado pelo servidor.
- IDOR/escalonamento da demo (t1): 403 em tabs/setlists alheios, admin, plano, exclusão e verificação de e-mail.
- Timbres de nota única: aditivo rico, fundamental fraca, inarmonicidade moderada (B=4e-4, 1e-3), vibrato 40–60 cents e Karplus-Strong E2…E4/E1/A1 → 1 nota correta nas 3 taxas, sem falso "polifônico". Arpejo deixado soando (C3 E3 G3 C4) → 4 notas corretas. Melodia KS de 6 notas → correta. Nota fraca (−20 dB) sobre nota forte soando → perdida (igual a c466164).
- Scripts Windows (revisão estática): BOM UTF-8 (`ef bb bf`) e CRLF em 100 % das linhas (483/483 e 220/220) preservados; nenhuma sintaxe só de PS7 (`??`, `?.`, ternário, `&&`/`||` de pipeline, `-Parallel`). `validate_native_windows.ps1` aponta `ONTABS_DB_PATH`/`ONTABS_UPLOADS_DIR` para `%TEMP%\ontabs-qa-<stamp>` antes das etapas 08–11 (herdadas pelo inicializador), checa a demo nesse banco (14) e só depois remove as variáveis; 12 (backup) só lê o banco real e restaura em destino temporário; 13 usa backend isolado. Em `start_tunnel.ps1` a jornada pelo túnel fica dentro de `if ($TestOnly)` e só roda com `ONTABS_QA_E2E_OUT` (definida pelo validador só nos ciclos 1–2, sem `-SkipTunnel`/`-SkipE2E`, e removida depois). Observação: o próprio `start_tunnel.ps1` não confere se o banco é temporário antes de rodar a jornada (que escreve na conta demo); depende do validador.

## 5. Veredito

**REPROVADO.** Não há P0/P1. Segurança, autenticação, tetos da demo (F-03), gate de páginas (F-04), conflito de conta (F-05) e status anônimo (F-09) estão corrigidos. Mas a nova transcrição troca um defeito por outros dois na funcionalidade central:
- **N-01:** notas repetidas fundidas (14/192 corretas contra 152/192 no commit anterior);
- **N-02:** notas certas trocadas por harmônicos em linhas de baixo e riffs, inclusive no navegador;
- **N-03:** acordes comuns ainda viram notas inexistentes, sem aviso.

Para aprovar:
1. Restringir o re-ataque de mesma altura (N-01) e a troca por `newFundamental` (N-02) — no mínimo não trocar por parcial harmônica da nota medida, nem quando a nota anterior tem a mesma altura.
2. Tratar subharmônico comum como sinal de polifonia (N-03).
3. Aplicar o 422 depois do mapeamento para o instrumento (N-04).
4. Incluir na jornada E2E e nos testes casos Karplus-Strong de notas repetidas, linha de baixo e acorde de Ré aberto.
