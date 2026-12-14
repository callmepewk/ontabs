# Diretiva 006 — Ledger de execução

Data: 2026-12-11 (America/Sao_Paulo). Branch `recovery/core-remediation`, HEAD `1350deb` (inalterado). **Nenhum commit, push ou merge.**

**Ambientes.**
- Todos os testes, builds e E2E abaixo rodaram no **container Linux em nuvem** (cópia do seu repositório).
- **Nada foi executado no Windows nativo.**
- A gravação dos arquivos na sua pasta foi feita pela ponte do Claude Desktop, com conferência de SHA-256 e de data de modificação.

## 1. Reconciliação de estado (§1)

| Estado | Verificação | Resultado |
|---|---|---|
| Repositório local (seu PC) | branch, HEAD, árvore de trabalho | `recovery/core-remediation` @ `1350deb`; 31 rastreados modificados, 63 não rastreados (preservados) |
| Remoto GitHub | `origin/main` | `1948239b47be`; a branch local está 9 commits à frente; o push continua bloqueado no ambiente (403) |
| Cópia em nuvem × seu PC (antes da 006) | SHA-256 de 234 arquivos (`src`, `scripts`, `data/music-library`, `mission-assurance-2027`, `.gitignore`, `vite.config.ts`) | **233 idênticos, 1 diferente:** `ONTABS_2027_UI_INTERACTION_COVERAGE.json`, que é saída do seu script `verifyUiRoutesE2E.ts`. Prevaleceu a versão do seu PC, copiada para a nuvem antes de qualquer mudança |
| Estado relatado (ledger 005) × código | releitura da tabela de achados e das saídas originais do auditor | Divergência de contagem: ver §2 |

A linha de base (SHA-256 truncado em 16 hex de cada um dos 234 arquivos) está em `docs/engineering/evidence/2026-12-11_directive006/baseline_sha256_before_006.txt`. Os hashes finais estão no §9.

## 2. Reconciliação da contagem da auditoria (§2)

**O que o ledger 005 dizia:** "falharam (14), corrigidas", com a tabela listando A1–A14 e uma linha "Design" à parte, e um resumo informal "14 achados, 11+ corrigidos, 3 abertos".

**O que as saídas originais mostram** (`independent_audit/audit-output.txt`, `followup-output.txt`, `memdos-output.txt`):
- 14 achados numerados (A1–A14) **mais 1 questão de desenho** (owner rebaixa owner, linha 2.12), num total de 15 itens;
- a 005 corrigiu **12** (A1–A9, A11–A13);
- ficaram abertos **2 achados (A10, A14) e a questão de desenho**.

"11 corrigidos" estava errado. "3 abertos" estava certo só contando a questão de desenho.

Outra lacuna: dos 12 corrigidos, **A7, A9 e A11 não tinham teste de regressão dedicado**. Isso foi fechado nesta diretiva.

| ID | Sev. | Implementação vulnerável | Reprodução original (auditoria) | Correção | Teste de regressão | Prova "reprova antes / passa agora" | Status |
|---|---|---|---|---|---|---|---|
| A1 | Alta | cota anônima só pelo `X-Visitor-Id` | 4.20: 5×200 sem id | teto por IP (005) | `bffAdversarial005` A1 | reprova em HEAD 1350deb: `[200,200]≠[429,429]` | **VERIFICADO** |
| A2 | Média | limite do bootstrap por `X-Visitor-Id` | 2.15: 15×401 sem 429 | chave por IP (005) | A2 | reprova: sem 429 | **VERIFICADO** |
| A3 | Média | M2M resolvido por e-mail cadastrável | 2.18–2.20 | só `ONTABS_M2M_USER_ID` (005) | A3 | reprova: `200≠401` | **VERIFICADO** |
| A4 | Média | owner por `ONTABS_ADMIN_EMAILS` sem verificar e-mail | 2.21 | 005: só no primeiro uso; **006: só depois de verificar o e-mail** | A4 + 006 "e-mail de ONTABS_ADMIN_EMAILS…" | reprova: `'owner'≠'user'` | **VERIFICADO** |
| A5 | Média | corpo de 10 MB lido em memória | F7/MEM: RSS 96→703 MB | 413 por Content-Length (005) | A5 | reprova: `401≠413` | **VERIFICADO** (pico de RSS não remedido na 006) |
| A6 | Média | conta suspensa autentica | 2.22–2.23 | 403 + token inválido (005) | A6 | reprova: `200≠401` | **VERIFICADO** |
| A7 | Média | terceiros bloqueiam o login da vítima | 5.4–5.5 | balde (conta, IP) + teto global (005) | **novo** 006 A7 (atacante e vítima em IPs distintos, via proxy confiável) | reprova em HEAD: o atacante nunca é freado | **VERIFICADO** (006) |
| A8 | Baixa/Média | tab com id de música sombreia | 1.30–1.33 | 409 (005) | A8 | reprova: `200≠409` | **VERIFICADO** |
| A9 | Baixa | `/media/validate` cria pastas ilimitadas | 4.19: 2→22 pastas | 30/h por IP (005); **006: validar não cria pasta** | **novo** 006 A9 + "nenhum diretório é criado" | reprova em HEAD: 31º e 32º = 200 | **VERIFICADO** (006) |
| A10 | Baixa | `consume-free` queima a cota de outro visitante | 4.22–4.23 | **006: rota aposentada (410)**; o consumo só ocorre no servidor após conversão concluída | **novo** 006 A10 | reprova no código 005: 200 e vítima bloqueada | **VERIFICADO** (006). Risco residual: o id do visitante é segredo de portador (§3.5) |
| A11 | Baixa | tempo do login revela se a conta existe | 5.1: 0,3 ms × 40 ms | scrypt fictício (005) | **novo** 006 A11 (razão das medianas entre 0,5 e 2) | reprova em HEAD: razão 0,027 | **VERIFICADO** (006) |
| A12 | Baixa | campos fora do contrato gravados | 4.12–4.13 | contrato de nota + whitelist (005) | A12 | reprova: `200≠400` | **VERIFICADO** |
| A13 | Baixa | 500 com `%E0%A4%A` e corpo `null`; JSON inválido pendura | 1.14, 4.2–4.5 | 400 (005) | A13 | reprova: estouro de tempo | **VERIFICADO** |
| A14 | Baixa | poliglota ID3+HTML aceito como MP3 | 4.17 | **006: validação estrutural por contêiner + varredura de marcação ativa** | **novos** 006 A14 (4 testes) | reprova no código 005 | **VERIFICADO** (006) |
| D-1 | Desenho | owner rebaixa outro owner sem controle | 2.12 | **006: regra completa** (§3.3) | **novos** 006 owner (3 testes) | reprova no código 005 | **VERIFICADO** (006) |

Saídas brutas:
- `bffAdversarial005_against_PRE005_HEAD_1350deb.txt` e `bffAdversarial005_PRE005_failure_reasons.txt`: 22/22 reprovam em HEAD, todos por asserção do comportamento vulnerável, não por erro de importação.
- `adversarial_A7_A9_A11_against_PRE005_code_HEAD_1350deb.txt`.
- `adversarial_against_OLD_code.txt`: 17/18 testes da 006 reprovam no código da 005. O que passa é a regra pura de proxy, que já ignorava `X-Forwarded-For`.
- `adversarial_against_NEW_code.txt`: 18/18.

**Limite:** os "antes" foram executados contra os arquivos de servidor de HEAD e do fim da 005, com o resto do código atual. É uma reprodução fiel das rotas, não uma reinstalação histórica completa.

## 3. P0 — Segurança (§3)

### 3.1 A10 — cota de visitante
- `POST /api/entitlement/consume-free` → **410**. O frontend nunca chamava a rota (busca em `src`).
- O uso gratuito é marcado só dentro de `/api/music/convert`, depois de uma conversão válida.

### 3.2 A14 — poliglotas e validação real de conteúdo (`mediaValidator.ts`)
- **Marcação ativa em qualquer ponto do arquivo** (`<script`, `<html`, `<!doctype`, `<svg`, `<iframe`, `<?php`, `javascript:` …) → `EMBEDDED_MARKUP_DETECTED`. Cobre HTML anexado **depois** de quadros de áudio válidos.
- **Estrutura por contêiner:**
  - MP3: tag ID3 syncsafe, quadro MPEG válido logo após a tag, segundo quadro coerente (versão, camada, bitrate, taxa e tamanho do quadro calculado);
  - WAV: blocos `fmt ` (PCM/float/extensível, 1–8 canais, 4–384 kHz, 8–32 bits) e `data`;
  - Ogg: cabeçalho Vorbis, Opus ou FLAC;
  - MP4: caixas com tamanho coerente.
- Conferido com arquivos reais codificados por ffmpeg (MP3 com ID3, Vorbis, Opus, AAC/M4A, WAV) e com os 4 WAV reais do projeto: todos aceitos.
- **Regressão que eu mesmo quase introduzi, e corrigi:** a pré-checagem do navegador envia só os primeiros 32 KB do arquivo. Um MP3 real com capa de ~1 MB era rejeitado. Agora `sampleOnly` tolera só a tag ID3 ou o bloco WAV que ultrapassa a amostra; marcação ativa continua bloqueada. A conversão revalida o arquivo completo sem esse relaxamento. Há teste unitário e E2E com MP3 real de 1 041 377 bytes.
- 4 fixtures antigos de teste eram MP3/MP4 estruturalmente inválidos (tag ID3 declarando 32 bytes inexistentes; `ftyp` declarando 32 bytes com 16). Foram corrigidos e comentados.

### 3.3 Regra de papéis (`requestGuards.evaluateRoleChange`)
1. Ninguém altera o próprio papel.
2. Admin não promove nem rebaixa admin ou owner.
3. Só owner concede admin ou owner, ou altera um owner.
4. Conceder admin ou owner **exige e-mail do alvo verificado**.
5. Conceder owner ou rebaixar owner **exige a senha atual do ator** (step-up, 10 tentativas por 15 min).
6. **O último owner nunca é removido**, nem pelo bootstrap (409).
7. Rebaixar **revoga todas as sessões do alvo**.

Escolha de desenho que deixo para você aceitar: dois owners podem rebaixar um ao outro (com senha). A alternativa seria aprovação dupla, que exigiria um fluxo de aprovação.

### 3.4 Trilha de auditoria
- `auditLog` *append-only*, **encadeado por SHA-256**: cada entrada inclui o hash da anterior.
- Ações registradas: `ROLE_CHANGE`, `ADMIN_BOOTSTRAP`, `ACCOUNT_DELETED`, `EMAIL_VERIFIED`, `OWNER_GRANTED_BY_ENV`, `SESSIONS_REVOKED`.
- Campos: ator, alvo, de/para, step-up, sessões revogadas e IP. **Sem e-mail.**
- `GET /api/admin/audit` (só owner) devolve as entradas e o resultado da verificação da cadeia.
- O teste adultera o arquivo e a cadeia acusa a entrada exata.
- **Limite:** quem pode reescrever o arquivo inteiro pode recalcular a cadeia. Proteção forte exigiria ancoragem externa (DEFERRED).

### 3.5 Identidade de visitante
- O id é aleatório de 128 bits, gerado no navegador (005). Funciona como **segredo de portador**: quem o obtém age como aquele visitante. A cota real é garantida pelo teto por IP (A1).
- **Não implementado:** identidade de visitante emitida e assinada pelo servidor. Ficou como risco residual documentado.

### 3.6 Várias instâncias (comportamento verificado no código)
- Limites de taxa em memória, por processo.
- Store em **um único arquivo JSON**, sem trava entre processos.
- **Com N instâncias:** cada processo tem contadores próprios (limite efetivo × N) e há risco de escrita concorrente no arquivo.
- **Contrato atual: uma única instância.** Escalar exige store compartilhado (Postgres/Redis), fora do escopo e com custo (Human Gate).

### 3.7 Proxy reverso
- `X-Forwarded-For` **só** é considerado se a conexão vier de um IP listado em `ONTABS_TRUSTED_PROXIES`.
- Usa o endereço mais à direita que não é proxy confiável.
- Valor malformado é ignorado.
- Sem a variável, o comportamento é o mesmo de antes (só o socket).

### 3.8 Autenticação, sessão e suspensão
- **Tokens de sessão passam a ser guardados como SHA-256.** Um vazamento do arquivo não vaza sessões. Sessões antigas em texto puro continuam válidas até expirar (30 dias).
- Suspensão (A6) segue verificada.
- Observação não corrigida: o login de conta suspensa responde 403 **antes** de checar a senha, o que revela que a conta existe e está suspensa (baixo).

## 4. P0 — Privacidade e LGPD (§4)

Implementado e testado:
- exportação de dados (`GET /api/account/export`);
- exclusão em cascata com limpeza de mídia (`POST /api/account/delete`);
- revogação de todas as sessões (`/api/auth/logout-all`, também na exclusão e no rebaixamento);
- verificação de e-mail (token de 256 bits, uso único, 24 h, em hash).

O teste e o E2E provam:
- ambos os tokens morrem;
- a senha não entra mais;
- o áudio deixa de ser servido e **some do disco**;
- a pasta do usuário não existe;
- o id não aparece no store fora da trilha;
- o e-mail não aparece em lugar nenhum.

**Isto não é conformidade com a LGPD.** As limitações reais estão em `docs/engineering/DATA_LIFECYCLE_AND_RETENTION.md`:
- falta expurgo automático;
- backups `.corrupt` e cópias do OneDrive não são alcançados pela exclusão;
- não há provedor de e-mail;
- não há tela de exclusão no frontend;
- faltam prazos e base legal (decisões suas).

## 5. P1 — Interoperabilidade (§5)

- **Simplificação ASCII corrigida.** Antes: `idx % 2`, que descartava uma nota sim, outra não, e podia partir acordes ao meio. Agora a regra é rítmica e determinística: ataques nos tempos, o 1º ataque de cada tempo e acordes inteiros. O arquivo declara "N de M notas mantidas". A versão completa passou a **avisar** sobreposições na grade de 125 ms.
- **MusicXML reescrito e com importação.**
  - **Problema encontrado:** o exportador anterior gravava toda nota como semínima, sem posição no tempo, sem acordes e sem técnicas. Qualquer ida e volta seria vazia.
  - **Agora:**
    - grade de 12 divisões;
    - `<chord/>`, pausas e ligaduras na barra;
    - tercinas;
    - técnicas, com legato na convenção OnTabs/ASCII (técnica na nota de destino), conferida contra o tutorial oficial de tablatura do W3C;
    - dinâmica e fórmula de compasso;
    - importador com parser XML restrito (sem DTD, sem `<!ENTITY>`).
  - **Evidências:**
    - ida e volta idempotente;
    - **validação XSD oficial W3C**;
    - **17/17 exemplos W3C importados**;
    - **E2E pela UI** com correspondência nota a nota.
- **Matriz de perdas e avaliação de licenças GP/PTB/TEF:** `FORMAT_LOSS_MATRIX.md`. O Guitar Pro é **viável** com o alphaTab (MPL-2.0, já instalado): o spike de ida e volta GP7 rodou. O mapeamento para Tab ficou DEFERRED.

## 6. P1 — Motor musical (§6)

| Item | Status | Detalhe |
|---|---|---|
| Ground truth externo licenciado (acordes, transcrição, onset, levada, técnicas, stems) | **BLOCKED** | Candidatos: GuitarSet (CC BY 4.0) e IDMT-SMT-Guitar (licença a confirmar). O download não foi tentado: a rede desta sessão só alcança registros de pacotes e o GitHub. Os testes atuais de "ground truth" usam referências **sintéticas** geradas pelo próprio projeto e **não** valem como avaliação independente |
| Separar medido de estimado | IMPLEMENTADO na 005 (clareza `UNMEASURED`, estabilidade `null`) | Mantido |
| Latência, memória e CPU | **MEDIDO** (container Linux, 2 núcleos) | `engine_runtime_benchmark.json`: altura em 60 s de áudio = 4,8 s; envelope+fluxo = 4,8 ms; BPM = 1,6 ms; digitação de 500 notas = 0,5 ms (gulosa) e 1,5 ms (global); MusicXML de 2000 notas: exportar 5,5 ms, importar 33 ms (17 MB de heap). **Não mede acerto** |
| Licença HDemucs | **BLOCKED (decisão humana HD-NC)** | Pesos CC BY-NC-SA: não comercial. Não está no caminho de produção |
| Cancelamento, perda de dispositivo, retomada | **DEFERRED** | A conversão é síncrona e não há fila (`LOCAL_FIRST_OPERATION_MAP.md`) |

## 7. P2 — Instrumento real e catálogo (§7, §8)

- **R-005:** BLOCKED (exige você, instrumento e microfone). O protocolo executável, com métricas, critérios e formulário, está em `R005_PHYSICAL_VALIDATION_PROTOCOL.md`. A integração ao Play só acontece depois dele.
- **Catálogo:** nada foi reintroduzido. O relatório de decisão HD-F1/F2/F3/NC, com classificação por categoria e proposta de catálogo inicial legítimo, está em `CATALOG_DECISION_REPORT_HD.md`. Público hoje: 5 registros; tabs completas públicas: 0; obras originais: 0.

## 8. Testes e evidências (cloud Linux)

| Verificação | Resultado |
|---|---|
| `tsc -b` | limpo |
| `vite build` | OK |
| vitest (suíte completa) | **477 aprovados, 1 pulado, 0 reprovados** (57 arquivos), contra 450 no fim da 005 |
| ESLint `src` | 0 erros; avisos já existentes (`no-explicit-any` etc.) |
| E2E `verifyDirective006E2E` (Chrome) | exit 0: MusicXML pela UI, poliglota recusado com mensagem, MP3 real com capa grande aceito e gravado, exportação e exclusão de conta com arquivos removidos, 0 erros de página |
| E2E `verifyDirective005E2E` e `verifyMidiImportJourneyE2E` (regressão) | exit 0 |
| **Windows nativo** | **não executado** (BLOCKED: requer você) |

Pasta: `docs/engineering/evidence/2026-12-11_directive006/`.

## 9. Lista de arquivos e hashes

Ver `docs/engineering/evidence/2026-12-11_directive006/file_change_manifest.md` (antes/depois, SHA-256 completo).

## 10. Classificação final por camada (§13)

| Camada | Classificação |
|---|---|
| Segurança do BFF: achados A1–A14 e D-1 | **VERIFIED** (cloud Linux; reprova antes / passa agora) |
| Identidade de visitante assinada pelo servidor | DEFERRED (risco residual documentado) |
| Várias instâncias | PARTIALLY COMPLETE (comportamento documentado; contrato = instância única) |
| Proxy confiável | IMPLEMENTED (testado; sem proxy real no ambiente) |
| Trilha de auditoria | IMPLEMENTED (encadeada; sem ancoragem externa) |
| Ciclo de vida da conta (exportar, excluir, revogar, verificar e-mail) | IMPLEMENTED + teste + E2E |
| Conformidade LGPD | PARTIALLY COMPLETE (prazos, expurgo, e-mail, UI e base legal pendentes) |
| MusicXML (importar e exportar) | VERIFIED (ida e volta + XSD W3C + exemplos W3C + E2E) |
| MIDI, ASCII | IMPLEMENTED/VERIFIED (004/005) |
| Guitar Pro | DEFERRED (viabilidade comprovada) · PowerTab/TablEdit: DEFERRED (sem parser de licença compatível) |
| Métricas musicais com ground truth independente | BLOCKED |
| Custo de execução dos motores | VERIFIED (medido, container) |
| HDemucs comercial | BLOCKED (HD-NC) |
| Cancelamento e recuperação | DEFERRED |
| R-005 e Play com instrumento real | BLOCKED (físico) |
| Catálogo público mínimo legítimo | BLOCKED (decisão de produto) |
| Local-first | PARTIALLY COMPLETE (mapa feito; a conversão depende do BFF local) |
| Windows nativo | BLOCKED (requer você) |
| Auditoria humana ou externa independente | BLOCKED: não há revisor humano disponível. Esta revisão é minha e não é independente |
| **Projeto** | **PARTIALLY COMPLETE**: condições 4, 5, 6, 7, 9 e 10 do §13 não atendidas |

## 11. Merge

**Não executado nem recomendado**, em linha com a sua posição. Os P0 de código estão fechados, com evidência. Antes de avaliar o aceite integral faltam:
- Windows nativo;
- R-005;
- decisão de catálogo;
- aceite dos riscos residuais (§3.3 escolha de desenho, §3.5, §3.6, §4).
