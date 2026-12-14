# OnTabs — Ledger de Execução da Diretiva 004 (2026-12-11)

Ledger autoritativo desta execução. Complementa, sem reescrever, `FINAL_HOMOLOGATION_REPORT.md`, `EVIDENCE_LEDGER.*` e `ONTABS_2027_HUMAN_GATES.md` desta pasta.
Agente: Claude (app Claude, sessão em nuvem ligada ao Windows `desktop-o690geu` pelo Claude Desktop).
**Classificação final: PARTIALLY COMPLETE.** Merge remoto **NÃO executado** (ver §8).

---

## 0. Ambiente e acesso (Fase 0)

| Item | Estado verificado |
|---|---|
| Repositório | `C:\Users\pedro\OneDrive\Desktop\ontabs-app`, branch `recovery/core-remediation`, HEAD `1350deb` (9 commits locais à frente de `origin/main` = `1948239`, nunca enviados) |
| Trabalho local não commitado preservado | 14 arquivos modificados + não rastreados (mandatos 30–60, 25+ scripts). Nenhum foi revertido. Antes de gravar, conferi por SHA-256 que cada arquivo editado estava idêntico ao snapshot. |
| Execução | Shell Linux (VM do Claude Desktop) sobre a pasta ligada; testes, build e navegador rodaram numa cópia exata no container da nuvem (Chrome real). Os `node_modules` locais são de Windows e não rodam na VM. |
| Push / merge | **BLOCKED pelo ambiente**: a VM só permite clone/fetch do GitHub (`git push --dry-run` → HTTP 403 "only git clone, git fetch…"). |
| Commit local | Não feito: a VM não pode apagar os arquivos de lock do git sem permissão de exclusão, e o merge estava bloqueado de qualquer forma (§8). |
| Arquivo temporário deixado | `artifacts/claude_transfer/ontabs_local_snapshot.tgz` (32 MB, cópia usada para os testes). Pode ser apagado. |

## 1. Ecossistema de agentes (Fase 1)

| Agente | Instalado | Conectado a esta sessão | Operacional | Testado aqui | Executa comandos | Acessa o repo | Evidência |
|---|---|---|---|---|---|---|---|
| Claude (esta sessão) | — | sim | sim | sim | sim (VM + nuvem) | sim | este ledger |
| **JIMI** (`Desktop\JIMI`) | **sim** (Python, `START_JIMI.cmd` → `core/lifecycle/startup.py --daemon`) | **não** | **UNKNOWN agora**: último boot no log em 2026-12-08 12:36; web em `127.0.0.1:5000` (bind só em loopback) | não | sim, pelo próprio design (DesktopAdapter/PyAutoGUI) | não verificado | `jimi_system.log`, README |
| Gemini | via `JIMI/core/agent_adapters/gemini_adapter.py` | não | UNKNOWN | não | — | — | código do adapter |
| **Stelline** | **não encontrada** | não | não | não | — | — | `AppData\Local\AneStelline` só contém `startup-test/` com dois logs **vazios** (2026-10-09); nada em `AppData\Local\Programs` |
| Antigravity (agente que escreveu os mandatos 30–60) | indícios (`.gemini/antigravity/brain` codificado nos scripts) | não | — | — | — | — | `scripts/verifyMandate60FullExperienceE2E.ts` |

Não criei nenhuma conexão entre agentes. Um auditor **independente** não estava disponível: a auditoria adversarial abaixo foi feita pelo mesmo agente que implementou e **não conta como certificação independente** (Diretiva 004 §9).

Credenciais vistas por nome e **não abertas**: `JIMI/.env.local`, `.cloudflare_ai_gateway_token`, `.jimi_session_token`, `.secp-adapter.json`.

## 2. Skills e automações

| Fonte | Conteúdo | Relevância para o OnTabs |
|---|---|---|
| `JIMI/.agents/skills` | 50 SKILL.md de governança (contexto, GitHub, engenharia, validação, agentes, assistente pessoal, produto, ciência) | Reuso de processo (delivery-gate, evidence-validation, git-state-governance, human-decision-gate). **Nenhuma** é de música, áudio, DSP ou tablatura. |
| `ontabs-app/scripts` | `verifiabilityEngine.ts` (`npm run verify:*`), `gapFinder`, 25+ `verify*E2E.ts` | Reutilizados. Os E2E codificam Chrome de Windows e caminhos do Antigravity; rodei-os trocando só o executável. |
| `.github/workflows/` (não rastreado) | CI preparado, nunca executado no remoto | — |
| `scripts/start_tunnel.ps1` + `vite.config.ts` (`host 0.0.0.0`, `allowedHosts .trycloudflare.com`) | Exposição pública do dev server por túnel | Risco de segurança se usado com dados reais (§6) |

Lacuna de capacidade real: faltam skills de domínio musical (transcrição, tablatura, levada). Não criei nenhuma nesta execução: a prioridade foi corrigir defeitos verificáveis.

## 3. Reconciliação com o trabalho anterior

O patch de 2026-12-11 (feito por mim sobre o `1948239` do GitHub) **NÃO deve ser aplicado** neste repositório. O local já tem modelo canônico (`canonicalMusicModel.ts`), sintetizador (`instrumentSynthesizer.ts`, `soundfontBank.ts`), mapeamento de cordas 1:1, `getUserMedia` real e reprodutor sincronizado. Aplicar o patch criaria motores paralelos, o que a Diretiva 004 §3 proíbe. Dele aproveitei só as correções ainda ausentes aqui: RC-6 (faixa de f0) e RC-7 (afinação).

## 4. Mudanças feitas (REQUISITO → IMPLEMENTAÇÃO → TESTE → EVIDÊNCIA)

| # | Severidade | Requisito / defeito | Arquivo(s) | Teste (reprova sem a correção?) | Evidência |
|---|---|---|---|---|---|
| C1 | **Alta (segurança)** | IDOR: `POST /api/tabs` deixava qualquer usuário sobrescrever tabs alheias (inclusive do catálogo `system`) e tomar a posse | `src/server/routes.ts` | `securityHardening.test.ts` › *blocks IDOR overwrite* — **sim, reprova sem** | vitest |
| C2 | **Alta (falso positivo)** | Prática guiada afirmava "perfeita e **no tempo correto**" com `timingStatus` fixo em `'ON_BEAT'`; oitava errada contava como acerto | `ActiveListenerWidget.tsx`, `activeListener.ts` (`evaluateGuidedPitch`) | `directive004Regressions.test.ts` | vitest |
| C3 | **Alta (Jornada B)** | Levada escolhida **pelo título** (busca de substring), nunca pelas notas; o padrão default era mostrado como "a levada" de qualquer música | `strummingPattern.ts` (`deriveStrummingPatternFromNotes`, `resolveStrummingPattern`, `provenance`), `StrummingPatternWidget.tsx`, `SynchronizedTabPlayer.tsx`, `tabExport.ts` | `strummingDerivation.test.ts` (5) | E2E: `midi_import/03_levada_medida_na_tab.png` (levada derivada "D . D U . U D U", 100%) e escala sem acordes rotulada "sugestão por gênero — não medida" |
| C4 | **Alta (Jornada G)** | Nenhum formato simbólico era importável (só exportação) | `src/engine/midiImport.ts` (novo: SMF 0/1, running status, mapa de andamento, canal 10, limites de tamanho), `ConverterPage.tsx` (aceita `.mid/.midi`) | `midiRoundTrip.test.ts` (10) | E2E navegador: `midi_import_e2e_report.json` (8/8 alturas iguais, arquivo corrompido rejeitado com mensagem) |
| C5 | Média | `exportToMidi` ignorava a afinação da tab (Drop D exportava alturas erradas) | `tabExport.ts` (`resolveTabTuningMidi`) | `midiRoundTrip.test.ts` — **sim, 3 reprovam sem** | vitest |
| C6 | Baixa (defensiva) | Ordem Note-Off/Note-On no mesmo tick | `tabExport.ts` | Teste de nota repetida **passa também sem a mudança** (o sort do V8 é estável e as notas já chegam ordenadas); mudança defensiva, não bug comprovado | — |
| C7 | Média | Otimizador de digitação ignorava a afinação (`_tuningNotes`) | `fretOptimization.ts` | `directive004Regressions.test.ts` | vitest |
| C8 | Média | `extractFrameNotes` preso em 70–1000 Hz: E1/A1 do baixo irreconhecíveis na análise de quadros | `audioAnalysis.ts`, `activeListener.ts` | `directive004Regressions.test.ts` (prova o gap e a correção) | vitest |
| C9 | Média (segurança) | Separação de stems validava a entrada **depois** de checar o Python: sem runtime, caminho inexistente/traversal virava `BLOCKED` sem validação | `stemSeparation.ts` | `securityHardening.test.ts` (reprovava antes) | vitest |
| C10 | Higiene | Teste dependente de PyTorch/Demucs reprovava em máquina sem o runtime | `instrumentPipelines.test.ts` | agora **pula explicitamente** com motivo | vitest |

Resultado: `tsc -b` limpo · `vite build` OK · **vitest 416 aprovados, 1 pulado, 0 reprovados** (antes: 390 aprovados, 2 reprovados) · eslint: 1 erro pré-existente em `scripts/verifyUiRoutesE2E.ts` (não rastreado, fora do escopo).

## 5. Jornadas da Diretiva 004 §8

Níveis de evidência: **AUT** = teste automatizado · **SIN** = sinal sintético · **NAV** = navegador real · **REAL** = áudio real gravado · **FIS** = instrumento físico · **HUM** = audição humana.

| Jornada | Status | Evidência | O que falta |
|---|---|---|---|
| A — Importar → tablatura | **PARCIAL** | MIDI: AUT + NAV (C4). Áudio: testes existentes (`realAudioConversionE2E`, `transcriptionBenchmark` F1 ≥ 0,66–0,70 em fixtures) | Acurácia de transcrição de áudio contra ground truth independente fora das fixtures do próprio projeto. MusicXML, Guitar Pro e ASCII **não importáveis**. |
| B — Acordes e ritmo → levada → reprodução | **PARCIAL** | C3: levada derivada das notas (AUT + NAV); reprodução da levada já existia (`playStrummingStrokeAudio`) | Levada a partir de **áudio** (onsets de batida) não existe; a direção da mão é inferida (pendular), não medida. |
| C — Instrumento isolado | **PARCIAL** | Existentes: sintetizadores por instrumento, troca de afinação, `SynchronizedTabPlayer` | **HUM** (timbre) não feito |
| D — Tocar junto | **PARCIAL** | E2E existente (mandato 60) passa: highway/tab/acordes/levada/mixer, salto para 176 s | A faixa usada tem tab **escrita por script**, não transcrita (§7, F3) |
| E — Active Listener | **BLOCKED (FIS)** | C2/C8 (AUT) | Microfone + instrumento físico: impossível a partir da nuvem. Roteiro R-005 em §9. |
| F — OnTabs Play | **PARCIAL** | Testes existentes `gameplayExperienceE2E`, `playEngine`, `highwayInteractiveFidelity` (AUT) e rota OK (NAV) | Calibração de latência e jogabilidade com controlador ou instrumento real não verificadas aqui |
| G — Conversão e interoperabilidade | **PARCIAL → MIDI VERIFICADO** | Ida e volta MIDI (AUT + NAV), incluindo afinação alternativa | MusicXML/ASCII/GP: só exportação |
| H — Falhas e recuperação | **PARCIAL** | MIDI vazio/não-MIDI/truncado/trilha corrompida (AUT + NAV); stems com caminho inválido (AUT) | Perda de dispositivo, sessão interrompida, URL não suportada: não exercitados nesta execução |

## 6. Segurança

- C1 (IDOR) e C9 corrigidos.
- **Aberto (médio):** `vite.config.ts` expõe o dev server em `0.0.0.0` e aceita `*.trycloudflare.com` (`scripts/start_tunnel.ps1`). O servidor de desenvolvimento não deve ficar publicamente acessível com dados reais.
- **Aberto (baixo):** scripts E2E com caminhos pessoais codificados (`C:/Users/pedro/.gemini/antigravity/brain/...`).

## 7. Achados abertos que exigem decisão humana (bloqueiam o merge)

| ID | Severidade | Achado | Evidência |
|---|---|---|---|
| **F1** | **Alta (jurídico)** | 19 obras comerciais protegidas (Rolling Stones, Beatles, Pink Floyd, Jobim, Chico Buarque, Elis, Caetano, Men I Trust, Khruangbin…) estão em `PUBLIC_PLAYABLE_CATALOG` sob `EDUCATIONAL-FAIR-USE`. "Fair use" não é figura da Lei 9.610; tablaturas e cifras completas costumam exigir licença das editoras. Não sou advogado: precisa de revisão jurídica. | `data/music-library/catalog.json` |
| **F2** | **Alta (jurídico)** | "Carinhoso" está marcado `BR-PUBLIC-DOMAIN-LEI-9610`, mas Pixinguinha morreu em 1973 (domínio público só em 2044, art. 41) e a letra de João de Barro (falecido em 2006) segue protegida | idem |
| **F3** | **Alta (integridade)** | A tab "canônica integral" de "It's Our Love" (418 notas) foi **gerada por script com formas de acorde escritas à mão**, mas a música está marcada `verificationStatus: 'VERIFIED_FULL'`. O contrato `Tab` não tem **nenhum campo de proveniência** (as 31 tabs têm origem desconhecida). | `scripts/buildCompleteItsOurLove227s.ts`, `data/ontabs-store.json` |
| F4 | Média | Contrato `TabNoteEvent.strings` usado com dois sentidos: lista de cordas (domínio/exportadores) e fret-por-índice-de-corda (`ActiveListenerWidget`) | `types/domain.ts`, `ActiveListenerWidget.tsx` |
| F5 | Média | `exportToAsciiTab` (e possivelmente MusicXML) usam a afinação padrão no cabeçalho, mesmo com tab em afinação alternativa | `tabExport.ts` |
| F6 | Licença | `HG-01` já registrado: pesos HDemucs `CC BY-NC-SA 4.0` | `ONTABS_2027_HUMAN_GATES.md` |

Não alterei nem apaguei catálogo ou tabs: remover ou rerrotular conteúdo é decisão de produto e jurídica (Human Gate).

## 8. Decisão de merge (Diretiva 004 §11.1)

**Merge NÃO executado.** As condições 2 (jornadas críticas passando), 3 (sem bloqueador alto), 10 (licenciamento revisado) e 11 (auditoria independente) **não** estão satisfeitas: a Jornada E está BLOCKED por falta de instrumento físico, F1–F3 estão abertos e não houve auditor independente. Além disso, o push está tecnicamente bloqueado neste ambiente.

## 9. Próxima ação exata

1. Na sua máquina (terminal próprio, não a VM): revisar `git diff` dos arquivos da §4 e commitar numa branch nova, separando as minhas mudanças do trabalho não commitado dos mandatos 30–60.
2. Decidir F1–F3 (jurídico e produto): remover ou rerrotular obras protegidas; adicionar `provenance` ao contrato `Tab` e rebaixar `VERIFIED_FULL` onde não houver evidência.
3. **R-005, validação física:** Chrome em `localhost`, fones, instrumento afinado com afinador externo. Na Tab → Ouvinte Ativo, prática guiada: (a) cada corda solta (guitarra E2 A2 D3 G3 B3 E4; baixo E1 A1 D2 G2); (b) a mesma nota uma oitava acima (deve dar "oitava errada"); (c) nota 20¢ desafinada (FLAT/SHARP); (d) nota sustentada por 4 s. Anotar esperado / exibido / cents / tempo até exibir / acertos em 5 tentativas, e o dispositivo de entrada. Só com esses dados a Jornada E vira VERIFIED.
4. Só então reavaliar as condições de merge.
