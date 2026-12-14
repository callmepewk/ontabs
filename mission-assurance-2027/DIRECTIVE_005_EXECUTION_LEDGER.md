# OnTabs — Ledger de Execução da Diretiva 005 (2026-12-11)

Continua `DIRECTIVE_004_EXECUTION_LEDGER.md` (não o reescreve). Agente: Claude.
**Classificação final: PARTIALLY COMPLETE.** Merge remoto **não executado** (§9).

## 0. Ambiente (Diretiva 005 §1) — execução nativa × nuvem

| Item | Estado verificado nesta sessão |
|---|---|
| Repositório | `C:\Users\pedro\OneDrive\Desktop\ontabs-app`, branch `recovery/core-remediation`, HEAD `1350deb` (inalterado), 9 commits à frente de `origin/main` (`1948239`) |
| Estado dos arquivos antes de gravar | Conferido por SHA-256: os 14 arquivos tocados estavam idênticos ao snapshot de referência. Trabalho não commitado preservado. |
| **Onde rodaram testes, build e E2E** | **Container Linux na nuvem**, numa cópia exata do snapshot local (Node 22, Chrome 1xx headless). **Não** foi execução nativa no Windows. Os `node_modules` locais são de Windows; a VM do Claude Desktop não roda o toolchain deles. |
| Execução nativa no Windows | **Não verificada**. Rodar no seu terminal: `npm ci && npm run build && npm test` |
| Push / merge | Bloqueado pelo ambiente (VM: só clone/fetch) e pelas condições de aceite (§9) |

## 1. P0 — Segurança do BFF (todas as 31 rotas lidas)

| ID | Sev. | Achado (antes) | Correção | Prova |
|---|---|---|---|---|
| S15 | **Crítica** | Cadastro com `admin@ontabs.com`/`pedro@ontabs.com`/`pedro.cto@ontabs.test` virava **owner** (lista padrão embutida; sem verificação de e-mail) | Só via `ONTABS_ADMIN_EMAILS` explícito; padrão vazio | `bffAdversarial005` S15 — **reprova no código antigo** |
| S8 | Alta | `/api/media/audio/:id` servia áudio de qualquer usuário sem autorização | Dono/admin; 404 para os demais (não confirma existência) | S8 — reprova no antigo |
| S11 | Alta | `POST /api/tabs`: corpo inteiro persistido; `songId` podia apontar para música de outro usuário | `sanitizeTabPayload` + checagem de posse do `songId`; `userId`/timestamps/proveniência definidos no servidor | S11 — reprova no antigo |
| S17 | Alta | `PUT /api/setlists/:id` mesclava o corpo inteiro (incl. `userId`) | Só `name`/`description`/`items` | S17 — reprova no antigo |
| S14 | Alta | Admin promovia a owner (inclusive a si) e rebaixava owners | `canAssignRole`: só owner concede admin/owner; ninguém altera o próprio papel | S14 — reprova no antigo |
| S9 | Alta | Mídia gravada **sem validação** quando faltava `mediaFilename`; extensão vinda do cliente | Validação obrigatória; extensão pelos magic bytes | S9 — reprova no antigo |
| — | Alta | Login e cadastro sem limite de tentativas | 10/15 min por conta e 30/15 min por IP no login; cadastro 20/h por IP (configurável) | testes de 429 — reprovam no antigo |
| S10 | Média | Confiança fabricada: clareza 0,7 inventada; `temporalStability = 0,70 + n/50·0,25` | Só a clareza medida conta; `UNMEASURED`; estabilidade `null` | S10 |
| S12 | Média | Prática sem acurácia gravava **100%** | Acurácia obrigatória, entre 0 e 100 | S12 |
| S1 | Média | Corpo > 10 MB deixava a requisição pendurada | 413 imediato | S1 — reprova no antigo (timeout) |
| — | Média | IDs de música/tab/usuário com 4–5 caracteres de `Math.random` (enumeráveis); id de visitante idem | `crypto.randomBytes(8)` / `crypto.randomUUID()` | regex no teste S8 |
| — | Média | Entrada de `/api/music/convert` não validada (notas, BPM, instrumento) e cota consumida antes da validação | Contrato validado antes da cota | teste "antes de consumir a cota" |
| — | Média | Dev server em `0.0.0.0` aceitando `*.trycloudflare.com` sempre | `localhost` + domínio de túnel só com `ONTABS_EXPOSE_DEV=1` (definido pelo `start_tunnel.ps1`, com aviso) | runtime: túnel **403** sem opt-in, 200 com |
| — | **Alta (privacidade)** | `uploads/` (áudio de usuários) **não estava no `.gitignore`** | Adicionado `uploads/` e `artifacts/claude_transfer/` | `git check-ignore` |
| — | Baixa | `details: err.message` em respostas 500; static sem checagem de contenção | Removidos; checagem `startsWith(distDir)` | — |
| — | — | Retirado: "sessões não expiram" | **Falso positivo meu**: `db.findSession` confere `expiresAt` | leitura de código |

**Abertos (não corrigidos):**
- sem log de auditoria para mudança de papel;
- sem exclusão de conta nem retenção definida (LGPD);
- sem verificação de e-mail;
- visitante continua autorizado por cabeçalho `X-Visitor-Id` (agora com 128 bits de aleatoriedade);
- rate limit em memória por processo (não serve para várias instâncias);
- sem CSRF por desenho, já que a autenticação é Bearer e não cookie.

## 2. P0 — Conteúdo e direitos (F1/F2/F3)

- `data/music-library/rights-governance.json` (novo, versionado) + `src/server/contentGovernance.ts`: regras determinísticas, **sem parecer jurídico**. Domínio público no Brasil = ano de falecimento do último autor + 71 (art. 41 da Lei 9.610). `catalog.json` **não foi alterado**.
- Resultado: **5 obras publicáveis** (Beethoven CC0, Odeon/Nazareth e Atraente/Chiquinha Gonzaga em domínio público comprovado, 2 faixas CC-BY). **25 fora do público**: 20 em quarentena por "fair use" não ser licença (HD-F1), Carinhoso em quarentena até 2077 (HD-F2), as demais internas, restritas ou só de metadados.
- Aplicado no servidor em `/api/catalog`, `/api/songs` (listagem e item), `/api/tabs/:id` e `/api/media/audio`: visitante e usuário recebem **451 com o motivo**; admin vê tudo com `includeRestricted=1`. Front mostra "Tablatura indisponível" + motivo (antes: "não encontrada").
- **Letras protegidas embutidas no código do front** (8 obras, 44 linhas, em `PlayPage.tsx`) iam no bundle público: movidas para `data/quarantine/lyrics-hd-f1.json` (fora do git, conteúdo preservado). Bundle verificado sem as letras.
- F3: tabs e músicas expõem `provenance`. `VERIFIED_FULL` sem evidência vira `verificationStatus: UNVERIFIED` na resposta; o declarado é preservado em `declaredVerificationStatus`.
- **Consequência de produto (decisão humana):** a biblioteca pública fica com **0 músicas com tab**. Só sai disso com licença, conteúdo original ou arranjos novos de obras em domínio público.

## 3. P1 — Interoperabilidade

| Formato | Importa | Exporta | Ida e volta testada | Perdas declaradas |
|---|---|---|---|---|
| MIDI (SMF 0/1) | ✔ (004) | ✔ | ✔ alturas, tempos, durações, afinação | Técnicas; corda/casa recalculadas pelo otimizador |
| ASCII (OnTabs) | ✔ **novo** | ✔ (afinação corrigida) | ✔ corda, casa, afinação, BPM | Tempo quantizado (≤ 1 coluna = 125 ms); sem duração |
| ASCII (genérico) | ✔ **novo** (h, p, /, b com alvo, ~, harmônico) | — | parcial | **Sem ritmo**: tempo aproximado e sinalizado; nota morta `x` sem representação no contrato |
| MusicXML | ✘ | ✔ (**2 bugs corrigidos**: ordem das cordas invertida no `staff-tuning`; sustenidos sem `tuning-alter`) | ✘ | — |
| Guitar Pro / PowerTab / TablEdit | ✘ | ✘ | — | Exige parser com licença verificada |

Ainda aberto: a "versão simplificada" do ASCII descarta uma nota sim, outra não (sem coerência musical).

## 4. P5 — Mercado

`MARKET_BENCHMARK_2026-12-11.md`: 7 concorrentes + 1 descoberto, por fontes primárias datadas.

## 5. Evidência

- `tsc -b` limpo · `vite build` OK · **vitest 450 aprovados, 1 pulado, 0 reprovados** (início desta rodada: 416). eslint: 1 erro antigo em `scripts/verifyUiRoutesE2E.ts`, não rastreado.
- E2E Chrome real: `docs/engineering/evidence/2026-12-11_directive005/directive005_e2e_report.json`:
  - biblioteca anônima com 0 músicas; catálogo com 5 obras;
  - Carinhoso → 451 com o motivo, mostrado na tela;
  - cadastro de usuário → `user`;
  - ASCII Drop D importado com afinação e 8 notas;
  - MIDI ok;
  - 0 erros de página.
- MIDI e levada (004) revalidados.

## 6. Auditoria independente

Revisor com contexto limpo, que não viu a implementação, mas **mesmo modelo de base**. Não é uma auditoria humana ou de outra organização.

### 6.1 Resultado

- ~110 requisições reais contra servidor em memória, com banco e diretório temporários. Scripts e saídas em `docs/engineering/evidence/2026-12-11_directive005/independent_audit/`.
- **Seguraram:**
  - posse entre usuários, incluindo os caminhos alternativos song↔tab, codificação de URL e visitor forjado;
  - mass assignment e prototype pollution;
  - matriz de papéis;
  - quarentena por todas as rotas, inclusive `includeRestricted=1` sem admin;
  - traversal em mídia e limites de tamanho e de número;
  - rate limit do login contra variação de caixa e `X-Forwarded-For`.
- **Falharam (14), corrigidas em seguida.** Cada correção tem teste que **reprova no código anterior** (9 testes):

| ID | Sev. | Achado do auditor | Correção |
|---|---|---|---|
| A1 | Alta | Cota gratuita contornada trocando/omitindo `X-Visitor-Id` → gravação ilimitada sem login | Teto por IP para conversão anônima (padrão 3/dia, `ONTABS_ANON_CONVERT_PER_DAY`) |
| A2 | Média | Rate limit do bootstrap chaveado pelo `X-Visitor-Id` | Chave por IP, 10/h |
| A3 | Média | Segredo M2M resolvia por e-mail fixo → sequestrável pelo cadastro | Só `ONTABS_M2M_USER_ID` (id); sem ele, M2M desligado |
| A4 | Média | `ONTABS_ADMIN_EMAILS` dava owner sem verificar e-mail | Só se ainda não existir owner (primeiro uso) |
| A5 | Média | DoS de memória: 30 × 10 MB → 572 MB RSS | 413 pelo `Content-Length` antes de ler; auth/admin com teto de 64 KB |
| A6 | Média | Conta suspensa logava e operava | Login 403; token deixa de autenticar |
| A7 | Média | Terceiros bloqueavam o login da vítima | Balde por (conta, IP) + teto global por conta de 100/15 min (lockout agora exige 100 tentativas) |
| A8 | Baixa/Média | Tab com id = id de música sombreava a resolução | 409 |
| A9 | Baixa | Diretórios ilimitados por anônimo em `/media/validate` | 30/h por IP |
| A11 | Baixa | Enumeração de contas pelo tempo do login | scrypt fictício quando a conta não existe |
| A12 | Baixa | Notas e campos fora do contrato persistidos (`fret: "<img…>"`, `role`, 2 MB) | Contrato de nota validado; whitelist de campos; tetos de tamanho |
| A13 | Baixa | 500 com `%E0%A4%A` e corpo `null` | 400 |
| A10 | Baixa | `consume-free` consome a cota de outro visitante | **Aberto** (impacto baixo; precisa de identidade de visitante assinada) |
| A14 | Baixa | Polyglot ID3+HTML aceito como mp3 | **Aberto** (servido como audio/mpeg com nosniff) |
| — | Design | Owner pode rebaixar outro owner | **Aberto**: decisão de governança (exigir 2 owners?) |

- Após as correções: **vitest 450 aprovados, 1 pulado, 0 reprovados**; os dois E2E de navegador passam.
- Ressalva do auditor: atrás de proxy reverso, `remoteAddress` é o do proxy. Configure confiança em `X-Forwarded-For` **só** no proxy, antes de publicar.

## 7. Jornadas (Diretiva 005 §13)

| | Jornada | Status |
|---|---|---|
| A | Descobrir/importar | PARCIAL: importação MIDI/ASCII ✔; descoberta legal limitada a 5 obras |
| B | Analisar áudio | PARCIAL (sem referência independente de acurácia) |
| C | Gerar/editar tab | PARCIAL |
| D | Acordes + ritmo | PARCIAL (levada derivada das notas ✔; do áudio ✘) |
| E | Instrumento isolado | PARCIAL (sem audição humana) |
| F | Tocar junto | PARCIAL (as músicas com tab completa estão em quarentena) |
| G | Instrumento real | **BLOCKED** (sem instrumento físico) |
| H | Play até a pontuação final | PARCIAL (automatizado; sem calibração real) |
| I | Formatos | PARCIAL: MIDI ✔, ASCII ✔, MusicXML só exporta, GP ✘ |
| J | Falhas/recuperação | PARCIAL: entradas malformadas ✔; perda de dispositivo/cancelamento ✘ |
| K | Segurança do BFF | IMPLEMENTADO + testado adversarialmente; itens abertos em §1 |
| L | Direitos/publicação | IMPLEMENTADO no servidor; decisões HD-F1/F2/F3/NC pendentes |
| M | Local-first | PARCIAL (análise e síntese locais; conversão via servidor) |

## 8. Decisões humanas pendentes

**HD-F1, HD-F2, HD-F3 e HD-NC**, descritas em `rights-governance.json`.

## 9. Merge

**Não executado.** Condições não satisfeitas:
- jornada G física;
- decisões de conteúdo pendentes;
- auditoria independente feita, mas com limitação de modelo ainda não aceita por você, e 3 itens abertos (A10, A14, owner↔owner);
- execução nativa no Windows não verificada.

Além disso, o push está bloqueado no ambiente.

## 10. Próxima ação

1. No seu terminal: `npm ci && npm run build && npm test`.
2. Revisar o `git diff` e commitar numa branch nova, separando estas mudanças do trabalho dos mandatos 30–60.
3. Decidir HD-F1/F2/F3/NC.
4. Executar R-005 (instrumento físico).
5. Itens abertos do §1: log de auditoria, exclusão de conta, verificação de e-mail.
