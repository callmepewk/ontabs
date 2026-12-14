# Diretiva 007 · P0 — Inventário funcional por recurso

Data: 2026-12-11. Base: código real (`recovery/core-remediation` @ `1350deb` + trabalho não commitado das Diretivas 004–006), sondas executadas e evidências anteriores.

**Regra deste documento:** um recurso não é "implementado" porque há tela ou função com aquele nome. Cada recurso é decomposto nas subcapacidades que o músico espera, e cada uma é classificada pela evidência.

**Fontes de evidência:**
- **SONDA** = `scripts/inventory/probeFunctionalInventory.mts`, com sinais **sintéticos** de corda dedilhada (Karplus-Strong com altura compensada) e ruído com semente. Saída em `docs/engineering/evidence/2026-12-11_directive007/functional_probes_synthetic.json`. Prova lógica e limites de projeto; **não** prova precisão com instrumento real.
- **CÓDIGO** = leitura do código, com arquivo e linha.
- **TESTE** = teste automatizado existente.
- **E2E** = navegador real (Chrome/Playwright, nuvem).

**Legenda:**
- ✔ funciona, com evidência;
- ◐ parcial ou com limite declarado;
- ✘ ausente ou defeituoso;
- ⛔ bloqueado (exige o mundo físico ou uma decisão sua).

**Ambiente:** nuvem Linux. Nada aqui foi executado no Windows nativo nem com instrumento físico.

---

## 1. Ouvinte Ativo (`ActiveListenerWidget.tsx`, `engine/activeListener.ts`)

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Captura o áudio do microfone | ◐ | CÓDIGO: `getUserMedia` com eco, supressão de ruído e ganho automático **desligados** (correto para instrumento). Nunca exercitado com microfone real ⛔ |
| Processa só no navegador, sem envio | ✔ | CÓDIGO: `AnalyserNode` local; nada é enviado ao servidor |
| Identifica a frequência | ✔ (sintético) | SONDA: E1 a E5 corretos, erro ≤ 1,4 cents com e sem desafinação de −20/+15 cents |
| Reconhece a oitava | ✔ (sintético) | SONDA: oitava correta de E1 a E5. TESTE: `evaluateGuidedPitch` distingue WRONG_OCTAVE |
| Graves extremos (B0 do baixo de 5 cordas, 30,9 Hz) | ✘ | SONDA: **não detecta**. A janela de 2048 amostras (46 ms) e a frequência mínima de 35 Hz não alcançam B0. O preset "Baixo 5 cordas" oferece essa corda como alvo. O detector "com desambiguação" devolve lixo (A#4) |
| Distingue ruído de nota | ◐ | SONDA: ruído branco → 0 de 150 quadros com nota falsa. **Zumbido de rede de 60 Hz** (comum em captação) → nota falsa D#6. Não há calibração de ruído ambiente nem detecção de ataque: só um portão fixo de RMS (0,008) e de clareza (0,35) |
| Desambiguação de harmônicos | ◐ | CÓDIGO: `detectTunerPitchWithHarmonicDisambiguation` existe, mas **o widget não a usa** (usa autocorrelação direta) |
| **Alvo da prática guiada (nota/corda/casa da tab)** | **✘ defeito grave** | CÓDIGO (`ActiveListenerWidget.tsx:146`): o alvo só é lido de `note.strings[]`. **Nenhuma** das 32 tabs com notas no armazenamento usa esse formato: todos os importadores (MIDI, ASCII, MusicXML, conversão) gravam `stringNumber`/`fret`. Resultado: **todo alvo vira "C4, corda livre"**. Além disso, usa a afinação padrão, não a da tab (Drop D errado) |
| Acompanha o tempo (timing) | ✘ | CÓDIGO: declarado como `NOT_EVALUATED` desde a 004 (não há medição de tempo) |
| Identifica a posição (corda/casa) tocada | ✘ | Não implementado. Só a altura é medida; a posição é ambígua por natureza (a mesma nota existe em várias cordas) |
| Avalia acorde executado | **✘ defeito** | SONDA, 5 de 8 casos errados: C+F# conta como "MATCH" de C; C maior conta como "MATCH" de **Cm**; **C#m** tocado corretamente vira "variação criativa" (a fundamental é lida como `slice(0,1)` e perde o acidente); B maior conta como "MATCH" de Bdim. A regra aceita "tem a fundamental + qualquer outra nota" |
| Reconhece qual acorde está soando | ✘ | SONDA: **1 de 12** acertos na janela de 2048 amostras usada pelo widget; 6 de 12 com 8192. Erros típicos: tríade lida como acorde de 7ª ou 9ª (C→Cmaj7, G→Gmaj9). O casamento de modelos não tem preferência pela tríade |
| Feedback útil ao músico | ◐ | CÓDIGO: mensagens claras ("oitava errada: tocou X, alvo Y"), mas viciadas pelo defeito do alvo |
| Calibração | ◐ | Só o lá de referência (A4) é ajustável. Não há calibração de latência nem de ruído |
| Perda de dispositivo / permissão negada | ✘ | CÓDIGO: não há tratamento de `track.onended` nem de `devicechange`. Permissão negada mostra a mensagem crua do navegador (geralmente em inglês) |
| Medição de falsos positivos e negativos | ⛔ | Exige o R-005 |
| **Status do recurso** | **PARTIALLY COMPLETE**, com 2 defeitos que invalidam a prática guiada e a avaliação de acordes | |

## 2. Afinador (dentro do Ouvinte Ativo; não há tela própria)

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Estimativa estável de frequência | ✔ (sintético) | SONDA: E1–E5, ≤ 1,4 cents. Estabilidade ao longo do tempo (suavização) **não** implementada: o valor é recalculado a cada quadro de vídeo |
| Nota e oitava | ✔ (sintético) | idem |
| Desvio em cents | ✔ | CÓDIGO: contra a nota mais próxima ou a corda selecionada |
| Afinações suportadas | ◐ | Presets fixos: guitarra padrão, Drop D, baixo de 4 e de 5 cordas. **Não** usa a afinação da tab aberta; o B0 do baixo de 5 cordas falha |
| Calibração (A4) | ✔ | 430–450 Hz |
| Feedback em tempo real | ✔ (código) | Latência real ⛔ (R-005) |
| **Status** | **IMPLEMENTED** (sintético) / físico **BLOCKED** | |

## 3. Metrônomo — **dois metrônomos diferentes**

| Subcapacidade | Motor `MetronomeEngine` (player de tab e Play) | Metrônomo próprio do Ouvinte Ativo |
|---|---|---|
| BPM | ✔ | ✔ |
| Agendamento preciso | ✔ lookahead de 100 ms no relógio de áudio | ✘ `setInterval` (sujeito a atraso do navegador) |
| Fórmulas de compasso | ◐ 4/4, 3/4, 2/4, 6/8 | idem |
| 6/8 musicalmente correto | ✘ 6 tempos iguais, acento só no 1 (o 6/8 pede acentos no 1 e no 4) | ✘ |
| Subdivisões | ✘ a opção existe (`setSubdivision`), mas **não produz som algum** | ✘ |
| Acentos configuráveis | ✘ só o tempo 1 | ✘ |
| Contagem inicial (count-in) | ✘ | ✘ |
| Mudanças de tempo | ✘ | ✘ |
| Tap tempo | ✔ | — |
| **Status** | **PARTIALLY COMPLETE** | |

## 4. Acordes

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Reconhecimento por áudio | ✘ | ver §1 (1/12) |
| Identificação a partir de notas (`detectChordFromNotes`) | ◐ | existe; sem bateria de testes contra referência |
| Diagramas | **✘ defeito** | CÓDIGO (`ChordDiagramWidget.tsx`): sem casas, desenha sempre `x02210` (desenho de Lá menor) **para qualquer acorde** |
| Inversões e voicings alternativos | ✘ | Não há gerador de posições alternativas |
| Diagramas por instrumento | ✘ | Só 6 cordas (baixo e ukulele recebem diagrama de guitarra) |
| Som e tempo corretos | ◐ | toca as frequências do acorde via SoundFont; o voicing não vem da tab |
| **Status** | **PARTIALLY COMPLETE** | |

## 5. Levada (strumming)

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Derivada das notas da tab, com direção (pêndulo) | ✔ | Diretiva 004; TESTE `strummingDerivation` |
| Proveniência visível | ✔ | selo DERIVED_FROM_NOTES / GENRE_PRESET |
| **Sem evidência → nenhuma levada inventada** | **✘ viola a 007 §5/§7** | SONDA: sem notas, "Garota de Ipanema" recebe "Bossa Nova João Gilberto" **pelo título**, e qualquer outra música recebe "Balada Folk". Esse preset também **vai para o arquivo ASCII exportado** |
| Variação por seção | ✘ | um padrão por música |
| Acentos e subdivisões | ◐ | grade de 8 ou 16; acentos não medidos |
| **Status** | **PARTIALLY COMPLETE** (substituição por gênero precisa sair) | |

## 6. Fingerstyle

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Padrão de dedilhado | **✘ viola a 007** | CÓDIGO: `getSongFingerpickingPattern` escolhe pelo **título** ("angie" → padrão Travis/"Blackbird"; "carinhoso"/"odeon" → choro) |
| Separação baixo/melodia | ✘ | não implementado |
| Vozes simultâneas na tab | ◐ | o modelo aceita notas simultâneas; não há conceito de voz |
| Atribuição de dedos (p-i-m-a) | ✘ | — |
| Reprodução correta | ◐ | toca as notas da tab |
| **Status** | **DEFERRED / com conteúdo inventado a remover** | |

## 7. Técnicas

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Representação na tab (h, p, slide, bend, vibrato, palm mute, harmônico) | ✔ | modelo + ASCII + MusicXML (006) |
| Detecção a partir da trajetória de altura | ◐ | SONDA: bend ✔, vibrato ✔, nota estável sem falso positivo ✔; **slide de 3 casas → "bend" + "slide"** (confusão) |
| Detecção a partir do áudio da conversão | ✘ | o fluxo de conversão não chama a detecção de técnicas |
| Reprodução das técnicas | ◐ | não verificado auditivamente |
| Incerteza explícita | ✘ | a detecção não devolve confiança |
| **Status** | **PARTIALLY COMPLETE** | |

## 8. Digitação / localização no braço (`fretOptimization.ts`)

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Nota → corda/casa respeitando a afinação | ✔ | Diretiva 004 + TESTE |
| **Notas simultâneas (acorde) em cordas distintas** | **✘ defeito grave** | SONDA: o Mi maior aberto (E2 B2 E3 G#3 B3 E4) vira `6/0, 6/7, 5/7, 5/11, 2/0, 2/5`, com **duas notas na corda 6 e duas na 5 ao mesmo tempo**. Fisicamente impossível. O otimizador trata o acorde como sequência. Afeta a conversão de áudio e a importação MIDI de acordes |
| Abertura da mão | ✘ | a abertura de 11 casas não foi penalizada |
| Posições alternativas | ◐ | o algoritmo escolhe uma; não oferece alternativas |
| **Status** | **PARTIALLY COMPLETE** (monofônico ✔; acordes ✘) | |

## 9. Reprodução de áudio e instrumentos

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Distinguir gravação original × amostra × síntese | ◐ | `audioSourceTruth.ts` define os rótulos, mas **nenhuma tela o usa** |
| Player da tab | ✔ | toca as notas da tab via SoundFont, com fallback para síntese física |
| Áudio enviado pelo usuário sincronizado com a tab | ✘ | o player da tab não toca `song.audioUrl`; o áudio do usuário só é guardado e servido |
| **"Arranjo" do OnTabs Play** | **✘ viola a 007 §5** | CÓDIGO (`instrumentArrangementEngine.ts`): sem acordes na tab, usa **progressões fixas por título** ("ipanema" → Fmaj7–G7–Gm7–Gb7; "satisfaction" → E5–A–D…), apesar do cabeçalho dizer "zero hardcode de títulos". Bateria genérica de 4/4 (bumbo no 1 e 3, caixa no 2 e 4) e levada de gênero. É um arranjo inferido a partir de acordes, apresentado como "faixa" da música |
| Gravação oficial | ◐ | só link de busca para Spotify, Apple Music e YouTube Music (correto quanto a direitos) |
| **Status** | **PARTIALLY COMPLETE**, com conteúdo inventado a rotular ou remover | |

## 10. Play-along (player sincronizado)

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Tab + cursor + metrônomo sincronizados | ✔ | E2E das Diretivas 004/005 |
| Velocidade | ✔ | `playbackRate` |
| Loop A-B | ✔ | CÓDIGO |
| Controle por seção | ◐ | as seções existem no modelo; a maioria das tabs não tem seções |
| Faixas por instrumento / partes isoladas | ✘ | só no Play, com o "arranjo" genérico (§9) |
| Sincronia com o áudio original | ✘ | §9 |
| **Status** | **PARTIALLY COMPLETE** | |

## 11. OnTabs Play

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Teclado | ✔ | TESTES `playEngine`, `gameplayExperienceE2E` |
| Gamepad | ◐ | código + teste simulado; sem controle físico ⛔ |
| Toque | ◐ | código; sem celular real ⛔ |
| **Instrumento real** | ✘ | **nenhuma entrada de microfone no Play** |
| Janelas de tempo, pontuação, combo | ✔ | perfeito 35 ms (padrão); TESTE |
| Calibração por método de entrada | ✘ | não há ajuste de latência |
| Progresso salvo | ◐ | `localStorage` por música e dificuldade (não sincroniza com a conta) |
| **Status** | **PARTIALLY COMPLETE**; instrumento real **BLOCKED** | |

## 12. Catálogo

| Subcapacidade | Estado | Evidência |
|---|---|---|
| Busca e filtro | ✔ | `LibraryPage` → `/api/songs?search&instrument` |
| Publicação ciente de direitos (451) | ✔ | Diretiva 005, E2E |
| **Conteúdo musical utilizável público** | ✘ | **0 músicas com tab** para o visitante; 5 registros só de catálogo |
| Versões áudio ↔ simbólico | ✘ | não modelado |
| Variantes de instrumento e afinação | ◐ | uma tab por música |
| Prévia funcional | ◐ | demos de domínio público no conversor |
| Uploads privados separados | ✔ | Diretivas 005/006 |
| Explicação de conteúdo indisponível | ✔ | tela com o motivo (451) |
| **Status** | **BLOCKED** por decisão de catálogo (HD-*) | |

## 13. Importação, conversão, exportação

| Formato / fluxo | Estado |
|---|---|
| MusicXML, MIDI, ASCII | **VERIFIED** (ida e volta, Diretivas 004–006) |
| Áudio → tab | ◐ detecção monofônica local; acordes caem no defeito do §8; sem fila, cancelamento ou retomada |
| Guitar Pro | DEFERRED (viável com alphaTab) |
| Recuperação de processamento interrompido | ✘ |

## 14. Instrumentos — cobertura real

| Família | O tipo aceita? | Representação | Reprodução | Prática | Status |
|---|---|---|---|---|---|
| Guitarra / violão | ✔ | corda/casa/técnicas | ✔ SoundFont | ◐ (defeitos §1, §8) | PARTIALLY COMPLETE |
| Baixo (4) | ✔ | ✔ | ✔ | ◐ | PARTIALLY COMPLETE |
| Baixo (5) | ✔ | ✔ | ✔ | ✘ B0 não detectado | PARTIALLY COMPLETE |
| Ukulele | ✔ | ✔ | ✔ | ◐ | PARTIALLY COMPLETE |
| **Piano / teclado** | `Instrument` aceita `piano`, `keyboard` | ✘ **não há configuração**: a tab é corda/casa; não existem mãos, pedal nem pauta | ◐ timbre de piano | ✘ | **não suportado** |
| **Bateria** | aceita `drums` | ✘ sem mapa de peças nem membros | ◐ bateria sintética genérica | ✘ | **não suportado** |
| **Sopros (sax)** | aceita `saxophone`, `alto_sax`, `tenor_sax` | ✘ sem transposição nem extensão | ◐ | ✘ | **não suportado** |
| Voz | aceita `vocals` | ✘ | — | ◐ modo vocal no Ouvinte | não suportado |

> Pela 007 §6, aceitar o nome no tipo **não** é suporte. Hoje o OnTabs é um produto para **instrumentos de cordas com trastes**. Piano, bateria e sopros precisam de modelo, reprodução e prática próprios, ou devem sair da interface até existirem.

## 15. Jornadas da 007 §10 — situação de partida

| # | Jornada | Situação | Bloqueio principal |
|---|---|---|---|
| 1 | Onboarding | ✘ | não existe |
| 2 | Achar música utilizável | ✘ (visitante) | catálogo vazio (decisão sua) |
| 3 | Entender a estrutura | ◐ | as seções raramente existem |
| 4 | Ouvir o áudio | ◐ | só síntese das notas; o áudio do usuário não toca na tab |
| 5 | Ver e tocar acordes | ✘ | diagrama errado sem casas; reconhecimento 1/12 |
| 6 | Ver e tocar tab | ✔ | — |
| 7 | Trocar instrumento ou afinação | ◐ | afinação na importação; prática ignora a da tab |
| 8 | Importar áudio | ◐ | acordes ✘ (§8) |
| 9 | Importar notação simbólica | ✔ | MIDI, ASCII, MusicXML |
| 10 | Converter e exportar sem perda não documentada | ◐ | levada de gênero vai para o ASCII (§5) |
| 11 | Afinador | ◐ | físico ⛔ |
| 12 | Metrônomo | ◐ | subdivisão muda, count-in ausente |
| 13 | Praticar com o Ouvinte Ativo | ✘ | defeito do alvo (§1) |
| 14 | Fingerstyle e técnicas | ✘ | §6, §7 |
| 15 | Play-along sincronizado | ◐ | sem áudio original |
| 16 | OnTabs Play | ◐ | sem instrumento real |
| 17 | Salvar e retomar prática | ◐ | o Play salva local; o Ouvinte não salva sessão |
| 18 | Recuperar processamento interrompido | ✘ | sem fila nem retomada |
| 19 | Uploads privados e dados da conta | ◐ | API ✔ (006); sem tela |
| 20 | Celular e desktop | ✘ não verificado | só 4 regras `@media` no projeto inteiro |

**Conclusão do P0:** das 20 jornadas, **2 funcionam ponta a ponta** (6 e 9). Há **cinco defeitos de correção musical confirmados**:
1. alvo da prática guiada;
2. avaliação de acorde;
3. digitação de acordes;
4. diagrama padrão;
5. graves extremos no afinador.

Há também **três pontos que violam a 007** por inventar conteúdo:
1. levada por gênero;
2. dedilhado por título;
3. arranjo por título.

Esses oito itens são a primeira fila do P1, antes de qualquer redesenho de tela.

---

## 16. Situação depois da primeira rodada do P1 (mesma data)

Corrigido **só nos motores** (sem redesenho de telas), cada item com teste que **reprova no código anterior**:
- `p1_tests_against_OLD_code.txt`: 38 reprovam; os 6 que passam são casos de não regressão e testes sem relação com as correções;
- `p1_tests_against_NEW_code.txt`: 44/44.

| Defeito do P0 | Correção | Evidência |
|---|---|---|
| Alvo da prática guiada = "C4, livre" | `buildGuidedPracticeTargets`: lê `stringNumber`/`fret` (e o formato legado), usa a **afinação da tab**, e não inventa alvo para nota sem posição | teste + **E2E no Chrome**: tab em Drop D mostra "D2 · Corda 6, Casa 0" (`e2e/01_pratica_guiada_drop_d.png`) |
| Avaliação de acorde (5/8 errados) | `parseChordSymbol` (acidentes, qualidades, baixo "/X"); nota fora do acorde reprova; a terça é obrigatória; sétima ausente = voicing simplificado; `confidence = null` (era número inventado) | 13 casos + sonda 8/8 |
| Duas notas na mesma corda em acordes | otimizadores guloso e global passam a tratar **eventos simultâneos** (±20 ms) como um shape: uma corda por nota, abertura limitada; custo idêntico para frases de uma nota | 13 voicings (abertos e com pestana) × 2 otimizadores; Mi maior sai `022100` |
| B0 não detectado | piso de f0 de 35 → 27 Hz. **Abaixar o piso revelou um defeito no detector**: a normalização da autocorrelação inflava a "clareza" (ruído virava nota em ~29% dos quadros). O detector foi trocado por **NCCF** (correlação normalizada) com escolha do primeiro pico (MPM) | sonda: E1–E5 e B0 corretos, erro máx. **0,2 cents** (antes 1,4), ruído 0/150; custo 3,3 contra 2,9 ms por quadro; suíte inteira verde |
| Diagrama fixo de Lá menor | sem casas: mostra as notas do acorde e "diagrama indisponível" | E2E: "C#m · C# · E · G# · diagrama indisponível" |
| Levada por gênero e título | sem evidência = **desconhecida**; nada vai para o ASCII exportado | teste + E2E: "Levada: não identificada…" |
| Dedilhado por título | removido (retorna nada até existir derivação das notas) | teste |
| Arranjo do Play por título | sem acordes na tab: **sem harmonia nem baixo inventados**; os buffers trazem `provenance`; a tela passa a dizer "acompanhamento **sintetizado pelo OnTabs**… não é a gravação nem o arranjo original" (antes: "gravação oficial em segundo plano", "atenua instrumento da gravação") | teste de render; a tela do Play **não** foi exercitada em E2E (rótulo verificado só por tipo e build) |

**Achados novos durante o P1** (registrados, não corrigidos):
1. O Play trata URLs `/api/media/audio/song_*` (uploads do usuário) como "sintético" e nunca toca o áudio enviado. Além disso, o `fetch` iria sem autenticação.
2. Na tela da tab, o rodapé mostra "Afinação: e B G D A E" (padrão) numa tab em Drop D.
3. O selo "Validação Física do Instrumento: ✓ Tablatura 100% válida e ergonomicamente compatível" aparece **sem** validação física: é texto de marketing.
4. O seletor "Toque do seu jeito" oferece **Bateria** e **Saxofone**, famílias sem suporte (§14).
5. O zumbido de rede (60 Hz) é detectado como B1. É a altura física correta, mas não é nota: falta calibração de ruído ambiente.
6. O reconhecimento de acorde por áudio continua 1/12 (janela de 2048) e 6/12 (8192). Não foi mexido nesta rodada; precisa de priorização das tríades e de dataset licenciado.

Itens 2–4 são do P3 (UX). Os itens 1, 5 e 6 seguem no P1/P2.
