# D011 — Aceitação final do produto

**Missão:** ONTABS-D011-PRODUCT-REALITY-RECOVERY
**Candidato de código:** `53e2410`, no branch `product/d011-reality-recovery`. Ele foi aprovado pelo Red Team independente na rodada 5.
**Base preservada:** `bf10366`.
**Commit de entrega:** o commit seguinte, que traz só documentos, evidências e o manifesto; o SHA final é o que aparece no topo do branch.

Nenhum push, merge ou deploy foi feito.

## Classificação: `PARTIAL_CLOSURE_WITH_BLOCKERS`

O produto foi observado funcionando no navegador real, contra o servidor real, com a conta demo, em todo o fluxo exigido. O Red Team aprovou o candidato depois de 5 rodadas.

A classificação não é `PRODUCT_CLOSURE_APPROVED` porque **dois portões exigem o Windows do usuário** e ainda não foram executados nesta versão:

1. Validação nativa no Windows, com o inicializador real.
2. QA pelo Quick Tunnel, com URLs diferentes.

A audição real do som no alto-falante também é uma verificação manual. Este documento não declara nenhum desses três itens como feito.

**O que falta para fechar:**
- Um duplo clique em `VALIDAR_ONTABS_WINDOWS.bat`. Ele agora roda a jornada do produto no build local (etapas 07b e 07c) e pelo túnel em dois ciclos com URLs diferentes (etapa 08), confere a conta demo (etapa 14) e usa sempre um banco temporário.
- Os 2 minutos de verificação manual do `AUTOMATION_AND_QA_GUIDE.md` §5.

Se tudo passar, a classificação muda para `PRODUCT_CLOSURE_APPROVED`. O merge continua dependendo da sua autorização explícita.

## Portões (§11 da diretiva)

| Portão | Critério | Situação | Evidência |
|---|---|---|---|
| Inventário do produto | Todas as rotas classificadas | **PASS** | `ROUTE_AND_FEATURE_INVENTORY.md`; 17 caminhos e o `*` cobertos, com teste que impede rota sem cobertura |
| Autenticação | Front e back verificados | **PASS** | AUTH-01..05; 302 e 401 no servidor; rotas 34/34; 5 rodadas de ataque sem bypass |
| Conta demo | Persistente e isolada | **PASS** (nuvem) | provisionamento `CREATED`/`RECONCILED`; tetos de contagem e de bytes; reset isolado; `restart_persistence.json` |
| Experiência de instrumento | Interfaces próprias por página | **PASS** | braço no Play e na tab; captura `05_page_play.png` × `baseline_bf10366/play_highway_padrao_antes.png` |
| MIDI | Só onde cabe | **PASS** | as pistas com teclas ficaram como "Modo Jogo" opcional; nenhuma outra página tem pistas (cobertura de rotas) |
| Áudio | Cadeia real verificada | **PASS (sinal)** / **PENDENTE (audição)** | RMS medido na saída do WebAudio: tocar, pausar, retomar, velocidade, loop e volume. A audição no alto-falante é manual, no Windows |
| Conversão | Fluxos suportados funcionando | **PASS**, com limites declarados | CONV-01..06 (guitarra, baixo, baixo com nota repetida, acordes batidos, Ré aberto, silêncio); 24 testes de transcrição; Red Team: 0 notas inventadas em 392 |
| Persistência | Sobrevive a refresh e reinício | **PASS** (nuvem) | PERSIST-01, SETLIST-01, `restart_persistence.json` |
| Operação local | Funciona sem o túnel | **PASS** (nuvem) | nenhum serviço externo no núcleo (`LOCAL_FIRST_ARCHITECTURE.md`) |
| QA pelo túnel | Funciona com URLs que mudam | **PENDENTE (Windows)** | etapa 08 do validador (jornada pela URL pública, 2 ciclos) |
| Automação | Fluxos reproduzíveis | **PASS** | `ontabs-ops` com `demo`, `e2e` e `full-qa`; `AUTOMATION_AND_QA_GUIDE.md` |
| E2E no navegador | Jornada completa real | **PASS (nuvem)** / **PENDENTE (Windows)** | 25/25 (`journey_cloud/`) |
| Segurança | Revisão independente | **PASS** | `RED_TEAM_REPORT.md`: rodada 5 APROVADO, com P0/P1/P2 = 0; passada adversarial 37/37 |
| Regressão | Suíte completa passa | **PASS** | tsc 0, eslint 0, vitest 675 aprovados (14 pulados), a11y sem violações sérias |
| Integridade de dados | Dados reais preservados | **PASS** | SHA-256 da cópia do banco real igual antes e depois; testes e E2E só em bancos temporários; o validador do Windows também usa banco temporário |
| Evidência | Reproduzível e atribuível | **PASS** | scripts versionados; JSON e capturas por execução; relatórios originais do Red Team |

## Matriz exigida pelo usuário (resumo; detalhes em `REAL_E2E_EVIDENCE.md`)

| Funcionalidade | O que não basta | O que comprova | Situação |
|---|---|---|---|
| Login | Tela renderizada | Sessão HttpOnly + 401/403 no backend | VERIFIED (nuvem) |
| Tablatura | Página aberta | Corda e casa reais, clique identifica, edição persiste | VERIFIED (nuvem) |
| Acordes | Diagrama exibido | Identificados (notas e áudio), editados, persistidos | VERIFIED (nuvem) |
| Playback | Botão muda de estado | Sinal de áudio medido e sincronia braço × tab | VERIFIED: sinal; audição manual pendente |
| Conversão | Upload aceito | Notas e cifras corretas, editáveis, sem nada inventado | VERIFIED (nuvem), com limites declarados |
| Salvar | Mensagem de sucesso | Dados de volta após refresh e reinício | VERIFIED (nuvem) |
| Demo | Cadastro manual | Criada sozinha a cada inicialização, isolada e limitada | VERIFIED (nuvem); pelo túnel: pendente |

## Limites e dívida declarados (não escondidos)

- A transcrição é de uma nota por vez: acordes viram cifras, não notas por corda. Semicolcheias de 100 ms não são transcritas. Ruídos de clique podem partir notas. Há ~1 cifra falsa a cada 60–110 notas em material longo. Arpejos graves deixados soando podem gerar notas extras. Todos os testes usaram áudio sintético.
- A conta demo é compartilhada: um visitante pode bagunçar os exemplos ou esgotar a cota (volta com `demo reset`). O `demo reset` não detecta servidor em outra porta sem `--port`.
- Não foram auditados nesta diretiva:
  - Ouvinte Ativo (microfone);
  - Equalizador;
  - Mixer de stems do Play;
  - importação por link e conectores;
  - exportação PDF/JSON;
  - metrônomo.

## Recomendação de integração

1. Rodar `VALIDAR_ONTABS_WINDOWS.bat` e conferir o resumo.
2. Fazer a verificação manual de 2 minutos.
3. Se tudo passar, **recomendo integrar `product/d011-reality-recovery`**, que contém `bf10366` e as correções da D011, no lugar da integração de `bf10366` sozinho. O `INTEGRAR_NA_MAIN.bat` preparado na D010 **não deve ser usado**: ele envia só `bf10366`.

Push e merge só acontecem com sua autorização explícita.
