# D011 — Relatório do Red Team (consolidado)

**Quem revisou:** agente independente (não é o agente que implementou), com checkout próprio (`/home/claude/redteam`), backends próprios com bancos temporários e scripts de ataque próprios. Ele leu o código, executou os testes e atacou o sistema em execução, inclusive pelo navegador. O implementador não editou nenhum relatório; os originais estão em `red_team/` e os scripts de ataque e reprodução em `red_team/scripts/`.

**Resultado final:** **APROVADO** em `53e2410`, com P0 = 0, P1 = 0 e P2 aberto = 0. Ficam 7 achados P3, todos declarados.

## Rodadas

| Rodada | Commit revisado | Veredito | Bloqueios encontrados | Relatório |
|---|---|---|---|---|
| 1 | `c466164` | REPROVADO | F-01 baixo duplicado (P2), F-02 acordes viram notas inventadas (P2), F-03 tetos da demo contornáveis (P2) e mais 8 P3 | `red_team/RED_TEAM_REPORT_ROUND1_c466164.md` |
| 2 | `f400ea1` | REPROVADO | N-01 notas repetidas fundidas (P2), N-02 harmônicos no lugar de notas (P2), N-03 acordes "harmônicos" viram nota grave (P2) — regressões da correção anterior | `red_team/RED_TEAM_REPORT_ROUND2_f400ea1.md` |
| 3 | `ceeb1f2` | REPROVADO | R3-01: a conversão ignorava o teto de notas da demo (P2) | `red_team/RED_TEAM_REPORT_ROUND3_ceeb1f2.md` |
| 4 | `424cd6a` | REPROVADO | R4-01: campos grandes de tab sem teto de bytes (banco com 159 MB em 22 s) (P2) | `red_team/RED_TEAM_REPORT_ROUND4_424cd6a.md` |
| 5 | `53e2410` | **APROVADO** | — | `red_team/RED_TEAM_REPORT_ROUND5_53e2410.md` |

## O que resistiu desde a rodada 1

- **Autenticação:** testadas rotas protegidas, suas variações de caminho, HEAD e refresh. Também se confirmou que as APIs respondem 401 sem sessão e que `?next=` não permite redirecionamento aberto (8 variantes).
- **Sessão:** cookie HttpOnly e SameSite=Strict; o Bearer sem cookie é recusado; o CSRF e o Origin são exigidos; o logout invalida a sessão no servidor.
- **Isolamento da demo:** sem acesso a dados de outras contas (IDOR), sem escalada para admin (nem com o segredo de bootstrap) e sem exclusão de conta, troca de plano ou verificação de e-mail. O reset mexe só na demo e o conflito com conta real é tratado.
- **Dados fabricados:** tom e BPM pelo título, progressão inventada e letras falsas foram removidos de fato.

## Números finais (execução independente do Red Team em `53e2410`)

| Verificação | Resultado |
|---|---|
| `npx tsc -b` | exit 0 |
| `npx eslint src --quiet` | exit 0 |
| `npx vitest run` | 71 arquivos aprovados e 2 pulados; 675 testes aprovados e 14 pulados |
| Jornada `d011ProductJourney` | 25/25 |
| Cobertura de rotas | 34/34 |
| `ontabs-ops security` | 37/37 |
| Abuso da demo por todas as rotas de escrita | banco de 2,78 para 9,06 MB (a demo ocupa 5,89 MB, abaixo do teto de 6 MB); escritas de outros usuários com ~2,3× a latência de um backend limpo (antes da correção: ~55×) |
| Transcrição (matriz de 192 casos de notas repetidas) | 175 corretos e 0 com nota inventada (`c466164`: 152 corretos e 15 com nota inventada) |
| Melodias aleatórias (45 casos, 392 notas) | 0 notas inventadas |
| Desempenho | 5 min a 44,1 kHz em 3,6 s; 10 min a 48 kHz em 8,2 s |

## P3 abertos (dívida declarada)

| ID | Resumo | Onde está declarado |
|---|---|---|
| F-07 | A conta demo é compartilhada: um visitante pode sobrescrever os exemplos ou esgotar a cota dela; volta com `demo reset` | Este relatório e `AUTHENTICATION_AND_DEMO_ACCOUNT.md` |
| F-10 | `demo reset` sem `--port` não percebe um servidor rodando em porta diferente de 3001 | `AUTOMATION_AND_QA_GUIDE.md` |
| N-05 | Semicolcheias de 100 ms não são transcritas (a mensagem é honesta) | Conversor e `MUSICAL_ENGINE_AND_INSTRUMENT_AUDIT.md` |
| N-06 | A cifra lida do áudio às vezes erra a qualidade (Em → Bsus4) | Idem |
| R3-02 | Cliques ou metrônomo na gravação podem partir uma nota longa | Idem |
| R3-03 | ~1 cifra falsa a cada 60–110 notas em material longo de uma nota só | Idem |
| R3-04 | Arpejos graves deixados soando podem gerar notas extras; C6 é lido uma oitava abaixo | Idem |

O Red Team recomenda para a próxima diretiva:
- repor ou proteger automaticamente os exemplos e a cota da demo (F-07);
- usar um lock de banco no `demo reset` (F-10);
- fazer o ataque detectado pelos agudos exigir também mudança de altura ou de envelope (R3-02).

## O que o Red Team não cobriu

- Windows real e Quick Tunnel: a revisão dos scripts foi só estática.
- Áudio audível no alto-falante.
- Gravações reais (todo o áudio de teste foi sintetizado).
