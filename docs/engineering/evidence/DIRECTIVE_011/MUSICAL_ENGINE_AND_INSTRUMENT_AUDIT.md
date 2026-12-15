# D011 — Motor musical e interfaces de instrumento

## 1. Por que o "teclado MIDI" aparecia em todo lugar

Não havia um teclado de piano no código. O que o usuário via como "o mesmo teclado MIDI" era a **Highway 3D** do OnTabs Play: pistas coloridas com alvos, tocadas por teclas do computador (rótulos "A S D J K L"). Ela era:

1. o modo **padrão** de qualquer música e de qualquer instrumento (`learnMode` inicial = highway);
2. a **única** representação de "tocar" do produto: não existia braço de guitarra/baixo em nenhuma página;
3. alimentada por `ChartNote`, que só guarda a pista — **corda e casa eram descartadas**;
4. inconsistente: as teclas desenhadas não eram as que funcionavam, e a 6ª pista não tinha tecla.

Ou seja: componente compartilhado usado como substituto de uma interface de instrumento que **não tinha sido construída** (causas RC-04/05/06). O modo jogo foi **mantido** (é uma funcionalidade legítima de treino rítmico), mas deixou de ser o padrão e ganhou teclas corretas.

## 2. Interfaces de instrumento (agora)

| Interface | Onde | O que faz | Verificação |
|---|---|---|---|
| **Braço do instrumento** (`src/components/Fretboard.tsx`) | Play (aba padrão para instrumentos de corda) e página da tab | Desenha o braço com a afinação real (corda 1 em cima), casas até 12–24, marcações; nota soando em verde na corda/casa real, próximas notas (2 s) em contorno; "Agora: C4 (corda 2, casa 1)"; clique em qualquer casa toca a nota com o timbre do instrumento e mostra "Nota tocada: …" | TAB-01, PLAY-01 (sincronia braço × tab), PLAYPAGE-01 |
| Tablatura em grade (editor) | Tab | Notas por corda/casa no tempo; selecionar nota → casa, corda, técnica, duração; clique toca a nota na **afinação da tab** | EDIT-01, PERSIST-01 |
| Partitura (AlphaTab) | Tab | Notação + tablatura oficial; o alternador agora troca de verdade entre partitura e grade | EDIT-01 |
| Diagramas de acorde | Tab, Play | Diagrama (6 cordas) ou notas da cifra; clique **toca** o acorde (antes: nada) | — |
| Editor de acordes | Tab (modo editor) | Identificar pelas notas, renomear (cifra validada), mudar início, excluir, adicionar no cursor; salvar persiste | EDIT-01, PERSIST-01 |
| Modo jogo (pistas) | Play (aba "Modo Jogo (teclas do computador)") | Treino rítmico com teclado/gamepad; rótulos = teclas reais; 6ª pista = H | `fretboard.test.tsx` |

Instrumentos: guitarra/violão 6 cordas, baixo 4 e 5 cordas, ukulele e demais de `INSTRUMENT_CONFIGS` — o braço se adapta ao número de cordas e à afinação (provado com o baixo da demo em `/app/tab/tab_demo_baixo_i_v_vi_iv`, rota com braço de 4 cordas).

## 3. Cadeia de áudio

`INTERAÇÃO → EVENTO MUSICAL → MOTOR → SAÍDA`:

- Interação: clique em casa/nota/acorde, play da tab, play do Play.
- Evento: MIDI calculado de **afinação da tab + casa** (antes: afinação padrão).
- Motor: `playInstrumentNote(ctx, destino, instrumento, midi, duração, velocidade)` (síntese WebAudio local, sem serviço externo); polifonia natural (um nó por nota); duração e liberação pela nota.
- Saída: `AudioContext.destination`.

**Como foi medido (não só "o botão mudou")**: o E2E injeta, antes de carregar a página, uma sonda que liga um `AnalyserNode` a todo nó conectado ao `destination` e mede o RMS do sinal que vai para o dispositivo de saída a cada 20 ms.

| Medição | Resultado |
|---|---|
| Clique numa casa (tab) | pico RMS 0,109 |
| Play da tab | pico RMS 0,114; cursor em 1,67 s após 1,6 s; nota no braço = nota soando na tab (corda 2, casa 1) |
| Pausa | cursor parado (2,011 → 2,011 s) e **RMS 0** |
| Retomar | continua do ponto (2,011 → 2,65 s) |
| Velocidade 0,5× | taxa medida 0,493; salto ao trocar 0,11 s |
| Loop | volta ao início do trecho (8,91 → 3,03 s) |
| Clique no braço do Play | pico RMS 0,487 |

Limite honesto: isso prova **sinal na saída do WebAudio** no navegador. Que o som chega ao alto-falante depende do dispositivo; a verificação audível é um passo manual no Windows (ver guia de QA).

## 4. Conversão (áudio → tablatura)

| Etapa | Implementação | Estado |
|---|---|---|
| Upload e validação | Formato por magic bytes; tamanho; limites por plano; demo 10/h | REAL (existente) |
| Decodificação | `AudioContext.decodeAudioData` no navegador (local) | REAL |
| Tempo (BPM) | fluxo espectral → `estimateBpmFromFlux`, só com ≥ 6 ataques; senão "não identificado" | REAL (estimativa) |
| **Segmentação** | `transcribe()` (`src/engine/noteSegmentation.ts`): áudio acima de 32 kHz é reduzido à metade (mesmo resultado a 22,05/44,1/48 kHz); envelope RMS com janela de 1,5 período da nota mais grave e passo de 11,6 ms; ataque = subida ≥ ~3 dB sobre o vale, saída do silêncio **ou** surto de agudos (sinal derivado, mostra a palhetada mesmo com a corda soando); ≥ 70 ms entre ataques; altura 40 ms após o ataque e a cada 40 ms, com janela ≥ 4 períodos que nunca alcança o próximo ataque; mudança de altura sem ataque (legato) só com duas leituras iguais, energia própria e intervalo que não seja de parcial | **NOVO** — antes: uma nota por meio tempo (duplicava); refeito em 3 rodadas de Red Team |
| **Polifonia** | Em cada ataque, espectro por semitom antes × depois (o "antes" é o do primeiro ataque de um acorde batido corda a corda): ≥ 2 notas **novas** fora da série harmônica da fundamental, ou fundamental "fantasma" (sem energia própria) com ≥ 2 classes novas = acorde → o trecho vira **cifra** lida do áudio (`IDENTIFIED_FROM_AUDIO`, sem os harmônicos), não notas; confirmação 80 ms depois descarta ruído de palhetada; leituras graves sem energia própria e notas lidas nos primeiros ataques do mesmo acorde são descartadas | **NOVO** (Red Team F-02, N-03) |
| Altura | autocorrelação/crivo existente (`extractFrameNotes`); baixo usa 38 Hz de piso (E1 = 41 Hz) | REAL |
| Digitação (corda/casa) | `optimizeFretSequence` no servidor | REAL |
| **Acordes** | `identifyChordsFromNotes()` (`src/engine/chordsFromNotes.ts`): por compasso/meio compasso, classes de altura pesadas pela duração, tríades/tétrades/sus/power chord; linha melódica precisa de ≥ 3 classes e 90 % das notas no acorde; dedilhado de formato fixo conta como notas soando juntas; casas do diagrama vêm das notas reais; marcado `IDENTIFIED_FROM_NOTES` | **NOVO** |
| Saída editável | tab salva → editor (notas e acordes) → exportação | VERIFIED |
| Dados inventados | tom/BPM por palavras do título **removidos**; progressão diatônica inventada **removida** | corrigido |

Casos cobertos por teste (`noteSegmentation.test.ts`, 24 — inclui timbre de corda Karplus-Strong a 22,05/44,1/48 kHz: notas repetidas, linha de baixo E1–B1, riff, Ré aberto, tríades, terças, A5, legato): arpejo de 4 notas → exatamente 4; nota sustentada de 2 s → 1 nota; mesma nota atacada 2× → 2 notas; pausas; silêncio e ruído → nada; legato; baixo E1/A1 com harmônicos a 22,05/44,1/48 kHz → 2 notas; acordes batidos C–Am–G → 0 notas e 3 cifras; arpejo com cordas soando → as 7 notas certas. E2E: CONV-01..04.

**Limitação declarada (na tela do conversor e na tab):** as notas da tablatura vêm de trechos de **uma nota por vez**. Acorde batido no áudio vira **cifra** (quando a leitura é clara), não as notas de cada corda. Não há reivindicação de transcrição polifônica completa; casos testados são sintéticos (timbre com harmônicos e Karplus-Strong) — gravações reais com ruído, efeitos e vários instrumentos podem ter precisão menor. Limites medidos pelo Red Team (rodada 3, P3): semicolcheias de 100 ms não são transcritas; cliques fortes (metrônomo audível) podem partir uma nota longa; em material longo de uma nota só, ~1 trecho a cada 60 notas vira cifra; arpejos graves deixados soando podem gerar notas extras; a cifra lida do áudio às vezes erra a qualidade (Em → Bsus4).
