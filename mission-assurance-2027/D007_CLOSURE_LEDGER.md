# Diretiva 007 — Ledger de fechamento (relatório técnico operacional)

Data: 2026-12-11 (America/Sao_Paulo). Autorização em vigor: AEGIS somente leitura; merge e sincronização **condicionados aos gates críticos**.

**Ambientes.**
- Testes, build e E2E: **container Linux em nuvem**.
- Windows nativo: **não executado** (não tenho shell PowerShell no seu Windows; a ponte do Claude Desktop me dá só um Linux isolado).
- Instrumento físico: não executado.

## 1. Estado inicial e final

| | Inicial | Final |
|---|---|---|
| Projeto | `C:\Users\pedro\OneDrive\Desktop\ontabs-app` | idem |
| Branch / HEAD | `recovery/core-remediation` @ `1350deb972b2` (sem upstream configurado) | **inalterado** (sem commit) |
| Remoto `origin/main` | `1948239b47be` (merge do PR #2) | **inalterado** (sem push) |
| Working tree | 111 entradas (modificadas + não rastreadas) | preservado; arquivos desta etapa gravados com conferência de hash (manifesto) |
| Entrega anterior da 007 (32 arquivos) | 31 idênticos ao original; 1 PNG recodificado (mesma imagem) | reconfirmado: os 31 seguem com os hashes registrados; o PNG fica registrado à parte |
| Inicializador de duplo clique | `INICIAR_ONTABS.bat` (não rastreado, seu) → **publicava o app na internet por padrão** | `.bat` **não alterado**; o script chamado passou a ser **local por padrão**. Modo público só por `INICIAR_ONTABS_PUBLICO.bat` (novo, com confirmação). **Verificação só por leitura**: a execução no Windows depende de você |

## 2. O que mudou nesta etapa

| Área | Mudança | Prova |
|---|---|---|
| **Acordes por áudio** (era 1/12) | croma com janela Hann; modelos de acorde que incluem a série harmônica; widget com janela de 8192 amostras para acordes (o afinador usa as 2048 mais recentes) | avaliação com dois geradores sintéticos independentes (`chord_recognition_BEFORE/AFTER.json`): **ajuste 47,5% → 74,2%; validação 100% → 100%** em 8192; em 2048 nenhuma variante passa de 30%, o que confirma o limite físico da janela curta. Variantes testadas e descartadas por regressão: compressão log/raiz, penalidade de simplicidade |
| **Play com áudio enviado** | o upload (`/api/media/audio/song_*`) era tratado como "sintético" e nunca tocava; agora toca, com a identidade do dono no pedido | **E2E**: "Tocando junto com o arquivo de áudio carregado." |
| **Selo "Validação Física 100%"** | virou "Verificação automática da tablatura", com as regras realmente verificadas | E2E |
| **Piano, bateria, sax** | painel "Toque do Seu Jeito" (só mudava rótulos; prometia transposição e grade de bateria), filtros e cartões da página inicial: **retirados** | E2E (nenhuma menção) |
| **Mapa de arranjo** | seções e relações fixas, iguais para toda música: **retirado da tela** | E2E |
| **Rodapé de afinação** | mostra a afinação real da tab | E2E (`E2 A2 D3 G3 B3 E4`; Drop D na rodada P1) |
| **Ouvinte Ativo** | falhas de microfone em português acionável; desconexão encerra a escuta com aviso; limites declarados na tela (posição, tempo, zumbido 50/60 Hz, R-005) | testes + E2E ("Nenhum microfone foi encontrado…") |
| **Síntese apresentada como gravação** | o mixer dizia "MULTI-TRACK ESTÚDIO" para síntese e até para o upload; agora a origem é real e o mixer fica indisponível com gravação; o Play diz "acompanhamento sintetizado" | E2E (`playClaimsStudioMultitrack: false`) |
| **Partitura (alphaTab)** | **defeito antigo**: a fonte Bravura não era encontrada no build e a partitura nunca era desenhada; e, mesmo desenhada, saía preto sobre fundo escuro. Fonte (SIL OFL, com a licença) servida de `public/font/`; fundo claro | Chrome: antes "Font not available", depois partitura legível (`e2e_closure/04_*`) |
| **Textos da página inicial** | FAQ de precisão ("oráculos independentes"), "visitante vê tablaturas reais", "inteligência de duas guitarras" corrigidos | E2E |
| **Segurança** | ver `ADVERSARIAL_TEST_REPORT.md` (RT-01 a RT-07) | `redTeamDirective007` (7/9 reprovam o código anterior) |

## 3. Testes por ambiente

| Ambiente | Comando | Resultado |
|---|---|---|
| Nuvem Linux | `npx tsc -b` | limpo |
| Nuvem Linux | `npx vitest run` | **536 aprovados, 1 pulado, 0 reprovados** |
| Nuvem Linux | `npx vite build` | OK |
| Nuvem Linux | `npx eslint src` | 0 erros |
| Nuvem Linux (Chrome) | E2E: fechamento 007, P1 007, 006, 005, MIDI | **5/5 exit 0** |
| Nuvem Linux (Chrome) | build de produção servido pelo backend com CSP | **0 violações de CSP** |
| Nuvem Linux | `npm audit --omit=dev` | **0 vulnerabilidades** em produção |
| **Windows nativo** | `scripts\validate_native_windows.ps1` (npm ci, tsc, vitest, build + baseline) | **NÃO EXECUTADO: requer você** |

## 4. Classificação das pendências

### BLOQUEANTES (impedem o merge)
| # | Item | Por que bloqueia | O que destrava |
|---|---|---|---|
| B-1 | **Validação nativa no Windows** não executada | exigida pela diretiva (§7) e pelo gate de merge; o React Router 7 exige Node 20+ e o `package-lock.json` mudou: só `npm ci` no Windows prova que instala e compila lá | você roda `powershell -ExecutionPolicy Bypass -File .\scripts\validate_native_windows.ps1` |
| B-2 | **Baseline de segurança do Windows** não coletado | exigido pela diretiva (§4) | o mesmo comando acima já roda o coletor somente leitura (Secure Boot, TPM e BitLocker pedem PowerShell como administrador) |

Fora isso, **não restam defeitos funcionais bloqueantes conhecidos**: toda funcionalidade anunciada e inexistente encontrada foi retirada da tela ou corrigida.

### EVOLUTIVAS (documentadas, não bloqueiam)
- Suporte real a piano, bateria e sopros (modelo, reprodução, prática). Hoje fora da interface.
- Mapa de arranjo real (seções e papéis medidos da música).
- Reconhecimento de acordes com dataset licenciado e anotado por humanos (BLOCKED: rede); posição corda/casa no Ouvinte; medição de tempo na prática guiada.
- Vite 8 e Vitest 5 (resolvem RT-02 de vez; hoje mitigado).
- Cookie `HttpOnly` / CSP com nonce (RT-06); ancoragem externa da trilha (RT-07).
- Fila de processamento com cancelamento e retomada; tela de exportação e exclusão de conta.
- Catálogo inicial (decisão HD-* sua) e R-005 com instrumento físico.
- AEGIS: AE-01 a AE-06 (outro sistema; nada foi alterado).

## 5. Gate de merge — resultado

| Gate crítico | Resultado |
|---|---|
| Segurança crítica ou alta do produto sem tratamento | **aprovado** (RT-01 e RT-04 corrigidos; RT-02 mitigado; nenhum crítico ou alto aberto no produto) |
| Funcionalidade essencial anunciada que não funciona | **aprovado** (corrigida ou retirada da tela) |
| Perda ou corrupção de dados | aprovado (nada apagado; hashes conferidos) |
| Build e testes essenciais | aprovado **na nuvem**; **não executado no Windows** |
| Divergência entre código validado e integrado | não se aplica (nada integrado) |
| Alterações do usuário em risco | aprovado (nenhuma sobrescrita; o `.bat` do usuário não foi alterado) |
| **Validação nativa no Windows** | **REPROVADO: não executada** |

**Decisão: merge e push NÃO realizados**, conforme o §9 da autorização ("se algum gate crítico falhar, NÃO realizar merge ou push"). Branch de origem: `recovery/core-remediation`. Destino previsto: `main`. SHAs: anterior `1350deb`, integrado —, remoto `1948239`, local `1350deb`. Observação técnica: o push direto deste ambiente já tinha sido recusado (HTTP 403) nas diretivas anteriores; quando os gates passarem, o caminho será conceder acesso de escrita ao repositório nesta sessão ou fazer o push pela sua máquina.

## 6. Riscos residuais

- O app com conta real **não deve** ser publicado pelo modo público enquanto RT-06 (token em `localStorage`) estiver aberto.
- O reconhecimento de acordes e a afinação foram medidos só com sinais sintéticos.
- O AEGIS tem dois achados altos (AE-01, AE-02) a corrigir antes de rodá-lo como administrador.
- Esta avaliação é minha e automatizada: **não é auditoria humana independente**.

## Errata (Diretiva Mestre, 14/12)

- **§4, "toda funcionalidade anunciada e inexistente foi retirada": não era verdade.** A missão seguinte achou outras:
  - "Inteligência de Duas Guitarras" na página inicial e no plano Pro;
  - o demonstrador de timbres apresentado como gravação de Getz/Gilberto, com ISRC;
  - metadado fonográfico inventado no Play;
  - botões que "convertiam" só o título.

  Ver `docs/engineering/evidence/ONTABS_MASTER_EVOLUTIONARY_CLOSURE/VERIFICATION_PASS.md`.
- **§6, "não publicar com RT-06 aberto":** a Diretiva Mestre (§9) tornou o túnel o padrão. O RT-06 continua aberto. Ele está atenuado pela CSP sem `'unsafe-inline'` e registrado como SEC-03 (DEFERRED, aprovação do CTO). O controle de cadastro (HD-10) também é decisão do CTO.
- **§3, "536 aprovados":** o número valia para a nuvem Linux. No Windows nativo, a suíte teve falhas de porta e de 413, explicadas e corrigidas na Diretiva Mestre.
