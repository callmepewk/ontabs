# D011 — Registro de causas-raiz

Formato: **REQUISITO → CAUSA-RAIZ → IMPLEMENTAÇÃO → TESTE → EVIDÊNCIA EM EXECUÇÃO**.

| ID | Sintoma | Causa-raiz (código) | Correção | Teste | Evidência em execução |
|---|---|---|---|---|---|
| RC-01 | Páginas abrem sem login | `src/App.tsx` declarava todas as rotas sem guarda; o servidor (`tryServeStatic`) entregava o SPA para qualquer caminho | `isProtectedPagePath()` + 302 para `/login?next=` no servidor (`routes.ts`), `RequireAuth` no front | `directive011AuthDemo` A-01/A-03; `routeCoverageList.test.ts` | AUTH-01, AUTH-02; rotas 34/34 |
| RC-02 | APIs de produto respondem ao anônimo | Modelo "visitante" (`visitorId`) herdado: `/api/songs`, `/api/setlists`, `/api/practice`, conversão grátis aceitavam quem não tinha conta | `isProtectedApiPath()` → 401 `AUTH_REQUIRED`; textos do visitante removidos do conversor | A-02 (matriz 401); 36 testes antigos migrados para sessão | AUTH-02 (5 APIs → 401) |
| RC-03 | Impossível sair da conta | Não havia controle de logout na interface | `LogoutButton` na barra lateral e em Configurações; barra lateral relê a sessão ao navegar | A-03 | AUTH-05 |
| RC-04 | "Teclado MIDI" em todo lugar | O Play usava a **Highway 3D** (pistas + teclas do computador) como modo padrão para qualquer música/instrumento; `ChartNote` só guarda a pista — corda e casa eram descartadas; não existia componente de braço | Componente `Fretboard`; aba "Braço do Instrumento" como padrão para instrumentos de corda; braço também na página da tab; a página `/play` passa a falar em "praticar no braço" | `fretboard.test.tsx` | PLAY-01, PLAYPAGE-01, `05_page_play.png` |
| RC-05 | Teclas da highway não batiam com a tela | Rótulo fixo "A S D J K L" × mapa real "a s d f g / 1–5 / d f j k l"; a 6ª pista não tinha tecla | `laneKeys()` deriva os rótulos do mesmo mapa usado na entrada; 6ª pista = primeira tecla livre (H) | `fretboard.test.tsx` (laneKeys) | — |
| RC-06 | Tab sintetizada com casas erradas | `PlayScreen` calculava `fret = midiPitch % 12` | `findPositionsForMidi()` (corda/casa reais); notas sem altura ignoradas | — | PLAYPAGE-01 |
| RC-07 | E2E anteriores "verdes" sem pegar nada disso | Os scripts cadastravam conta e checavam renderização/HTTP; nenhum teste de acesso anônimo como falha, nenhum de áudio, nenhum de corda/casa, nenhum de refresh | `d011ProductJourney.mjs` (25 passos com asserções objetivas: RMS de áudio, posição do cursor, corda/casa, conteúdo exportado, dados após refresh) e `d011RouteCoverage.mjs` | — | journey 25/25, rotas 34/34 |
| RC-08 | Conversão duplicava notas | `conversionService` media a altura a cada meio tempo do BPM estimado e criava uma nota por medida | `segmentNotes()` (ataques por envelope RMS, uma nota por ataque, legato separado só se repetido) | `noteSegmentation.test.ts` (7 casos) | CONV-01: 4 notas exatas C4 E4 G4 C5, inícios ±0,08 s |
| RC-09 | Tom/BPM inventados | Ramo sem arquivo deduzia tom/BPM por palavras do título ("canon"→Ré 130 BPM, "ipanema"→Fá…); `musicService` também | Removido; tom só quando informado | — | — |
| RC-10 | Acordes só decorativos | Conversor não produzia acordes; UI só exibia; diagrama sem som; Play inventava progressão diatônica pela tonalidade (`resolveHarmonicProgressionForSong` fallback) | `identifyChordsFromNotes()` (servidor na conversão + botão no editor); editor de acordes; `playChord`; motor universal sem fallback inventado | `chordsFromNotes.test.ts` (8), D-08 | CONV-01 (`C`), EDIT-01, PERSIST-01 |
| RC-11 | Som errado em afinações alternativas | Player usava sempre `defaultTuningMidi` | `tuningMidi` derivado da afinação da tab | — | — |
| RC-12 | "Salvo" sem salvar | `handleSave` engolia a exceção e voltava o botão ao normal | Mensagem "Não salvo: …" (`save-error`) | — | — |
| RC-13 | Alternador Notação/Grade decorativo | Só mudava a cor do botão | Modo grade esconde a partitura | — | EDIT-01 |
| RC-14 | Velocidade fazia o cursor saltar | Tempo decorrido era multiplicado pela nova taxa | Rebase do ponto de partida ao trocar a taxa | — | PLAY-03 (salto 0,11 s; taxa 0,493) |
| RC-15 | Loop inútil | Trecho padrão = música inteira | Ao ligar, 2 compassos a partir do compasso atual | — | PLAY-04 |
| RC-16 | Dados de exemplo inexistentes para QA | Catálogo do sistema bloqueado (451) por direitos; nenhuma conta de QA | Conta demo com 3 exercícios **originais** + repertório + histórico | D-01..D-07 | AUTH-03, NAV-01 |
| RC-17 | Letra/gravação "oficiais" falsas e nomes inventados | Demo do Play com "Pachelbel Canon", link "Gravação Oficial (Camada A)", "Levada Rítmica Canônica", "Áudio Extraído" | Removidos/rotulados com a verdade | — | capturas `play_*` |
| RC-18 | Rota inexistente em branco | Sem rota `*` | `NotFoundPage` | — | rotas (404) |
| RC-19 | Linha de baixo da demo com Lá errado | `bassTab` tocava Mi solto no acorde Am | Corda 3 solta (A1) | `chordsFromNotes.test.ts` | — |

## Achados do Red Team independente (rodada 1, sobre `c466164`) — corrigidos em `f400ea1`

| ID | Sev. | Causa-raiz | Correção | Teste / evidência |
|---|---|---|---|---|
| F-01 | P2 | Envelope RMS com janela de 512 amostras (11,6 ms a 44,1 kHz) menor que um período de E1 (24 ms): o RMS oscilava com a forma de onda → falsos ataques; altura com janela de ~2 períodos → nota aguda inventada | Janela do envelope ≥ 2,2 períodos da nota mais grave aceita; altura com ≥ 4 períodos; baixo limitado a G4; re-ataque da mesma altura exige subida ≥ 6 dB | `noteSegmentation.test.ts` (baixo a 22/44/48 kHz); CONV-02 |
| F-02 | P2 | Estratégia de uma voz aplicada a acordes: o detector escolhia "uma" altura por quadro, muitas vezes subharmônicos inexistentes; limite não declarado | Detecção de polifonia por ataque (notas NOVAS fora da série harmônica da fundamental); trecho polifônico vira cifra lida do espectro (`IDENTIFIED_FROM_AUDIO`), não notas; com cordas soando, a nota nova substitui o subharmônico; aviso no conversor e na tab (`analysis`) | testes de acordes batidos e "let ring"; CONV-03 |
| F-03 | P2 | `POST /api/tabs` aceitava `songId` inexistente e só o caminho sem música contava no teto; repertórios e prática sem teto para a demo | 404 `SONG_NOT_FOUND`; tetos da demo (40 tabs, 5000 notas/tab, 10 repertórios, 500 práticas); IDs `*_demo_*` reservados | RT-F03 |
| F-04 | P3 | Gate de página sensível a maiúsculas/codificação | Normalização (`%XX`, maiúsculas, barras repetidas, ponto/espaço no fim) | RT-F04 |
| F-05 | P3 | `isDemoUser` comparava o e-mail | Só `isDemo`/id fixo | RT-F05 |
| F-06 | P3 | Provisionamento pulava exemplo cuja música existia sem a tab; `demo check` não olhava tabs | Completa a tab que falta (sem duplicar a música, sem tocar em dados de outra conta); `demo check` reprova exemplo sem tab | RT-F06 |
| F-07 | P3 | `logout-all` na conta compartilhada derrubava todos | Bloqueado na demo (403) | RT-F07 |
| F-08 | P3 | Silêncio virava música "pronta"; BPM/tom de padrão apresentados como medidos | Cliente e servidor recusam conversão sem nota/acorde (422, sem gastar análise); BPM só com ≥ 6 ataques; tom/BPM "não identificados" na tab | RT-F08; CONV-04 |
| F-09 | P3 | Status de acesso anônimo herdado do modo visitante | `LOGIN_REQUIRED`, `isAuthorized:false` | RT-F09 |
| F-10 | P3 | Trava do reset só na 3001 e pulada com `--db`; sem auditoria | Checa sempre a 3001 e `--port`; `DEMO_RESET` na auditoria encadeada | — |
| F-11 | P3 | Cadastro aceitava sósias do e-mail demo | Esqueleto NFKC + invisíveis + ponto final + confundíveis cirílicos/gregos | RT-F11 |

## Rodada 2 do Red Team (sobre `f400ea1`) — corrigidos em `ceeb1f2`

| ID | Sev. | Causa-raiz | Correção | Teste / evidência |
|---|---|---|---|---|
| N-01 | P2 | Regra "re-ataque da mesma altura só com +6 dB" e janela longa demais fundiam notas repetidas de verdade | Regra normal (+3 dB); ataque também pelo surto de agudos do sinal derivado; janela do envelope de 1,5 período; leitura de altura não alcança o próximo ataque | matriz de 192 casos do Red Team: 175 corretos / 0 com nota inventada (c466164: 152 / 15); testes Karplus-Strong; CONV-05 |
| N-02 | P2 | A "fundamental nova" trocava a nota certa por uma parcial (3.ª/5.ª/6.ª) quando a nota anterior ainda soava | Troca só quando a medida é "fantasma" (sem energia própria antes e depois); saltos sem ataque para intervalos de parcial e leituras graves sem energia própria descartados | linha de baixo e riff em 3 taxas; 0 notas inventadas em 45 melodias aleatórias (Red Team r3) |
| N-03 | P2 | Acordes cujas notas cabem numa série harmônica pareciam uma nota só (período comum grave) | Fundamental fantasma + ≥ 2 classes novas = acorde; acorde batido em vários ataques usa o "antes" do primeiro | Ré aberto, tríades, terças → 0 notas e cifra; CONV-06 |
| N-04 | P3 | 422 checado antes do mapeamento para o instrumento | 422 depois do mapeamento (notas fora da extensão não criam tab vazia) | Red Team r3 |
| N-05 | P3 | Passo de leitura de 120 ms não confirmava notas rápidas/ligadas; mensagem dizia "silêncio" | Passo de 40 ms; mensagem honesta | 125 ms e legato recuperados; 100 ms continua limite (declarado) |
| N-06 | P3 | Harmônicos entravam como notas da cifra | Parciais de notas mais fortes fora dos pesos | A5, E corrigidos; parcial em Em/D/F (declarado) |
| — | — | Resultados diferentes a 44,1/48 kHz e a 22,05 kHz | Áudio acima de 32 kHz reduzido à metade antes da análise | mesmos resultados nas 3 taxas; 10 min a 48 kHz em 8,2 s |

## Rodada 3 do Red Team (sobre `ceeb1f2`) — corrigido em `424cd6a`

| ID | Sev. | Causa-raiz | Correção | Teste |
|---|---|---|---|---|
| R3-01 | P2 | O teto de 5000 notas da demo valia só em `POST /api/tabs`; a conversão aceitava até 50 000 notas por chamada → banco JSON de 71 MB e escritas de todos ~35× mais lentas | Teto por tab (5000) e **total da conta demo (20 000 notas)** na conversão e em `POST /api/tabs` | RT-R3-01 |
| F-08 (resto) | P3 | Tom estimado com uma classe de altura | Tom só com ≥ 3 classes e ≥ 4 notas | — |
| F-11 (resto) | P3 | Marcas bidi, controles, `%00`, letras armênias | Incluídos no "esqueleto" do e-mail | RT-F11 |
| R3-02, R3-03, R3-04 | P3 | Transientes que não são notas (cliques de metrônomo) partem notas; ~1 cifra falsa a cada 60 notas em material longo de uma nota só; arpejos graves deixados soando ainda geram notas extras | **Não corrigidos** — limites da análise de uma nota por vez, declarados na interface e em `MUSICAL_ENGINE_AND_INSTRUMENT_AUDIT.md` | — |

## Rodada 4 do Red Team (sobre `424cd6a`) — corrigido em `53e2410`

| ID | Sev. | Causa-raiz | Correção | Teste |
|---|---|---|---|---|
| R4-01 | P2 | Tetos por contagem (notas, tabs) não limitavam o **tamanho**: `lyrics`/`chords`/`rhythm`/`measures` de até 1 MB por tab, e sobrescrever os exemplos não contava → banco de 159 MB em 22 s | Teto de **bytes** (6 MB) para tudo que a conta demo guarda, verificado em tabs (inclusive exemplos), conversão, repertórios (criar/editar) e prática | RT-R4-01 |
| R4-02 | P3 | Registros de idempotência guardavam a resposta inteira para sempre | Validade de 24 h e no máximo 50 por conta | RT-R4-02 |
