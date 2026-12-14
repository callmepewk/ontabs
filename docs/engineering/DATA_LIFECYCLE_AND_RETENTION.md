# Ciclo de vida dos dados pessoais e retenção — OnTabs (rascunho técnico, Diretiva 006 §4)

> Este documento descreve **o que o software faz hoje**, medido por testes. Não é parecer jurídico nem declaração de conformidade com a LGPD. Prazos, bases legais e textos ao titular dependem de decisão do controlador e de revisão jurídica. As decisões em aberto estão marcadas **[DECISÃO]**.

## 1. Inventário: o que é guardado e onde

Armazenamento: um único arquivo JSON (`data/ontabs-store.json`) e arquivos de mídia em `uploads/`. Não há banco de dados externo, Firebase ou nuvem nesta versão local.

| Dado | Onde | Conteúdo pessoal | Retenção atual | Removido na exclusão de conta |
|---|---|---|---|---|
| Conta (`users`) | store | e-mail, nome, hash scrypt + sal da senha, papel, plano, datas, `emailVerifiedAt` | até a exclusão | ✔ |
| Sessões (`sessions`) | store | id do usuário; **token guardado como SHA-256** desde a 006 | 30 dias (TTL verificado na leitura) | ✔ (todas) |
| Verificação de e-mail | store | id + hash do token | 24 h; uso único | ✔ |
| Músicas enviadas (`songs`) | store | título, artista, metadados do usuário | até o usuário apagar ou excluir a conta | ✔ |
| Áudio enviado | `uploads/audio/<songId>.<ext>` | gravação privada do usuário | igual à música | ✔ (arquivo apagado do disco; teste confere) |
| Tablaturas (`tablatures`) | store | conteúdo criado ou importado | idem | ✔ (inclusive as vinculadas às músicas apagadas) |
| Setlists, prática | store | repertório e notas de ensaio, desempenho | idem | ✔ |
| Registros de idempotência | store | resposta de conversão por usuário | **sem expiração** | ✔ |
| Uso gratuito de visitante (`visitorUsage`) | store | id aleatório do navegador + data | **sem expiração** | — (não há conta) |
| Conteúdo de visitante (músicas/tabs com `vis_…`) | store + uploads | o que o visitante enviou | **sem expiração** | — |
| Trilha de auditoria (`auditLog`) | store | **somente ids** (ator, alvo), ação, de/para, IP, data; encadeada por hash | **mantida após a exclusão** (ver §3) | ✘ por desenho |
| Backup `.corrupt.<ts>` | `data/` | cópia integral do store | criado só se o store estiver ilegível; **sem expiração** | ✘ (ver §4) |
| Logs do servidor (console) | saída padrão | mensagens de erro; sem e-mail ou senha nos pontos auditados | dependem de quem opera | — |

## 2. Fluxos implementados (com evidência)

| Direito / fluxo | Rota | Proteções | Teste |
|---|---|---|---|
| Acesso e portabilidade | `GET /api/account/export` | autenticado; nunca inclui hash nem sal | `bffDirective006` (LGPD) + E2E |
| Eliminação | `POST /api/account/delete` | senha atual + frase de confirmação; 10 tentativas por 15 min; o único owner é bloqueado (409) | `bffDirective006` + E2E |
| Revogação de sessões | `POST /api/auth/logout-all`; também automática ao excluir a conta e ao rebaixar papel | — | `bffDirective006` |
| Verificação de e-mail | `POST /api/auth/email/request-verification`, `POST /api/auth/email/verify` | token de 256 bits, uso único, 24 h, guardado em hash | `bffDirective006` |

O teste de exclusão confere que:
- os dois tokens (o do cadastro e o do login) deixam de valer;
- a senha não entra mais;
- o áudio deixa de ser servido (404) e o arquivo some de `uploads/audio`;
- a pasta isolada do usuário não existe;
- o store **fora da trilha** não contém mais o id, e o store inteiro não contém o e-mail;
- o e-mail pode ser cadastrado de novo sem herdar nada.

## 3. Registros mantidos de propósito

- **Trilha de auditoria:** guarda o id pseudônimo, a ação e as contagens do que foi apagado (`ACCOUNT_DELETED`). Serve para provar que a exclusão ocorreu e para rastrear operações privilegiadas. Não guarda e-mail (teste: nenhuma entrada contém `@`). **[DECISÃO]** prazo de retenção da trilha e base legal (por exemplo, exercício regular de direitos ou segurança).
- **IP na trilha:** é dado pessoal. **[DECISÃO]** manter, truncar ou expirar.

## 4. Limitações conhecidas (não resolvidas)

1. **Sem expiração automática** para dados de visitante, idempotência e sessões já vencidas (estas não autenticam, mas ficam no arquivo). Falta um processo de expurgo periódico. **[DECISÃO]** prazos, por exemplo: visitante 30 dias, idempotência 24 h.
2. **Backups `.corrupt`** e cópias do store feitas fora do app (OneDrive, git, cópias manuais) **não são alcançados** pela exclusão. O repositório do usuário está dentro do OneDrive: a sincronização pode manter versões antigas do `ontabs-store.json`.
3. **Entrega de e-mail não configurada.** Sem provedor (que exige contrato e custo, sob o Human Gate), o token só aparece com `ONTABS_DEV_RETURN_VERIFICATION_TOKEN=1` (desenvolvimento). Em produção, a verificação fica pendente e nenhum privilégio dependente é concedido.
4. **Instância única.** O store é um arquivo e os limites de taxa ficam em memória. Com várias instâncias, cada uma teria contadores próprios e o arquivo sofreria escrita concorrente. Ver o ledger da 006, §3.6.
5. **Visitante:** o `X-Visitor-Id` é um segredo de portador (128 bits gerados no navegador). Quem obtém o id age como aquele visitante. Corrigir isso exige uma identidade de visitante emitida e assinada pelo servidor, o que está planejado e não foi implementado.
6. Não há tela no frontend para exportar ou excluir a conta; só a API e testes. **[DECISÃO]** de produto e texto ao titular.
