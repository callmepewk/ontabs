# D011 — Auditoria da realidade do produto

**Missão:** ONTABS-D011-PRODUCT-REALITY-RECOVERY · **Base auditada:** `bf10366` (candidato aprovado na D008–D010)
**Branch de implementação:** `product/d011-reality-recovery` (criado a partir de `bf10366`; o candidato original não foi alterado). Código final aprovado pelo Red Team: `53e2410`
**Ambiente da auditoria:** OnTabs real em execução (backend Node `src/server/server.ts` servindo o `dist/` de produção) com banco **temporário**, cópia dos dados reais (57 usuários, 56 músicas, 87 tablaturas, 3 repertórios). O banco real não foi aberto para escrita: SHA-256 conferido antes e depois (`sha256sum -c` → OK).
**Navegador:** Google Chrome 158 via Playwright 1.64.1, contexto limpo a cada rodada. Node 22.23.5.

> Hierarquia de evidência usada: experiência real no navegador > evidência de execução > implementação verificada > E2E > unitários > documentação > declaração de agente. Nada abaixo foi classificado como VERIFIED só por renderizar ou responder 200.

## 1. O que o usuário relatou × o que foi observado (antes, em `bf10366`)

| Relato | Observado no navegador real (antes) | Evidência |
|---|---|---|
| Todas as páginas acessíveis sem login | **Confirmado.** Visitante anônimo abriu `/converter`, `/library`, `/setlists`, `/settings`, `/play`, `/tab/:id`. `/api/songs`, `/api/setlists`, `/api/practice` respondiam **200 `[]`** ao anônimo (dados de "visitante"), e havia 1 conversão grátis sem conta. | `baseline_bf10366/route_audit.json`, `anon__library.png`, `anon__setlists.png`, `anon__converter.png` |
| O mesmo "teclado MIDI" em várias páginas | **Confirmado em essência.** Todo "Tocar" abria a **Highway 3D**: 5–6 pistas coloridas tocadas com teclas do computador (A S D J K L), no estilo Guitar Hero, para qualquer música e qualquer instrumento. Não existia braço do instrumento em lugar nenhum do app. | `baseline_bf10366/play_highway_padrao_antes.png`, `auth__play.png` |
| O produto esperado não está implementado | **Parcialmente confirmado.** Tablatura, AlphaTab, editor em grade e exportação existiam; mas a conversão duplicava notas, acordes só eram exibidos (sem identificação/edição), e várias telas mostravam dados inventados (letra "Pachelbel Canon", "Gravação Oficial", progressão diatônica fictícia, tom/BPM deduzidos do título). | Seções 3–4 e `ROOT_CAUSE_REGISTER.md` |
| Testes anteriores não pegaram isso | **Confirmado.** Os E2E anteriores cadastravam uma conta e checavam telas/APIs; nenhum testava acesso anônimo a páginas como falha, nenhum tocava música e media áudio, nenhum verificava corda/casa. | `ROOT_CAUSE_REGISTER.md` RC-07 |

## 2. O que efetivamente existia (classificação do baseline)

| Capacidade | Classificação em `bf10366` | Observação |
|---|---|---|
| Sessão por cookie HttpOnly + CSRF (RT-06) | REAL | Mantida; continua aprovada na passada adversarial (37/37). |
| Proteção de rotas | **AUSENTE** | `App.tsx` sem guarda; servidor servia o SPA para qualquer caminho; APIs aceitavam visitante. |
| Logout pela interface | **AUSENTE** | A API `/api/auth/logout` existia; não havia botão. |
| Conta demo | AUSENTE | — |
| Tablatura (grade + AlphaTab) | REAL / PARCIAL | Renderização e edição de nota existiam; a altura do som usava sempre a afinação padrão (Drop D soava errado); falha ao salvar era engolida; o alternador "Notação/Grade" só mudava a cor do botão (DECORATIVO). |
| Braço do instrumento | **AUSENTE** | Nenhum componente de braço. |
| Play | PARCIAL / SUBSTITUTO GENÉRICO | Highway como padrão universal; a tab "sintetizada" inventava casas (`midiPitch % 12`); a 6ª pista não tinha tecla; o rótulo mostrava teclas diferentes das que funcionavam. |
| Conversão de áudio | PARCIAL | Decodificação e detecção de altura reais (no navegador, local); segmentação por grade de tempo → **cada nota sustentada virava várias** (arpejo de 4 notas → 8); tom/BPM "deduzidos" de palavras do título quando não havia arquivo. |
| Acordes | DECORATIVO | Diagramas só exibidos; conversão não gerava acordes; sem edição; clique no diagrama não tocava; Play mostrava progressão diatônica **inventada** pela tonalidade. |
| Playback | REAL / PARCIAL | Síntese real via WebAudio; mudar a velocidade tocando fazia o cursor saltar; loop sem trecho útil. |
| Exportação (.txt, .mid, .musicxml, PDF, JSON) | REAL | Confirmada com conteúdo editado (ver REAL_E2E_EVIDENCE). |
| Repertórios | REAL | Criar/adicionar/excluir funcionam e persistem. |
| Catálogo do sistema | BLOQUEADO POR POLÍTICA | Músicas do catálogo respondem 451 (direitos não verificados) — correto, mas deixava o usuário sem conteúdo para experimentar. |

## 3. O que foi corrigido/construído (resumo — detalhes em IMPLEMENTATION_TRACEABILITY.md)

1. **Autenticação de verdade:** servidor responde 302 → `/login?next=` para páginas protegidas sem sessão e **401** nas APIs de produto; frontend com `RequireAuth`; botão **Sair da conta** (barra lateral e Configurações); `/login` e `/register` com sessão ativa levam ao app; página 404 real.
2. **Conta demo permanente** `demo@ontabs.local` / `1234`, criada/reconciliada automaticamente a cada inicialização, com conteúdo musical original, isolada e restrita.
3. **Braço do instrumento** (guitarra 6 cordas, baixo 4/5, etc.) como visão padrão do Play e acompanhando a tablatura: corda/casa reais, nota atual, próximas notas, clique identifica e toca a nota.
4. **Conversão por ataque:** uma nota por ataque; sem duplicação; sem valores inventados pelo título.
5. **Acordes reais:** identificados a partir das notas (na conversão e por botão no editor), editáveis (cifra, início, excluir, adicionar), tocáveis, persistidos ao salvar.
6. **Remoção de dados fabricados** em Play/HUD/motor universal (letra, gravação oficial, progressão inventada, nome de levada).
7. **Playback:** velocidade sem salto, loop com trecho padrão de 2 compassos, afinação real da tab no som.
8. **Automação:** `ontabs-ops` ganhou `demo check|reset`, `e2e` (jornada + rotas) e `full-qa`.

## 4. O que ainda é limitado ou não foi verificado (declarado, não escondido)

| Item | Estado | Motivo |
|---|---|---|
| Transcrição polifônica (acordes tocados juntos no áudio) | LIMITADO | A conversão é **monofônica por ataque** (uma nota por ataque, a de maior confiança). Acordes dedilhados são lidos; acordes batidos no áudio viram uma nota por ataque. Declarado na interface e aqui. |
| "Ouvinte Ativo & Afinador" (microfone) | NÃO VERIFICADO no E2E | Exige microfone real; sem dispositivo no navegador automatizado. Requer verificação manual no Windows. |
| "Equalizador de Estudo" (tab) e "Mixer de Stems" (Play) | NÃO VERIFICADO | Não fazem parte da jornada exigida. O "Mixer de Stems" da **tab** não controlava nada e virou um controle de volume real (verificado, PLAY-05). |
| Importação por link ("Validar Link") e conectores | NÃO VERIFICADO | Dependem de serviços externos; fora do caminho local. |
| Validação no Windows real e QA pelo Quick Tunnel | **PENDENTE** | Precisa do PC do usuário (duplo clique). Instruções em `AUTOMATION_AND_QA_GUIDE.md`. |
| Áudio audível no alto-falante | PARCIAL | Provado o **sinal** na saída (RMS medido no nó de destino do WebAudio); a audição real depende do dispositivo do usuário (checagem manual no Windows). |
