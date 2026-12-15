# D011 — Inventário de rotas e funcionalidades

Fonte das rotas: `src/App.tsx` (17 caminhos + `*`). O teste `src/components/__tests__/routeCoverageList.test.ts` falha se surgir rota sem cobertura no script `scripts/e2e/d011RouteCoverage.mjs`, ou se uma rota protegida no front não for protegida também no servidor.

Evidência "depois": `routes_cloud/route_coverage.json` (34/34 conformes: cada rota como visitante e como demo) e `journey_cloud/journey.json` (25/25 passos). Evidência "antes": `baseline_bf10366/route_audit.json`.

Legenda de status: **VERIFIED** = observado funcionando no navegador real com asserção objetiva; IMPLEMENTED = implementado e com teste, sem jornada E2E dedicada; NOT VERIFIED = não exercitado nesta diretiva.

| Rota | Autenticação (antes → agora) | Propósito | Comportamento observado agora | Interações principais | Backend | Persistência | Áudio | Falha | Status |
|---|---|---|---|---|---|---|---|---|---|
| `/` | pública → pública | Apresentação do produto | Abre; FAQ diz que é preciso entrar e cita a conta demo | Entrar / Começar | `/api/entitlement/status` | — | — | — | VERIFIED (rotas) |
| `/login` | pública → pública (com sessão: vai para o app) | Entrar | Formulário + dica da conta demo com botão "Preencher"; volta para `?next=` (só caminho interno) | Login | `POST /api/auth/login` | sessão (cookie HttpOnly) | — | Erro de credencial exibido | VERIFIED (AUTH-03) |
| `/register` | pública → pública (com sessão: vai para o app) | Criar conta | Abre; e-mail demo é reservado (409) | Cadastro | `POST /api/auth/register` | usuários | — | Mensagem do servidor | VERIFIED (rotas) + teste D-03 |
| `/planos` | pública → pública | Planos | Abre; demo não pode trocar plano (403) | Escolher plano | `/api/plans`, `/api/plans/select` | usuário | — | 403 demo | VERIFIED (rotas, AUTH-04) |
| `/converter`, `/app/importar` | **pública → protegida** | Converter áudio em tab | Anônimo → `/login?next=`; demo: upload → análise local → `/tab/:id` | Escolher arquivo, instrumento | decodificação/altura no navegador; `POST /api/music/convert` | música + tab | — | erros de formato/limite (403/429) | VERIFIED (CONV-01) |
| `/play` | **pública → protegida** | Escolher música para praticar | Lista as músicas do usuário por instrumento (filtros reais); "Praticar no braço"; modo jogo como seção separada | Filtrar, buscar, praticar | `/api/songs` | — | — | vazio: orienta a converter | VERIFIED (NAV-01, rotas) |
| `/play/:songId` | **pública → protegida** | Praticar a música | Abre no **Braço do Instrumento** (guitarra/baixo); abas: Modo Jogo, Tablatura Integral, Acordes, Levada, Mixer | Play/pausa, clique em casa, trocar modo | `/api/songs/:id`, `/api/tabs` | prática | **sinal medido** (RMS 0,44) | 404/451 com mensagem | VERIFIED (PLAYPAGE-01) |
| `/library`, `/app/biblioteca` | **pública → protegida** | Biblioteca do usuário | Lista as músicas da conta (demo: 3 exemplos) | Abrir, tocar, excluir | `/api/songs` | músicas | — | vazio | VERIFIED (NAV-01, rotas) |
| `/setlists`, `/app/setlists` | **pública → protegida** | Repertórios | Criar, adicionar faixa, persistir após refresh, excluir | CRUD | `/api/setlists` | repertórios | — | mensagens de erro | VERIFIED (SETLIST-01) |
| `/tab/:id`, `/app/tab/:id` | **pública → protegida** | Estudar/editar a tablatura | Grade + AlphaTab + **braço sincronizado**; editor de notas e **acordes**; salvar; exportar; velocidade; loop | Play/pausa, editar casa, editar/identificar acordes, salvar, exportar | `/api/tabs/:id`, `POST /api/tabs` | tab | **sinal medido** (RMS 0,11) e sincronia braço×tab | erro de salvar visível | VERIFIED (TAB-01, EDIT-01, PERSIST-01, PLAY-01..04, EXPORT-01) |
| `/settings`, `/configuracoes` | **pública → protegida** | Preferências e conta | Mostra a conta; **Sair da conta**; teclas do modo jogo (6ª pista = H) | Ajustar, sair | `/api/auth/me`, `/api/auth/logout` | preferências | — | — | VERIFIED (AUTH-05) |
| `*` (inexistente) | página em branco → **404 real** | — | "Página não encontrada" com links | — | — | — | — | — | VERIFIED (rotas) |

## Funcionalidades dentro das páginas

| Funcionalidade | Onde | Status agora | Evidência |
|---|---|---|---|
| Braço do instrumento (corda/casa reais, nota atual e próximas, clique identifica e toca) | Play, Tab | VERIFIED | TAB-01, PLAY-01, PLAYPAGE-01; `13_playing_sync.png`, `15_play_fretboard.png` |
| Modo jogo (pistas com teclas) | Play (aba "Modo Jogo") | IMPLEMENTED (opcional, não é mais o padrão); teclas exibidas = teclas que funcionam | `fretboard.test.tsx` (`laneKeys`) |
| Edição de nota (casa) | Tab | VERIFIED | EDIT-01 → PERSIST-01 |
| Acordes: identificar pelas notas, renomear, mover, excluir, adicionar, tocar | Tab | VERIFIED (identificar, renomear, adicionar, persistir); IMPLEMENTED (mover, excluir, tocar) | EDIT-01, PERSIST-01, `chordsFromNotes.test.ts` |
| Acordes na conversão | Conversor → Tab | VERIFIED | CONV-01 (`chords: ["C"]`), teste D-08 |
| Velocidade (0,5×–1,25×) | Tab | VERIFIED (taxa medida 0,493 a 0,5×; sem salto) | PLAY-03 |
| Pausa/retomada | Tab | VERIFIED (cursor parado, RMS 0 na pausa) | PLAY-02 |
| Loop | Tab | VERIFIED (volta ao início do trecho) | PLAY-04 |
| Exportação .txt/.mid/.musicxml | Tab | VERIFIED (conteúdo contém a edição) | EXPORT-01, `journey_cloud/downloads/` |
| Exportação PDF/JSON | Tab | NOT VERIFIED nesta diretiva | — |
| Metrônomo | Tab, Play | NOT VERIFIED nesta diretiva | — |
| Ouvinte ativo / afinador (microfone) | Tab | NOT VERIFIED (exige microfone) | — |
| Volume do instrumento (antes: "Mixer de Stems" sem efeito na tab) | Tab | VERIFIED | PLAY-05 (0 % → RMS 0) |
| Equalizador de estudo; Mixer de stems do Play | Tab, Play | NOT VERIFIED nesta diretiva | — |
| Letra sincronizada | Play | IMPLEMENTED: só aparece com letra licenciada; sem letra, botão "Sem letra" desabilitado (antes: aviso cobria o placar e o botão dizia "Letra Ativa") | captura `play_*` |
