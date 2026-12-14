# OnTabs — Registro de requisitos multicamadas (Adendo 100%)

Regra: **R = B × V × I × D**. Requisito fechado só com as quatro dimensões VERIFIED. UNKNOWN não conta.
- **B (BUILD):** implementação real.
- **V (VERIFY):** testes e validação.
- **I (INTEGRATION):** integração comprovada com as camadas afetadas.
- **D (DELIVER):** operação no Windows real, documentação, Git e merge.

Legenda: `V✓` VERIFIED · `V☁` verificado só na nuvem Linux (não vale como Windows nativo) · `IMPL` IMPLEMENTED ·
`BLK` BLOCKED · `DEF` DEFERRED (exige aprovação do CTO) · `HD` decisão do CTO · `N/A` não se aplica.

Fonte do escopo:
- diretivas 004–007 e Mestre;
- inventário funcional da D007 (`mission-assurance-2027/D007_FUNCTIONAL_INVENTORY.md`);
- as 38 rotas de `src/server/routes.ts`;
- as 9 telas de `src/App.tsx`;
- os defeitos encontrados nesta missão.

Dimensão **D**: enquanto a validação nativa, o túnel externo e o merge não acontecerem, nenhum requisito tem D = VERIFIED.
Por isso **nenhum requisito está fechado hoje**. A tabela mostra o quanto cada um avançou em B, V e I.

## 01 Produto e requisitos

| ID | Requisito | B | V | I | D | Evidência / teste | Observação |
|---|---|---|---|---|---|---|---|
| PRD-01 | A interface não anuncia recurso inexistente ou parcial como completo | V✓ | parcial | V☁ | BLK | `productClaims.test.ts`: **lista de proibições conhecidas** (17 expressões) + código morto; verificação separada (V-01, V-02, V-08) | a lista impede a volta do que foi achado; não prova ausência de outras promessas. Revisão humana: SEC-07 |
| PRD-02 | Áudio sintetizado e metadados nunca apresentados como gravação real | V✓ | V☁ | V☁ | BLK | `audioSourcePill.test.ts`, E2E, productClaims | Play, mixer, demonstrador, demos e metadado fonográfico (V-01) |
| PRD-03 | Limites de plano anunciados = limites aplicados | parcial | V☁ (análises) | V☁ | HD | análises/mês: reinício mensal, trial = Pro (60), depois do trial = Gratuito (5) — V-04; **músicas salvas: anunciado e NÃO aplicado** | **HD-07**: aplicar o limite de músicas ou mudar o anúncio (mexe em cobrança) |
| PRD-04 | Plano pago não é concedido sem pagamento | V✓ | V☁ (serverIntegration: Pro → 402) | V☁ | BLK | `/api/plans/select` responde 402 `PAYMENT_GATEWAY_NOT_CONFIGURED`; só o trial de 7 dias e o gratuito funcionam | **HD-08**: integrar cobrança é publicação comercial (decisão do CTO) |
| PRD-05 | Catálogo inicial e direitos (HD-F1/F2/F3/NC) | — | — | — | HD | `mission-assurance-2027/CATALOG_DECISION_REPORT_HD.md` | pendente desde a D006 |

## 02 Arquitetura

| ID | Requisito | B | V | I | D | Evidência | Observação |
|---|---|---|---|---|---|---|---|
| ARQ-01 | Um só processo (3001) serve API e build; o Vite não é publicado | V✓ | V☁ | V☁ | BLK | RT-01 (teste), E2E contra o backend | — |
| ARQ-02 | Código morto identificado | V✓ | V☁ | N/A | BLK | productClaims: `ArrangementMapViewer`, `MultiInstrumentAdapter` | apagar exige permissão de exclusão; mantidos e registrados |
| ARQ-03 | Separação neural (HDemucs) | IMPL | V☁ (com modelo local) | **não integrada** | — | `stemSeparation.ts`: nenhuma rota ou tela chama | o produto não oferece separação de gravação; a interface não promete mais (PRD-01) |
| ARQ-04 | Dependências sem vulnerabilidade de produção | V✓ | V☁ (`npm audit --omit=dev` = 0) | — | BLK | D007 RT-04 | dev: 2 críticas e 1 alta (RT-02, não expostas) |

## 03 Frontend e UX

| ID | Requisito | B | V | I | D | Evidência | Observação |
|---|---|---|---|---|---|---|---|
| UX-01 | Sem rolagem horizontal nem controle cortado em 360/768/1280 px (10 telas) | V✓ | V☁ | V☁ | BLK | `scripts/audit/responsiveA11yAudit.ts` → 0/0/0 | antes: menu vazando, barra da partitura cortada |
| UX-02 | WCAG 2.1 A/AA sem violação séria/crítica (axe-core) | V✓ | V☁ | V☁ | BLK | idem: 0 | antes: 220 de contraste, 3 rótulos, 6 nomes, 2 regiões |
| UX-03 | Alvo de toque ≥ 24 px no celular | V✓ | V☁ | V☁ | BLK | idem: 0 | antes: até 13 por tela |
| API-05 | Conversão sem conteúdo é recusada sem consumir cota | V✓ | V☁ | V☁ | BLK | V-02 | — |
| API-06 | Login não revela conta suspensa sem a senha | V✓ | V☁ (M-17) | — | BLK | V-09 | o cadastro ainda revela e-mail existente (409), com limite de 20/h por IP: risco aceito, documentado |
| UX-04 | Componentes com classes Tailwind sem Tailwind no projeto | V✓ | V☁ | V☁ | BLK | `src/styles/utilities-subset.css` (gerado), captura do celular | antes: partitura e demonstrador sem estilo em todas as telas |
| UX-05 | Mensagens de erro em português para rede, 413, 502, 503 | V✓ | V☁ | V☁ | BLK | M-12; E2E de upload | — |
| UX-06 | Cadastro: regra da senha coerente com o servidor (8) | V✓ | V☁ | — | BLK | revisão; RegisterPage | antes: a tela dizia 6 |
| UX-07 | Leitor de tela real (NVDA) e navegação só por teclado | — | — | — | **BLK** | precisa de pessoa e do Windows | axe não substitui teste humano |

## 04 Backend e APIs

| ID | Requisito | B | V | I | D | Evidência | Observação |
|---|---|---|---|---|---|---|---|
| API-01 | Autenticação, autorização e titularidade em todas as rotas de recurso | V✓ | V☁ | V☁ | BLK | adversarial 33/33; suítes 005/006/admin | resultado da verificação separada: ver VERIFICATION_PASS.md |
| API-02 | Limite de corpo por rota, resposta 413 sem RST | V✓ | V☁ | V☁ | BLK | M-01, M-01b, M-02, SIZE-01/02 | Windows nativo pendente |
| API-03 | Erros 500 sem detalhes internos | V✓ | revisão | — | BLK | `server.ts` | sem gatilho reproduzível |
| API-04 | Corpo UTF-8 íntegro | V✓ | V☁ | — | BLK | M-03 | — |

## 05 Motores musicais

| ID | Requisito | B | V | I | D | Evidência | Observação |
|---|---|---|---|---|---|---|---|
| MUS-01 | Conversão áudio → tab: escopo declarado = heurística de altura monofônica, sem transcrição polifônica | V✓ | V☁ (sintético) | V☁ (E2E upload → tab → Play) | BLK | FAQ e Converter dizem "estimativa" | capacidade parcial **declarada como parcial**; escopo fechado como "estimativa" |
| MUS-02 | Reconhecimento de acordes | V✓ | sintético: 74,2 % / 100 % | V☁ | **BLK** | `scripts/r005/evaluateRecordings.mts` pronto | **precisa das suas gravações (R-005 §7)** para validação representativa |
| MUS-03 | Afinador (nota, oitava, cents) | V✓ | sintético ±0,2 cents | V☁ (erro sem microfone) | **BLK** | idem | R-005 físico |
| MUS-04 | Timing na prática guiada | não medido, declarado | — | — | DEF | `timingStatus = NOT_EVALUATED` | evolução; a interface não promete |
| MUS-05 | Partitura (alphaTab) desenhada sob a CSP | V✓ | V☁ (861–912 elementos) | V☁ | BLK | E2E | — |
| MUS-06 | Play com o áudio enviado | V✓ | V☁ (9,5 e 29,8 MB) | V☁ | BLK | E2E + upload | — |

## 06 Dados e integridade

| ID | Requisito | B | V | I | D | Evidência | Observação |
|---|---|---|---|---|---|---|---|
| DAT-01 | Upload até 30 MB gravado íntegro (bytes idênticos) | V✓ | V☁ | V☁ | BLK | `uploadLimitsE2E.ts` (31 247 564 = 31 247 564) | — |
| DAT-02 | Exclusão de música e de conta apagam registros e arquivos | V✓ | V☁ (M-14) | V☁ | BLK | bffDirective006, M-14 | áudio órfão de exclusões **anteriores** à correção: listado por `orphanAudioReport.mts`, não apagado (**HD-11**) |
| DAT-05 | Conteúdo do visitante vai para a conta no cadastro/login | V✓ | V☁ (M-16) | V☁ | BLK | V-07 | — |
| DAT-06 | Tab importada vira música da biblioteca e abre no Play | V✓ | V☁ (M-18) | V☁ | BLK | V-06 | — |
| DAT-07 | Afinação gravada = afinação do instrumento | V✓ | V☁ (M-15) | — | BLK | V-05 | — |
| DAT-03 | Trilha de auditoria encadeada | V✓ | V☁ | — | BLK | `verifyAuditChain` | ancoragem externa: RT-07 (DEF) |
| DAT-04 | Backup e recuperação dos dados locais (`data/`, `uploads/`) | parcial | — | — | **HD** | `ONTABS_2027_PERSISTENCE_AND_RECOVERY_REPORT.md` | sem rotina automática de backup; **HD-09** |

## 07 Integrações

| ID | Requisito | B | V | I | D | Evidência | Observação |
|---|---|---|---|---|---|---|---|
| INT-01 | Frontend ↔ BFF ↔ motores no fluxo upload → tab → Play | V✓ | V☁ | V☁ | BLK | E2E | — |
| INT-02 | Links YouTube/Spotify: só metadados; não baixa áudio | V✓ | V☁ (SSRF bloqueado) | — | BLK | serverIntegration | — |

## 08 Segurança

| ID | Requisito | B | V | I | D | Evidência | Observação |
|---|---|---|---|---|---|---|---|
| SEC-01 | XSS: CSP sem `'unsafe-inline'` em `script-src` | V✓ | V☁ (M-04; o próprio axe foi bloqueado) | V☁ | BLK | — | — |
| SEC-02 | Código-fonte não exposto (`.map`) | V✓ | V☁ | V☁ | BLK | M-05, INFO-01 | — |
| SEC-03 | Sessão: token em `localStorage` (RT-06) | — | — | — | **DEF** | atenuado por SEC-01 | correção = cookie HttpOnly + CSRF: mudança de contrato; **aprovação do CTO** |
| SEC-04 | Controle de quem cria conta pelo túnel | V✓ | V☁ (M-13) | V☁ | BLK | `ontabs.config.local.example` | **HD-10**: o padrão continua "aberto"; recomendo `invite` |
| SEC-05 | Abuso de memória por uploads simultâneos | V✓ | V☁ (M-11) | V☁ | BLK | 503 + Retry-After, máx. 2 | — |
| SEC-06 | Atribuição de IP atrás do túnel | V✓ | V☁ | **BLK** | BLK | RT-05 | com o Cloudflare real: pendente |
| SEC-07 | Auditoria humana independente | — | — | — | **HD** | — | a verificação desta missão é automatizada |

## 09 Performance e recursos

| ID | Requisito | B | V | I | D | Evidência | Observação |
|---|---|---|---|---|---|---|---|
| PRF-01 | Upload de 30 MB: tempo e memória medidos | V✓ | V☁ (7,8 s; +204 MB RSS) | — | BLK | `upload_limits_report.json` | decodificação única (antes +223 MB) |
| PRF-02 | Desempenho no hardware do usuário | — | — | — | **BLK** | precisa do Windows | — |

## 10 Qualidade e testes

| ID | Requisito | B | V | I | D | Evidência | Observação |
|---|---|---|---|---|---|---|---|
| QA-01 | Suíte sem falha, sem pulado inexplicado, sem instabilidade escondida | V✓ | V☁ (570/0/1, 2 rodadas) | — | **BLK** | `cloud_linux/vitest_run*.txt` | o pulado é o HDemucs (precisa do modelo) |
| QA-02 | Regressões reprovam o código anterior | V✓ | V☁ | — | BLK | `regressions_against_OLD_code.txt` | — |
| QA-03 | Testes falsamente positivos revisados | V✓ | V☁ (verificação separada; V-12 corrigido) | — | BLK | VERIFICATION_PASS.md | automatizada, não humana |

## 11 Windows e compatibilidade · 12 Operação remota · 15 Entrega

| ID | Requisito | B | V | I | D | Observação |
|---|---|---|---|---|---|---|
| WIN-01 | `npm ci`, `tsc`, lint, vitest ×2, build no Windows | V✓ | **BLK** | **BLK** | **BLK** | `VALIDAR_ONTABS_WINDOWS.bat` |
| WIN-02 | PowerShell 5.1 lê os scripts (BOM UTF-8) | V✓ | V☁ (bytes) | **BLK** | BLK | idem |
| OPS-01 | Duplo clique → build → backend → health → túnel → URL | V✓ | **BLK** | **BLK** | BLK | etapa 08 (3 ciclos) |
| OPS-02 | Túnel testado de um cliente externo | IMPL | **BLK** | **BLK** | BLK | `adversarialPassMaster.mts <URL pública>` |
| OPS-03 | Encerramento sem órfãos (Q, Ctrl+C, fechar janela) | V✓ | **BLK** | **BLK** | BLK | etapas 10–11 (Job Object) |
| OPS-04 | Porta 3001 ocupada → recusa clara | V✓ | **BLK** | **BLK** | BLK | etapa 09 |
| DEL-01 | Commit e push por manifesto revisado, sem force | V✓ | **BLK** | — | **BLK** | `ENTREGAR_ONTABS_GIT.bat` |
| DEL-02 | Merge em `main` + validação pós-merge | — | — | — | **HD/BLK** | Human Gate |

## 13 Observabilidade · 14 Governança

| ID | Requisito | B | V | I | D | Observação |
|---|---|---|---|---|---|---|
| OBS-01 | Logs por sessão do inicializador + `summary.json` | V✓ | **BLK** | **BLK** | BLK | `%TEMP%\ontabs-startup\<data>` |
| OBS-02 | Evidências com SHA-256 | V✓ | V✓ | — | BLK | manifestos por diretiva |
| GOV-01 | Alterações do usuário preservadas | V✓ | V✓ (hash antes e depois de cada gravação) | — | — | — |
| GOV-02 | Nada sensível no commit (baseline do Windows, AEGIS) | V✓ | V✓ (manifesto revisado) | — | BLK | — |

## Decisões do CTO (não podem ser declaradas concluídas por mim)

| ID | Decisão | Recomendação |
|---|---|---|
| HD-07 | Limite de músicas salvas por plano: aplicar ou mudar o anúncio | Mudar o anúncio até existir cobrança real |
| HD-08 | Cobrança real (Stripe/Pix) para os planos pagos | Hoje o servidor recusa com 402 e a tela informa; decidir quando publicar |
| HD-09 | Backup automático de `data/` e `uploads/` | Cópia diária para outra pasta ou disco |
| HD-10 | Cadastro aberto pelo túnel | `ONTABS_REGISTRATION_MODE=invite` |
| HD-11 | Áudio órfão de exclusões antigas (`orphanAudioReport.mts`) | Revisar a lista e apagar |
| SEC-03 | Sessão em cookie HttpOnly | Aprovar como próxima entrega (mudança de contrato) |
| SEC-07 | Auditoria humana independente | Antes de qualquer uso com usuários reais |
| HD-F* | Catálogo inicial (D006) | ver relatório HD |
| DEL-02 | Merge em `main` | depois de WIN/OPS/DEL-01 verdes |
