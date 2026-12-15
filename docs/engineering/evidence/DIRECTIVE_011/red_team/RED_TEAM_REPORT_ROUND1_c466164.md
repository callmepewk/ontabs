# Red Team independente — Diretiva 011 ("Product Reality, Functional Recovery")

- **Commit revisado:** `c466164` (cand/d011) — base aprovada anterior: `bf10366`
- **Checkout do auditor:** `/home/claude/redteam` (detached em c466164; único efeito colateral: `tsconfig.*.tsbuildinfo` reescritos pelo `tsc -b`)
- **Data:** 2026-12-15
- **Veredito:** **REPROVADO** — 3 achados P2 que afetam funcionalidade central (conversão) e integridade de dados/controle de abuso da conta demo pública. Nenhum P0/P1 encontrado.

## 1. Ambiente

- Node v22.23.5, Chrome `/usr/bin/google-chrome` (headless, via Playwright de `node_modules`), `node_modules` = symlink para `/home/claude/local/ontabs/node_modules`.
- Build: `npx vite build` → OK (só o aviso de tamanho de chunk).
- Backends próprios (sempre com banco/uploads temporários; a cópia real em `/home/claude/local/ontabs/data/ontabs-store.json` foi só copiada, nunca alterada):
  - A: porta 3290, `/tmp/redteam-a` (cópia dos dados reais) — sondagens de API/demo/caps
  - B: porta 3291, `/tmp/redteam-b` (cópia dos dados reais) — E2E e conversões no navegador
  - C: porta 3292, `/tmp/redteam-c` (dados reais + conta REAL com e-mail `demo@ontabs.local`) — cenário de conflito
  - D: porta 3293, `/tmp/redteam-d` (com `ONTABS_ADMIN_SECRET`) — escalonamento via bootstrap; provisionamento parcial
- Scripts de ataque usados: `/home/claude/redteam_d011/scripts/` (`t1..t9.mjs`, `browser.mjs`, `engine*.mts`, `lib.mjs`).
- Todos os servidores iniciados por mim foram encerrados ao final.

## 2. Comandos executados e resultados (números exatos)

| Comando | Resultado |
|---|---|
| `npx tsc -b` | exit 0, 0 erros |
| `npx eslint src --quiet` | exit 0, 0 problemas |
| `npx vitest run` | exit 0 — **Test Files 70 passed, 2 skipped (72); Tests 643 passed, 14 skipped (657)** |
| `node scripts/e2e/d011ProductJourney.mjs --base http://127.0.0.1:3291 --out /tmp/redteam-e2e` | **17/17 PASS** |
| `node scripts/e2e/d011RouteCoverage.mjs --base http://127.0.0.1:3291 --out /tmp/redteam-e2e-routes` | **34/34 conformes** |
| `ONTABS_OPS_OUT=/tmp/redteam-ops npx tsx scripts/ops/ontabs-ops.mts security` | **PASS — total 37, failed 0** |
| `... ontabs-ops.mts demo reset --yes --db /tmp/redteam-reset/store.json` (cópia real + lixo da demo) | PASS; diff de todos os registros não-demo antes/depois: **idênticos** (users, sessions, songs, tablatures, setlists, practice, idempotency, emailVerifications, auditLog, visitorUsage) |
| `... demo reset --yes --db /tmp/redteam-c/store.json` (conflito com conta real) | FAIL/`CONFLICT_REAL_ACCOUNT`, arquivo **byte a byte inalterado** |
| `... demo check --db /tmp/redteam-d/store.json` (tab de exemplo removida) | **PASS** (falso negativo, ver F-06) |

Observação sobre os E2E: li os dois scripts. Eles não passam trivialmente — medem RMS real na saída de áudio (AnalyserNode ligado a todo nó conectado ao destination), exigem exatamente 4 notas com alturas [60,64,67,72] e ataques a ±80 ms, verificam persistência no servidor após reload, conteúdo do .txt/.mid/.musicxml exportado e 401 após logout. Limitação: a conversão só é exercitada com um arpejo de guitarra limpo (sem baixo, sem acordes, sem silêncio) — exatamente onde os achados F-01/F-02/F-08 aparecem.

Testes removidos na diff (`serverIntegration.test.ts`, −300 linhas): eram do modo visitante (encerrado nesta diretiva) e foram reescritos como "sem sessão → 401"; o antigo caso "8. Idempotência, isolamento entre usuários e quotas" foi removido sem substituto equivalente (observação, não achado).

## 3. Achados

| ID | Sev. | Título |
|---|---|---|
| F-01 | **P2** | Conversão de baixo (E1/A1) fragmenta cada nota sustentada em ~15–26 notas duplicadas (e inventa nota aguda) |
| F-02 | **P2** | Áudio com acordes (strum) gera notas inexistentes/duplicadas; limitação monofônica não é declarada na interface |
| F-03 | **P2** | Teto da conta demo pública é contornável: tabs órfãs, setlists e práticas ilimitados (depósito de dados + tabs apontando para músicas inexistentes) |
| F-04 | P3 | Bloqueio de página no servidor não cobre variações de caminho (`/Library`, `//library`, `/%6Cibrary`, `/library.`…) |
| F-05 | P3 | Em conflito, conta REAL com e-mail `demo@ontabs.local` recebe as restrições da demo (não consegue excluir a própria conta) |
| F-06 | P3 | Provisionamento da demo não é atômico nem autocorretivo; `demo check` aprova exemplo sem tablatura |
| F-07 | P3 | Conta demo compartilhada: qualquer usuário derruba as sessões de todos (`logout-all`) e altera/apaga os exemplos |
| F-08 | P3 | Áudio sem notas (silêncio) vira música "pronta" com "Tom: C"/"BPM: 60" e "nenhum problema encontrado"; BPM sem sentido em nota única |
| F-09 | P3 | `/api/entitlement/status` anônimo ainda anuncia `FREE_USE_AVAILABLE`/`isAuthorized:true` |
| F-10 | P3 | `demo reset`: trava de "servidor aberto" só olha a porta 3001 e é ignorada com `--db`; reset não é auditado |
| F-11 | P3 | Cadastro aceita e-mails visualmente idênticos ao da demo (ponto final, zero-width, fullwidth, cirílico) |

### F-01 — P2 — Baixo E1/A1: uma nota vira dezenas
- **Onde:** `src/engine/noteSegmentation.ts:39-75` (envelope RMS com `HOP=512` e limiar de subida `rise >= 1.41`); acionado via `src/services/conversionService.ts:157-161`.
- **Reprodução (navegador real, backend B):** `node /home/claude/redteam_d011/scripts/browser.mjs` — login demo, Converter, botão "Baixo", upload de `bass_E1_A1.wav` (E1 por 1,5 s + A1 por 1,5 s, com harmônicos; WAV 22 050 Hz; o navegador decodifica a 44 100 Hz).
- **Observado:** tab salva com **32 notas** (17× corda 4 casa 0 e 15× corda 4 casa 5, intervalos de 60–130 ms). Motor isolado (`engine2.mts`): a 44,1/48 kHz, E1 com harmônicos → **23 notas**, A1 → **22–26 notas**, e uma nota **midi 83 (B5)** inventada; a 22,05 kHz A1/D2/A2 também duplicam (2 notas). Com seno puro não ocorre — ou seja, falha justamente com timbre real de baixo.
- **Esperado:** 2 notas (E1, A1), como a diretiva afirma ("baixo: o padrão de 70 Hz cortava E1 e A1" foi corrigido, mas a segmentação por ataque quebra para períodos maiores que a janela de 512 amostras: o RMS oscila com a forma de onda e gera "ataques" falsos a cada ~70 ms).
- **Impacto:** transcrição de baixo fica inutilizável; notas duplicadas são exatamente o defeito que a D011 diz ter eliminado.

### F-02 — P2 — Acordes viram notas inventadas, sem aviso
- **Onde:** `src/engine/noteSegmentation.ts` (estratégia monofônica fixa; `ConverterPage` não oferece outra); o comentário das linhas 11-12 diz "Limites conhecidos (declarados na interface)", mas `grep -i "monof|polif|uma nota por vez"` em `ConverterPage.tsx`, `TabViewerPage.tsx`, `SynchronizedTabPlayer.tsx` não encontra nada.
- **Reprodução:** `npx tsx /home/claude/redteam_d011/scripts/engine3.mts` (strum C maior [C3 E3 G3 C4 E4] e depois Lá menor, 44,1 kHz, caminho idêntico ao do conversor).
- **Observado:** 14 notas: E3 repetido 6×, **E2 (40) e F2 (41) — notas que não existem em nenhum dos acordes**; nenhum acorde identificado. Com `polyphonic`, C-E-G vira 15 notas com D2/F2 inventados e acorde "Dm7".
- **Esperado:** ou o resultado honesto (acordes/nada) ou um aviso explícito na interface de que só linhas de uma nota são transcritas — nunca notas inexistentes gravadas como tablatura "pronta".

### F-03 — P2 — Teto da conta demo contornável (depósito ilimitado, tabs órfãs)
- **Onde:** `src/server/routes.ts:1486-1491` (`if (song && song.userId !== user.id …)` — `songId` inexistente passa) e `:1508` (o teto só é checado quando `!tab.songId`); `POST /api/setlists` e `POST /api/practice` sem teto para a demo.
- **Reprodução:** `B=http://127.0.0.1:3290 node /home/claude/redteam_d011/scripts/t2.mjs` (login `demo@ontabs.local`/`1234`).
- **Observado:** 30/30 `POST /api/tabs` com `songId:"song_nonexistent_N"` → 200; tab de **20 000 notas** com songId inexistente → 200; 40/40 setlists → 201; 40/40 práticas → 201. O teto de músicas (20) funciona só no caminho sem songId (17×200, 8×403) e em paralelo (25 requisições: 8×200, 17×403 — sem corrida).
- **Esperado:** a credencial pública não pode virar depósito ("evita que a credencial conhecida vire depósito de arquivos", `demoAccount.ts:20`); e uma tab não deveria poder referenciar música inexistente (integridade referencial). Também abre squatting dos IDs fixos de exemplo (`tab_demo_*`/`song_demo_*`) quando a demo os apaga.

### F-04 — P3 — Gate de página no servidor incompleto
- **Onde:** `src/server/routes.ts:346-349` (`isProtectedPagePath` é sensível a maiúsculas e não normaliza).
- **Reprodução:** `curl -s -o /dev/null -w "%{http_code}" --path-as-is http://127.0.0.1:3290/Library` (idem `//library`, `/%6Cibrary`, `/library%20`, `/library.`, `/LIBRARY`, `/index.html`).
- **Observado:** 200 com `index.html` sem sessão. No navegador, o React Router (case-insensitive) + `RequireAuth` redireciona `/Library`, `/LIBRARY`, `/Converter`, `/TAB/...` para `/login`; os demais caem em página pública. **Nenhum dado vaza** (todas as APIs de produto → 401). Defesa em profundidade apenas.

### F-05 — P3 — Conflito: conta real tratada como demo
- **Onde:** `src/server/demoAccount.ts:23-25` (`isDemoUser` também casa pelo e-mail).
- **Reprodução:** backend C com uma conta real `usr_real_conflict` / `demo@ontabs.local` (senha própria); `B=http://127.0.0.1:3292 node /home/claude/redteam_d011/scripts/t6.mjs`.
- **Observado:** inicialização → `CONFLICT_REAL_ACCOUNT` (dados intactos, ok); login com `1234` → 401 (ok); mas a dona real recebe **403 DEMO_RESTRICTED** em `/api/account/delete` (direito de exclusão LGPD), `/api/plans/select` e verificação de e-mail, teto de 20 músicas, e seus logins são auditados como `DEMO_LOGIN`.
- **Esperado:** "conta real com o mesmo e-mail não é tocada" — as restrições deveriam valer só para `isDemo`/`usr_demo_qa`. Probabilidade baixa (domínio `.local`), por isso P3.

### F-06 — P3 — Provisionamento não atômico; `demo check` com falso PASS
- **Onde:** `src/server/demoAccount.ts:171` (`if (db.getSong(s.songId)) continue;` — não confere a tab); `scripts/ops/ontabs-ops.mts` (`inspect` só confere músicas).
- **Observado (espontâneo):** uma inicialização interrompida no backend A deixou `song_demo_progressao_c_g_am_f` **sem** `tab_demo_progressao_c_g_am_f`; reinícios seguintes não corrigem (log "RECONCILED (+2 exemplos)"). Reproduzido de forma determinística no backend D removendo a tab: `GET /api/songs/song_demo_riff_pentatonica_em` → `tab: null`, `/api/tabs/...` → 404, e `demo check` → **PASS, problems: []**. A jornada E2E (PLAY-01) e a cobertura de rotas falhariam nesse estado.

### F-07 — P3 — Abuso da conta demo compartilhada
- `POST /api/auth/logout-all` pela demo → `{"revoked":N}`: derruba a sessão de todos que estão usando a demo (t1.mjs). Qualquer visitante também pode sobrescrever/apagar os exemplos (ex.: `POST /api/tabs` com `id: tab_demo_progressao_c_g_am_f`) e o conteúdo é visto pelos próximos usuários; não há reposição automática (só `demo reset` manual com o servidor parado). Sugestão: bloquear `logout-all` para a demo e/ou repor exemplos periodicamente.

### F-08 — P3 — Silêncio vira música "pronta" com metadados inventados
- **Reprodução:** `browser.mjs`, upload de `silence.wav` (2 s de zeros). Captura: `/tmp/redteam-browser/silence.png`.
- **Observado:** redireciona para `/tab/...` com 0 notas, "Tom: **C**", "BPM: **60**", "Verificação automática: nenhum problema encontrado"; consome uma análise e uma vaga de música. Nota única sustentada (A3, 3 s) → "BPM 188".
- **Esperado:** "nenhuma nota detectada" sem criar música, e tom/BPM "não identificados" quando não há base — coerente com a remoção de dados fabricados.

### F-09 — P3 — Status de direito anônimo desatualizado
- `curl http://127.0.0.1:3290/api/entitlement/status` sem sessão → `{"accessState":"FREE_USE_AVAILABLE","isAuthorized":true,"role":"visitor",...}`, embora a conversão anônima agora seja 401. Nenhuma página usa isso hoje (grep), mas é informação falsa na API.

### F-10 — P3 — `demo reset` (ops)
- `scripts/ops/ontabs-ops.mts` (WF-10): a recusa "OnTabs aberto" só testa `127.0.0.1:3001` e é pulada sempre que `--db` é passado — `demo reset --yes --db data/ontabs-store.json` com o servidor rodando grava em paralelo (o servidor mantém o banco em memória e regrava o arquivo inteiro a cada escrita: o reset é desfeito ou escritas do servidor entre a leitura e a gravação do reset se perdem). O reset também não gera registro na trilha de auditoria. O backup prévio com SHA-256 funciona.

### F-11 — P3 — E-mails "sósias" da demo
- `t3.mjs`: `demo@ontabs.local.`, `demo@ONTABS.local​`, `ｄemo@ontabs.local` (fullwidth), `demо@ontabs.local` (o cirílico), `demo@ontabs.local%00` → 201 (contas normais, isoladas). Não há colisão nem sequestro (variações de caixa/espaço/\n/\t → 409 EMAIL_RESERVED; login com variações não entra em outra conta), mas permitem se passar pela conta demo e indicam validação de e-mail fraca (caracteres invisíveis aceitos).

## 4. O que foi testado e se manteve (escopo coberto)

**Autenticação / sessão**
- Páginas protegidas sem sessão: `/library`, `/library/`, `/library?x=1`, `/./library`, `/library/../library`, `/converter`, `/play`, `/setlists`, `/settings`, `/configuracoes`, `/tab`, `/tab/abc`, `/app`, `/app/x` → 302 `/login?next=...`; HEAD → 302; refresh continua bloqueado; token antigo após logout → 302.
- APIs sem sessão: `/api/songs`, `/api/songs/`, `/api/./songs`, `/api/songs/..%2Fsongs`, `/api/songs?x`, `/api/tabs/*`, `/api/setlists`, `/api/practice`, `/api/media/audio/*`, `/api/account/export`, `/api/entitlement/consume-free` → 401. `/api//songs`, `/api/%73ongs`, `/api/Songs`, `/api/songs%2F` → 404 (nenhuma rota alcançada). `/API/songs` → só o `index.html`.
- `Authorization: Bearer <token>` sem cookie → 401. Cookie `ontabs_session` com `HttpOnly; SameSite=Strict`; CSRF: sem token/ token errado/ Origin estranha → 403 (POST, DELETE e o próprio logout); logout invalida a sessão no servidor (token antigo → 401).
- Redirecionamento aberto via `?next=` (já logado): `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `%2F%2Fevil.com`, `/\tevil.com`, `\\evil.com` → todos para `/library`; `/%2F%2Fevil.com` fica como rota interna. Sem open redirect.
- Estáticos: `/uploads/audio/<id>.wav`, `/data/ontabs-store.json`, `/../uploads/...`, `/%2e%2e/uploads/...`, `/assets/../../uploads/...` → só `index.html`; nada privado servido.

**Isolamento da demo / IDOR / escalonamento**
- Demo contra dados de outro usuário (cópia real + vítima criada): GET música/tab (por id e por id cruzado) → 403; DELETE música → 403; GET/PUT/DELETE setlist alheio → 403/404; sobrescrever tab alheia → 403; áudio da vítima (`/api/media/audio/<id>`, `.wav`, codificado, com espaço) → 404 (a vítima obtém 200). Dados da vítima intactos.
- Escalonamento: `/api/admin/metrics`, `/api/admin/audit` → 403; `/api/admin/users/usr_demo_qa/role` → 403; bootstrap com `ONTABS_ADMIN_SECRET` correto para `demo@ontabs.local`/`DEMO@ONTABS.LOCAL` como admin/owner → 403 DEMO_RESTRICTED (papel continua `user`); exclusão de conta, troca de plano, pedido/confirmação de verificação de e-mail → 403 DEMO_RESTRICTED. Não existe rota de troca de senha/e-mail.
- Tetos: 14 conversões paralelas da demo → 5×200 + 9×429 (exatamente o restante das 10/h); 25 criações paralelas de música → param em 20 (sem corrida). Limite de login: após poucas tentativas do mesmo IP → 429 (inclusive com e-mail em maiúsculas). `DEMO_LOGIN` registrado na trilha encadeada por hash.
- Cadastro de `DEMO@ONTABS.LOCAL`, ` demo@ontabs.local `, `demo@ontabs.locaL`, `…\n`, `…\t` → 409 EMAIL_RESERVED.

**resetDemoAccount / `demo reset`**
- Com cópia real + 20 músicas, 50 tabs, 41 setlists, 41 práticas e 9 sessões da demo: só registros da demo removidos; diff de todo o resto idêntico.
- Uploads: removidos apenas `song_demo_*.wav` da demo; preservados os áudios de outros usuários, `song_demo_progressao_c_g_am_f.x.wav`, `..song_demo_progressao_c_g_am_f.wav`, `usr_demo_qa.wav`, `song_demo_canon_rock.mp3` (catálogo `system`). IDs de música são sempre gerados pelo servidor, então não há truque de caminho via song id.
- Conflito com conta real: inicialização e reset não alteram nada no arquivo.

**Funcionalidades / dados fabricados**
- Removidos de fato: tom/BPM pelo título, progressão diatônica inventada (agora só acordes da tab ou lidos das notas), letras falsas no Play, categorias por palavra-chave. Equalizador do Play altera o `AudioEngine` de verdade.
- Motor: nota sustentada A3 → 1 nota; C4 repetido 4× e 8× (150 ms) → 4 e 8 notas corretas; legato C4→D4 sem ataque → 2 notas; silêncio e ruído (baixo e médio) → 0 notas; melodias de 4 e 8 notas → corretas e **sem acorde inventado**; nota única longa → sem acorde. No navegador: A3 sustentado → 1 nota; E4 repetido 4× → 4 notas.

## 5. Veredito

**REPROVADO.** Não há P0/P1 (autenticação, CSRF, IDOR, escalonamento e reset da demo resistiram). Mas restam três P2 em áreas que o critério exclui: a conversão (núcleo do produto) duplica/inventa notas em baixo e em acordes — justamente o que a D011 diz ter corrigido, e a jornada E2E não cobre — e o teto da conta demo pública pode ser contornado (depósito ilimitado e tabs apontando para músicas inexistentes). Corrigir F-01, F-02 (ou ao menos declarar a limitação na interface e não gravar notas inexistentes) e F-03, e incluir casos de baixo/acordes/silêncio na jornada E2E.
