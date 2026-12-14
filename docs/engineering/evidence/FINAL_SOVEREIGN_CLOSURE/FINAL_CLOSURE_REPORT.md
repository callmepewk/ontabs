# OnTabs — relatório final de fechamento

**Missão:** FINAL-SOVEREIGN-CLOSURE-AND-AUTOMATION · **Data:** 14/12/2026.
**Executor:** Claude, automatizado. Não é auditoria humana independente.

## Classificação final: **`PARTIAL_CLOSURE_WITH_BLOCKERS`**

**O que essa classificação significa:**
- Não há P0 nem P1 técnico em aberto.
- Não resta trabalho técnico que eu consiga executar.
- Os bloqueios são **externos**: `BLOCKED_EXTERNAL_VALIDATION` (o Windows real, a internet real e o instrumento físico).
- Há também **decisões suas**: `PENDING_HUMAN_GATE`.

**Por que não `INTEGRAL_CLOSURE_WITH_EXTERNAL_VALIDATION_PENDING`:** além da validação externa, ficam abertas decisões que afetam requisitos obrigatórios:
- Uma promessa comercial está no ar sem ser aplicada (HD-07, limite de músicas por plano).
- A liberação de segurança para usuários reais depende da sessão HttpOnly (RT-06) e do modo de cadastro (HD-10).
- A única validação nativa executada no Windows (11/12) reprovou. Todas as causas foram corrigidas, mas a correção **ainda não foi provada no Windows**.

## Percentual (método explícito)

`compute_closure_percentage.py` classifica 50 requisitos por peso:
- **3:** segurança, dados ou legal;
- **2:** funcional central ou operacional;
- **1:** demais.

Denominador: **105 pontos de peso**.

| Estado | Peso | % |
|---|---|---|
| **Verificado no ambiente alvo** (B×V×I×D completo) | 0 | **0,0 %** |
| Engenharia completa e verificada em CLOUD_LINUX, aguardando só o ambiente alvo | 65 | 61,9 % |
| Depende de decisão do CTO | 20 | 19,0 % |
| Depende de execução externa ou física | 20 | 19,0 % |

O número que conta para "fechamento integral" é o primeiro: **0 %**, até a homologação. Os 61,9 % medem a engenharia pronta para ser homologada, não o fechamento.

## Estado inicial → final

| | Início desta missão | Fim |
|---|---|---|
| Achados V-01 a V-17 | corrigidos na nuvem, sem registro final | registro com estado por item (`FINAL_FINDINGS_REGISTER.md`) |
| Inicializador | túnel ausente ou falhando derrubava o app local | estágios separados; o app local sempre sobe; reaproveita ou encerra só o próprio OnTabs |
| Verificações automáticas | escreviam no banco e nos uploads **reais** (F-01) | banco e uploads temporários; banco real intocado (md5 igual) |
| Backup e restauração | inexistente | WF-06/07, restauração isolada provada, corrupção detectada |
| Automação | scripts soltos | CLI única com 9 workflows, códigos de saída, timeouts e evidência; 14 testes |
| Skills | — | 7 skills versionadas em `skills/` (copiar para `.claude\skills` para ativação automática), testadas contra referências reais |
| Homologação | várias instruções espalhadas | **um procedimento** (`WINDOWS_E2E_HOMOLOGATION.md`) |

## Testes por ambiente

| Ambiente | Executado | Resultado |
|---|---|---|
| CLOUD_LINUX | tsc, ESLint (repositório inteiro), vitest ×2, build, E2E, a11y (30 combinações), security 33/33, backup e restauração, test-affected | tudo aprovado; vitest **584 aprovados, 0 reprovados, 1 pulado** (HDemucs sem o modelo; no seu Windows ele rodou e passou em 11/12) |
| WINDOWS_LOCAL | **não executado depois das correções** | 11/12: 527 aprovados, **2 reprovados** e 8 pulados (causas corrigidas) |
| BROWSER_E2E | Chrome na nuvem | aprovado |
| EXTERNAL_QUICK_TUNNEL | não executado | BLOCKED: Passos 1 e 2 da homologação |
| PHYSICAL_INSTRUMENT | não executado | BLOCKED: Passo 4 (R-005) |

## Riscos residuais
- **RT-06:** sessão em `localStorage` (DEFERRED); bloqueia a exposição a usuários reais.
- **Cadastro aberto** pelo túnel enquanto HD-10 não for decidido.
- **Node 26** no seu Windows, contra Node 22 na nuvem.
- **Dependências de desenvolvimento vulneráveis** (RT-02): não expostas.
- **AEGIS AE-01/AE-02** abertos em outro sistema.
- **Reconhecimento de acordes:** só medido com áudio sintético.

## Ações que dependem do CTO (pacote único)
1. Homologação: `WINDOWS_E2E_HOMOLOGATION.md`, Passos 1 e 2. Depois, a entrega (Passo 3).
2. Decisões:

   | ID | Decisão |
   |---|---|
   | HD-07 | limite de músicas por plano: aplicar ou mudar o anúncio |
   | HD-10 | modo de cadastro |
   | RT-06 | aprovar a migração completa para cookie HttpOnly antes de usuários reais |
   | HD-09 | backup agendado e destino fora do OneDrive |
   | HD-11 | áudio órfão antigo (`orphanAudioReport.mts` lista) |
   | HD-F* | catálogo |
   | SEC-07 | auditoria humana |
   | DEL-02 | merge |
3. Gravações R-005 (Passo 4), quando quiser provar a parte musical com instrumento real.

Com o Passo 1 e o Passo 2 aprovados e as decisões HD-07, HD-10 e RT-06 tomadas, a reclassificação para `INTEGRAL_CLOSURE_WITH_EXTERNAL_VALIDATION_PENDING` (pendente só o R-005) ou `INTEGRAL_CLOSURE_VERIFIED` passa a ser possível, **sem nova auditoria ampla**.

## Hashes
`DELIVERY_MANIFEST.md`: 26 arquivos críticos com SHA-256. As evidências brutas estão em `raw_cloud_linux/`.
