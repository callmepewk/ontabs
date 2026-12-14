# ONTABS-MASTER-EVOLUTIONARY-CLOSURE-2026-12-14 — Ledger da missão

Executor: Claude (automatizado). Esta avaliação **não é auditoria humana independente**.
Vocabulário: DECLARED · IMPLEMENTED · VERIFIED · UNKNOWN · BLOCKED · DEFERRED · NOT_APPLICABLE.
Este ledger **estende** o histórico; os ledgers 004–007 continuam válidos como registro do que se sabia em cada data.

## 0-A. Adendo "100% multicamadas" (14/12, 11:58)

O critério deixou de ser os 15 itens abaixo. Passou a ser o registro de requisitos multicamadas, com
R = B × V × I × D por requisito: **`REQUIREMENTS_REGISTRY.md`**.

Rodada do adendo, todos os achados com correção e teste, verificados na nuvem Linux:
- **Frontend e UX:**
  - auditoria responsiva e de acessibilidade em 10 telas × 3 larguras: 0 rolagens horizontais, 0 controles cortados, 0 violações sérias ou críticas do axe e 0 alvos de toque < 24 px;
  - antes havia 220 falhas de contraste, 3 campos sem rótulo, menu vazando no celular e barra da partitura cortada;
  - a partitura e o demonstrador apareciam **sem estilo** em todas as telas, porque usavam classes Tailwind sem Tailwind no projeto.
- **Produto:**
  - retiradas promessas falsas: "tablatura perfeita", "Inteligência de Duas Guitarras" (inclusive no plano Pro), sax, "calibração de latência";
  - corrigido o **demonstrador de timbres**, que apresentava áudio sintetizado como "Garota de Ipanema — Getz/Gilberto (Verve 1964)", com ISRC, "Ficha Técnica Forense" e "STATUS: VERIFIED"; o seletor de motor da mesma tela não fazia nada e foi retirado;
  - a regra de senha da tela (6) agora bate com a do servidor (8).
- **Upload de 30 MB:** verificado ponta a ponta, do navegador à gravação, ao Play e à recusa acima do limite. Corrigidos a dupla decodificação e o limite de 2 envios grandes simultâneos (503 + Retry-After), além das mensagens de rede e HTTP em português.
- **Segurança pública:** modo de cadastro `open | invite | closed`, configurável em `ontabs.config.local`. O padrão continua aberto, e a mudança é decisão do CTO (HD-10).
- **Motores:**
  - avaliador R-005 com gravações reais (`scripts/r005/evaluateRecordings.mts`);
  - separação neural registrada como **não integrada** ao produto.
- **Regra de negócio:** o limite de **músicas salvas** por plano é anunciado e não é aplicado (HD-07).

Verificação separada (agente que não implementou; automatizada, não humana): `VERIFICATION_PASS.md`.
Ela achou **17 problemas** que esta rodada não tinha visto, entre eles 4 altos:
- metadado fonográfico inventado;
- tab vazia que consumia a cota;
- áudio não apagado;
- cotas mensais quebradas.

Todos foram corrigidos e testados (M-14 a M-18). Os documentos foram revistos onde contradiziam o código.

## 0. Veredito atual

**`INTEGRAL_CLOSURE_VERIFIED`: NÃO atingido.** Superado pelo adendo: o critério é o `REQUIREMENTS_REGISTRY.md`. **Nenhum requisito está fechado** (dimensão D bloqueada pelo Windows, pelo túnel e pelo merge).
O bloqueio é um só: a execução nativa no Windows depois das correções desta missão ainda não aconteceu. Dela dependem o
inicializador, o túnel, o ciclo de vida e toda a entrega Git (§8).

## 1. Ambiente e acesso (Diretiva §3)

| Item | Estado | Evidência |
|---|---|---|
| Windows 11 Pro 10.0.26300, PowerShell 5.1, Node **v26.7.0**, npm 11.19.0 | VERIFIED (coletado pelo usuário em 2026-12-11) | `../2026-12-11_231905_windows_native/00_environment.json` |
| Repositório: `recovery/core-remediation` @ `1350deb`, sem upstream; `origin/main` @ `1948239` (último fetch: Diretiva 006) | VERIFIED local · remoto UNKNOWN desde então | `git rev-parse`, `git status` (44 modificados, 275 não rastreados) |
| Workspace real do Windows | VERIFIED: as edições foram gravadas na pasta real (`C:\Users\pedro\OneDrive\Desktop\ontabs-app`) com conferência SHA-256 | `expected_mst1.sha` (19/19) |
| Execução de comandos no Windows pelo Claude | **BLOCKED**: a ponte de arquivos roda em Linux; o controle do computador concede Explorador e PowerShell só no nível "clique" e proíbe expressamente lançar comandos por eles. Não houve tentativa de contornar | resposta de `computer_request_access` |
| Testes, build e E2E desta missão | Executados na **nuvem Linux** (Node v22.23.5). **Não** valem como validação nativa | `cloud_linux/` |
| Push para o GitHub pelo Claude | BLOCKED: HTTP 403 nas diretivas anteriores; GitHub não conectado nesta conversa | — |

## 2. Reconciliação temporal (Diretiva §4)

| Afirmação | Evidência histórica | Evidência atual | Veredito |
|---|---|---|---|
| "536 testes aprovados" (D007) | nuvem Linux, 2026-12-11 | Windows nativo, mesmo dia: **527 aprovados, 2 reprovados, 8 pulados, 2 erros** | A contagem da nuvem era real, mas **não generalizava**: as falhas do Windows tinham duas causas reais (linhas abaixo). Agora, na nuvem: 547 aprovados, 0 reprovados, em 2 rodadas seguidas |
| `EADDRINUSE` 3198/3199 | log nativo | 5 arquivos fixavam portas 3197–3200; 3198 e 3199 disputadas por 3 arquivos (inclusive `redTeamDirective007`, da própria D007). O Vitest roda arquivos em paralelo; a nuvem, com 2 núcleos, escapou por agendamento | **Defeito de teste** → porta 0 (efêmera) em todos. A falha "último owner" (timeout) e os **8 pulados** de `referentialIntegrity` eram consequência: o servidor de teste nunca subia |
| HTTP 413 "aborted/hung" | log nativo | O servidor respondia 413 e fechava o socket com o corpo ainda chegando; no Windows isso vira RST e o cliente perde a resposta. Reproduzido de forma determinística na nuvem com socket bruto (EPIPE) | **Defeito do produto** (M-01) → corrigido |
| Limite de upload "30 MB" | tela e validador: 30 MB | teto do corpo: 10 MB; com base64, só ~7,4 MB passavam | **Defeito do produto** (M-02) → teto por rota |
| 1 teste pulado (nuvem) | — | `instrumentPipelines` › HDemucs: roda só com o modelo instalado; **no Windows rodou e passou** (15 s) | Explicado; não é exclusão para ficar verde |
| Inicializador local por padrão (D007) | D007: RT-01 levou o padrão para "só local" | Diretiva Mestre §9 exige túnel no duplo clique | **Revertido com segurança**: túnel por padrão → backend + build (nunca o Vite) |
| Lint "0 erros" (D007) | `eslint src` | `npm run lint` (repo inteiro): **1 erro** em `scripts/verifyUiRoutesE2E.ts` | Corrigido; agora 0 erros, 171 avisos antigos |
| "Gravação Autêntica" no Play | D007 corrigiu o mixer, não este selo | Com acompanhamento **sintetizado**, o selo dizia "Gravação Autêntica" | **Afirmação falsa** (M-06) → corrigida |
| AEGIS AE-01/AE-02 | leitura estática (D007) | nada mudou; AEGIS não foi executado nem alterado | Abertos, **atribuídos ao AEGIS**, não ao OnTabs |

## 3. Achados e correções desta missão

| ID | Sev. | Cenário | Evidência | Impacto | Correção | Teste de regressão | Estado |
|---|---|---|---|---|---|---|---|
| M-00 | Médio | portas fixas em testes paralelos | log nativo | suíte instável/falsa reprovação no Windows | porta 0 nos 5 arquivos | a própria suíte (2 rodadas, 0 falhas) | IMPLEMENTED · nuvem VERIFIED · Windows pendente |
| M-01 | Médio | corpo > teto: 413 + RST no Windows | EPIPE reproduzido | upload grande vira "falha de rede" sem explicação | drenar o corpo (teto 64 MB/10 s) antes de responder e fechar | `masterClosureRegressions` M-01/M-01b | IMPLEMENTED · nuvem VERIFIED |
| M-02 | Alto (funcional) | áudio de 7,4–30 MB recusado | teto 10 MB vs. 30 MB anunciados | recurso anunciado não funciona | teto de 42 MB só em `/api/music/convert` | M-02 + E2E com WAV de 9,5 MB (convert = 200) | IMPLEMENTED · nuvem VERIFIED |
| M-03 | Baixo | UTF-8 partido entre pedaços do corpo | `Can\ufffd\ufffdão` | títulos acentuados corrompidos | montar o corpo em bytes | M-03 | IMPLEMENTED · nuvem VERIFIED |
| M-04 | Médio | CSP com `'unsafe-inline'` em `script-src` | cabeçalho | XSS → roubo do token em localStorage (RT-06) | removido (build sem script inline) + `object-src`, `base-uri`, `frame-ancestors`, `form-action` | M-04 + E2E: 0 violações de CSP, partitura desenhada | IMPLEMENTED · nuvem VERIFIED |
| M-05 | Médio | `/assets/*.map` servido (4,4 MB) | `curl` 200 | código-fonte inteiro exposto pelo túnel | `sourcemap: 'hidden'` + servidor recusa `.map` | M-05 + INFO-01 | IMPLEMENTED · nuvem VERIFIED |
| M-06 | Alto (honestidade) | síntese apresentada como "Gravação Autêntica" | leitura de código | viola a regra "nunca apresentar síntese como gravação" | selo pela origem real | `audioSourcePill.test.ts` + E2E | IMPLEMENTED · nuvem VERIFIED |
| M-07 | Baixo | contagem "N notas na tab" era do nível de dificuldade | E2E: 86 vs. 198 | número enganoso | "86 notas neste nível, de 198 na tab" | idem | IMPLEMENTED · nuvem VERIFIED |
| M-08 | Médio | erro 500 devolvia `err.message` ao cliente | leitura de código | vazamento de detalhe interno pelo túnel | detalhe só no log | revisão estática (sem gatilho reproduzível) | IMPLEMENTED |
| M-09 | Médio | porta 3001 ocupada: exceção crua; janela fechada pelo X: processos órfãos | leitura de código | túnel/backend sem dono rodando | mensagem e código 98; Job Object "encerrar ao fechar"; recusa de porta ocupada no inicializador | `validate_native_windows.ps1` etapas 09–11 | IMPLEMENTED · **Windows pendente** |
| M-10 | Médio | `.ps1` sem BOM: PS 5.1 lê como ANSI e o "—" vira aspas | análise de bytes | script pode quebrar dependendo da página de código | BOM UTF-8 nos 4 scripts | RT-01 (BOM) | IMPLEMENTED |

Testes contra o código anterior: `cloud_linux/regressions_against_OLD_code.txt` (5 de 6 reprovam; M-01b passa nos dois e fica como proteção).

## 4. Segunda passada adversarial (Diretiva §7)

`scripts/security/adversarialPassMaster.mts`, por HTTP, contra o backend no modo do túnel (build + CSP): **33/33**
(`cloud_linux/adversarial_pass_local_backend.json`). Cobre: mass assignment, IDOR em músicas/tabs/setlists, rotas de
admin/owner, bootstrap, token forjado, HTML disfarçado de MP3, travessia de caminho em mídia e estáticos, mapas de código,
limites de tamanho, JSON malformado, cabeçalhos, CORS, logout, força bruta (429 na 11ª tentativa).
**Contra a URL pública do túnel: BLOCKED** (depende da execução no Windows; o próprio script aceita a URL pública).

## 5. Matriz de capacidades (Diretiva §6)

| Capacidade | Estado | Observação |
|---|---|---|
| Reprodução do áudio enviado no Play | VERIFIED (nuvem, Chrome) | WAV de 9,5 MB e MP3 |
| Upload de áudio até 30 MB | IMPLEMENTED; VERIFIED até 9,5 MB | 30 MB não exercitado no E2E |
| Partitura (alphaTab) | VERIFIED (nuvem) | 912 elementos desenhados sob a CSP nova |
| Reconhecimento de acordes por áudio | PARTIAL | medido só com sinais sintéticos (D007: 74% / 100%) |
| Microfone / afinador | IMPLEMENTED; erro sem microfone VERIFIED | captura real: R-005 físico DEFERRED |
| Tempo e controles de reprodução | IMPLEMENTED | sem E2E dedicado nesta missão |
| Conversão áudio → tab | PARTIAL | heurística de altura; não é transcrição polifônica |
| Separação de instrumentos | PARTIAL | HDemucs só com modelo local; o mixer do Play é síntese e diz isso |
| Prática guiada | IMPLEMENTED | sem medição de tempo |
| Piano, bateria, sopros | NOT_IMPLEMENTED (fora da interface) | — |
| Titularidade de músicas e setlists | VERIFIED (adversarial 33/33) | — |
| Interface responsiva | VERIFIED na nuvem (adendo, §0-A) | 10 telas × 3 larguras; teste humano com leitor de tela pendente |

Arquitetura (resumo): React 18 + Vite (SPA) → BFF Node `http` (`src/server/routes.ts`, 38 rotas, persistência JSON em
`data/`, mídia em `uploads/`) → motores em `src/engine/`. Em operação real, um só processo (porta 3001) serve API e
build; o Quick Tunnel aponta para ele. Mapa e inventário completos: `mission-assurance-2027/D007_FUNCTIONAL_INVENTORY.md`.

## 6. Acesso remoto (Diretiva §9)

| Etapa | Implementação | Estado |
|---|---|---|
| Duplo clique em `INICIAR_ONTABS.bat` (arquivo do usuário, inalterado) | chama `scripts\start_tunnel.ps1` sem argumentos | IMPLEMENTED |
| Build, backend, health checks da API e do frontend | etapas 2–4 | IMPLEMENTED; equivalente VERIFIED na nuvem |
| Quick Tunnel → `http://127.0.0.1:3001` (nunca o Vite) | etapa 5; confere `URL/api/health` = 200 pela Cloudflare. No teste (`-TestOnly`), sem 200 remoto sai com código 4 (V-14) | **BLOCKED** (precisa do Windows) |
| Autenticação e autorização com o túnel | mesmo backend; `ONTABS_TRUSTED_PROXIES=127.0.0.1,::1` (cada visitante, seu limite) | IMPLEMENTED; VERIFIED sem túnel |
| Logs | `%TEMP%\ontabs-startup\<data>\` + `summary.json` | IMPLEMENTED |
| Encerramento | Q / Ctrl+C / fechar a janela (Job Object) | IMPLEMENTED; **Windows pendente** |
| Ciclo de vida da URL | muda a cada inicialização; quem tem o link acessa enquanto a janela estiver aberta | documentado |

## 7. Riscos residuais

- **RT-06** (token em `localStorage`): continua; atenuado por M-04. Correção completa = cookie HttpOnly (DEFERRED, mudança de contrato do frontend).
- **Exposição pública por padrão**: qualquer pessoa com o link alcança cadastro e login; não há lista de convidados. Decisão do CTO (§9).
- `npm audit` de desenvolvimento: 2 críticas (vitest/tinypool) e 1 alta (vite), não expostas em produção (RT-02).
- Node **v26** no Windows (fora das LTS testadas na nuvem: v22). Nada falhou por isso, mas é variável não controlada.
- AEGIS AE-01/AE-02 abertos (outro sistema; não executar como administrador antes de corrigir).
- Reconhecimento de áudio medido só com sinais sintéticos; R-005 físico pendente.

## 8. Pendências BLOQUEANTES (exigem uma ação do CTO)

1. Rodar **`VALIDAR_ONTABS_WINDOWS.bat`** (duplo clique, sem administrador). Executa, com evidência: `npm ci`, `tsc`, lint,
   2× vitest, build, E2E no Chrome, 3 ciclos do inicializador **com túnel**, porta ocupada, órfãos e Job Object.
2. Se tudo passar: **`ENTREGAR_ONTABS_GIT.bat`** (só faz commit se a validação acima passou inteira; arquivos de um
   manifesto revisado; push sem force; grava recibo).
3. **Human Gate**: merge de `recovery/core-remediation` em `main` (PR no GitHub), depois validação pós-merge.

Fora do commit, por segurança (ficam só no PC): baseline de segurança do Windows, inventário e achados do AEGIS,
`vercel.json` e `.github/workflows/` (origem anterior a esta missão; decisão do CTO), `*.tsbuildinfo`, `artifacts/`.

## 9. Definição de Pronto (§15)

| # | Critério | Estado |
|---|---|---|
| 1 | Repositório local e remoto reconciliados | local VERIFIED · remoto UNKNOWN (sem fetch nesta missão) |
| 2 | Alterações do usuário preservadas | **VERIFIED** (conferência de hash antes e depois de cada gravação) |
| 3 | Capacidades classificadas com verdade | IMPLEMENTED: a verificação separada achou V-01, V-02 e V-08 depois desta marcação (corrigidos); revisão humana pendente |
| 4 | Achados críticos/altos do OnTabs resolvidos | IMPLEMENTED: altos da verificação separada (V-01 a V-04) corrigidos na nuvem; Windows pendente |
| 5 | Sem bloqueios funcionais inexplicados | **VERIFIED** (todas as falhas nativas explicadas) |
| 6 | Build e testes nativos no Windows | BLOCKED |
| 7 | E2E e adversarial completos | nuvem VERIFIED · túnel e Windows BLOCKED |
| 8 | Inicializador de duplo clique verificado | BLOCKED |
| 9 | Quick Tunnel verificado | BLOCKED |
| 10 | Ciclo de vida estável | IMPLEMENTED |
| 11 | Documentação e evidências | IMPLEMENTED (falta a parte nativa) |
| 12–15 | Commit, push, merge, pós-merge | BLOCKED |
