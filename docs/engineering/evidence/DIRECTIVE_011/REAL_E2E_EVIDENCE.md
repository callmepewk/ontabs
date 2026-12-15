# D011 — Evidência E2E real

**Commit:** `53e2410` (aprovado pelo Red Team, rodada 5). **Onde rodou:** OnTabs real (servidor `src/server/server.ts` + `dist/` de produção) no ambiente de nuvem, banco **temporário** copiado dos dados reais; Chrome 158 via Playwright 1.64.1, contexto limpo. Código: branch `product/d011-reality-recovery`.
**Ainda não rodou:** no Windows do usuário e pelo Quick Tunnel — as etapas 07b/07c/08/14 da validação nativa fazem isso (ver `AUTOMATION_AND_QA_GUIDE.md` §4). Até lá, nada aqui é declarado como validado no Windows.

Arquivos: `journey_cloud/journey.json` (25 passos, valores medidos, erros de página = 0, respostas 5xx = 0, chamadas de API em `api_log.json`; áudios de entrada `*.wav` gerados pelo próprio script), capturas `journey_cloud/*.png`, arquivos exportados `journey_cloud/downloads/`, `routes_cloud/route_coverage.json` + capturas, `restart_persistence.json`.

## 1. Matriz de cobertura exigida

| Funcionalidade | O que não basta | O que comprova funcionamento | Evidência real observada | Status |
|---|---|---|---|---|
| **Login** | Tela renderizada | Sessão autenticada e autorização no backend | AUTH-03: login pelo formulário com a demo → `/api/auth/me` = 200, `role: user`, cookie `ontabs_session` **HttpOnly**. AUTH-02: sem sessão, `/api/songs`, `/api/tabs/:id`, `/api/setlists`, `/api/practice`, `/api/account/export` = **401**; refresh em `/tab/...` continua no login. AUTH-04: demo em `/api/admin/metrics` e `/api/admin/audit` = 403; excluir conta e trocar plano = 403. AUTH-05: "Sair da conta" → `/library` volta ao login e `/api/songs` = 401. | VERIFIED (nuvem) |
| **Tablatura** | Página aberta | Notas, cordas, casas e edição funcionais | CONV-01: tab com 4 notas, corda/casa reais (corda 3 casa 5 = C4; corda 1 casas 0/3/8). TAB-01: clique em corda 2 casa 1 → "C4 — corda 2, casa 1" e som (RMS 0,114). EDIT-01→PERSIST-01: casa da nota 0 mudada para 3 na interface → servidor devolve `fret: 3` na mesma corda após refresh. | VERIFIED (nuvem) |
| **Acordes** | Diagrama exibido | Identificação, edição e persistência | CONV-01: conversão gerou o acorde `C` a partir das notas. EDIT-01: botão "Identificar acordes pelas notas" → `C`; renomeado para `Am` na interface; acorde adicionado no cursor; salvar. PERSIST-01: após refresh, servidor e tela mostram `["Am","Am"]`. Testes: `chordsFromNotes.test.ts` (C–G–Am–F da demo identificado com tempos e casas), D-08. | VERIFIED (nuvem) |
| **Playback** | Botão muda de estado | Áudio real sincronizado | PLAY-01: RMS 0,109 na saída do WebAudio; cursor em 1,611 s após 1,6 s; o braço mostra corda 2 casa 1 = a nota soando na tab naquele instante. PLAY-02: pausa → cursor parado (1,771 → 1,771) e **RMS 0**; retomar → 2,368 s. PLAY-03: 0,5× → taxa medida 0,498, salto 0,012 s. PLAY-04: loop volta (8,961 → 3,049 s). PLAY-05: volume 0 % → RMS 0; 100 % → 0,031 (o controle muda o som de verdade). PLAYPAGE-01: Play abre no braço; casa → "G4" e RMS 0,440. | VERIFIED (sinal na saída, nuvem). Audição real no alto-falante: **manual no Windows** |
| **Conversão** | Upload aceito | Resultado musical produzido e editável | CONV-01: arpejo de guitarra C4–E4–G4–C5 → **exatamente 4 notas** (MIDI 60/64/67/72; antes: 8). CONV-02: **baixo** E1 + A1 a 44,1 kHz → exatamente 2 notas na corda 4 (antes do Red Team: 15–26 por nota). CONV-03: **acordes batidos** C–Am–G → 0 notas inventadas, cifras `C, Am, G` lidas do áudio, aviso do limite na tela. CONV-05: **baixo com timbre de corda** (Karplus-Strong), linha com nota repetida E1 E1 G1 A1 B1 A1 G1 E1 → exatamente essas 8 notas. CONV-06: **Ré aberto** (timbre de corda) → 0 notas, cifra `D`. CONV-04: **silêncio** → mensagem "Nenhuma nota foi detectada", nenhuma música criada. Tab aberta no editor e editada (EDIT-01). 24 testes de transcrição (inclui os casos do Red Team: notas repetidas, linhas de baixo, riffs, acordes abertos, tríades, terças, power chord, legato, a 22,05/44,1/48 kHz). | VERIFIED (nuvem) — notas só de trechos de uma nota por vez; acordes viram cifras (limite declarado na interface) |
| **Salvar** | Mensagem de sucesso | Dados recuperados após refresh | PERSIST-01 (refresh do navegador), SETLIST-01 (repertório + faixa + observação recuperados após refresh) e `restart_persistence.json` (edição salva sobreviveu ao **reinício do servidor**; demo `RECONCILED` não sobrescreveu a edição). Falha ao salvar agora aparece ("Não salvo: …"). | VERIFIED (nuvem) |
| **Demo** | Cadastro manual | Provisionamento automático e persistente | Log do servidor: `Conta demo: CREATED (+3 exemplos)` na 1ª inicialização, `RECONCILED` nas seguintes. NAV-01: biblioteca da demo com os 3 exercícios. `demo check`: papel user, senha confere, sem texto puro. Reset isolado provado em cópia dos dados reais (outras contas idênticas). | VERIFIED (nuvem); pelo túnel com URLs diferentes: **pendente Windows** |
| **Exportação** | Botão de exportar | Arquivo com o conteúdo editado | EXPORT-01: `.txt` com a casa 3 na linha G3; `.mid` com cabeçalho `MThd` (73 bytes); `.musicxml` com `<fret>3</fret>`. | VERIFIED (nuvem) |
| **Repertórios** | Lista renderizada | Criar, adicionar faixa, recuperar após refresh, excluir | SETLIST-01 | VERIFIED (nuvem) |
| **Rotas** | Página abre | Identidade, autenticação, sem pistas genéricas, sem erro | 34/34: 17 caminhos × (visitante, demo); protegidas → `/login?next=`; nenhuma página fora do Play mostra a highway; braço presente nas rotas de tab (guitarra e baixo); 0 erros de JS; 0 respostas 5xx; rota inexistente → 404. | VERIFIED (nuvem) |

## 2. Passos da jornada (25/25, última execução, commit `53e2410`)

| Passo | Resultado medido |
|---|---|
| AUTH-01 | `/library` anônimo → `/login?next=%2Flibrary` |
| AUTH-02 | refresh bloqueado; 5 APIs → 401 |
| AUTH-03 | login demo; `role: user`; cookie HttpOnly |
| AUTH-04 | admin 403/403; excluir conta 403; trocar plano 403 |
| NAV-01 | 6 páginas principais com título próprio, sem erro de JS, sem ir para o login |
| CONV-01 | guitarra: 4 notas C4 E4 G4 C5; acorde `C` |
| CONV-02 | baixo: 2 notas, E1 (corda 4 casa 0) e A1 (corda 4 casa 5) |
| CONV-03 | acordes batidos: 0 notas; cifras `C, Am, G`; aviso visível |
| CONV-05 | baixo, timbre de corda: `28,28,31,33,35,33,31,28` exatos |
| CONV-06 | Ré aberto, timbre de corda: 0 notas; cifra `D` |
| CONV-04 | silêncio: mensagem clara; músicas antes 8, depois 8 |
| CONV-CLEAN | 4 músicas dos casos de conversão excluídas |
| TAB-01 | "C4 — corda 2, casa 1"; RMS 0,114 |
| EDIT-01 | identificar → `C`; casa 5→3; `C`→`Am`; +acorde; "Salvo!" |
| PERSIST-01 | servidor: nota 0 casa 3; acordes `Am, Am`; tela igual |
| PLAY-01 | RMS 0,109; cursor 1,611 s após 1,6 s; braço = tab (2/1) |
| PLAY-02 | pausa: cursor parado (1,771 → 1,771), RMS 0; retomar: 2,368 s |
| PLAY-03 | 0,5×: taxa 0,498; salto 0,012 s |
| PLAY-04 | loop volta 8,961 → 3,049 s |
| PLAY-05 | volume 0 % → RMS 0; 100 % → RMS 0,031 |
| EXPORT-01 | .txt, .mid (MThd), .musicxml (fret 3) |
| PLAYPAGE-01 | Play abre no braço; "G4 — corda 1, casa 3"; RMS 0,440 |
| SETLIST-01 | repertório + faixa persistem após refresh; excluído |
| CLEAN-01 | música da jornada excluída |
| AUTH-05 | sair → bloqueio de páginas e API 401 |

Erros de JavaScript na página: 0. Respostas 5xx: 0.

## 3. Regressão (nuvem, mesmo código)

| Verificação | Resultado |
|---|---|
| `npx tsc -b` | 0 erros |
| `npx eslint src --quiet` | 0 problemas |
| `npx vitest run` | 71 arquivos aprovados, 2 pulados; **675 testes aprovados**, 14 pulados, 0 falhas |
| `ontabs-ops security` (backend isolado, `53e2410`) | **37/37** |
| `ontabs-ops a11y` (`53e2410`) | sem rolagem horizontal, sem violações sérias/críticas do axe, sem controles cortados, 0 erros de página |
| `ontabs-ops e2e` (backend isolado, banco temporário, `53e2410`) | jornada 25/25 e rotas 34/34 |
| `verifyDirective007ClosureE2E.ts` (E2E anterior, com a autenticação nova) | aprovado: conversão 200, 958 glifos AlphaTab, 0 erros de página, 0 violações de CSP, 0 falhas HTTP |
| Banco real durante os testes | SHA-256 idêntico antes e depois |
