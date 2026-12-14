# ONTABS — COMPETITIVE REVERSE ENGINEERING REPORT (MANDATO 6.0)
## Engenharia Reversa de Padrões Arquiteturais da Indústria Musical e Projetos de Referência

**Autoridade:** Founder / CEO / CTO / Principal Architect — `@callmepewk`  
**Coordenação:** Antigravity Twin  
**Execução:** CTO Runner  
**Auditoria:** Gap Finder + UX Runners + Active Listening  
**Status Constitucional:** `REJECTED — NOT HOMOLOGATED`  

---

## 1. INTRODUÇÃO E OBJETIVO

A arquitetura do OnTabs 5.x sofria de um desacoplamento crônico: cada tela operava com relógios temporais desconexos, os dados de acordes eram laços repetitivos hardcoded e a alternância entre a Highway e a Tablatura exibia um parágrafo estático de texto em vez dos componentes reais.

Para superar esse ciclo, executamos engenharia reversa nas soluções consagradas do mercado musical em 5 domínios fundamentais.

---

## 2. ANÁLISE DE ENGENHARIA REVERSA POR DOMÍNIO

### 2.1. Domínio A: Renderização, Edição e Notação de Tablatura (AlphaTab & MuseScore)

| Software / Projeto | Modelo de Dados e Abstração | Mecanismo de Sincronização | Lições & Aplicação no OnTabs |
| :--- | :--- | :--- | :--- |
| **AlphaTab (Open Source C# / TS)** | Modelo hierárquico: `Score` -> `Track` -> `Staff` -> `Bar` -> `Voice` -> `Beat` -> `Note`. Cada nota possui corda (`string`), casa (`fret`), ligaduras (`tie`), técnicas (`hammer`, `pull`, `bend`, `slide`). | Possui relógio mestre (`MidiPlayer`) com emissão de eventos `tick` mapeados para coordenadas X/Y de cada compasso renderizado no canvas/SVG. | **Adoção no OnTabs:** A tablatura não pode ser uma lista plana de notas soltas. Deve ser estruturada em `Measures` (Compassos) com subdivisão estrita (ex.: 4/4 a 120 BPM = 2.0s por compasso, 16 subdivisions de 0.125s). |
| **MuseScore (GPLv3 C++)** | Árvore musical baseada em durational elements (Chords, Rests) alinhados a segmentos de tempo. Suporte estrito a compasso, armadura de clave e anacruse. | Scheduler baseado em buffers PCM com lookahead fixo no driver ALSA/WASAPI/CoreAudio. | **Adoção no OnTabs:** O cursor de leitura (scrubhead) precisa interpolar suavemente entre compassos sem reconstruir o DOM. |
| **Guitar Pro (GPX / GP5 / GP7)** | Formato binário proprietário com pistas dedicadas para afinação por corda, capo, diagramas de acorde com numeração de dedos (`finger`) e símbolos de palhetada (Downstroke/Upstroke). | Motor RSE (Realistic Sound Engine) com amostras PCM multi-velocidade por instrumento. | **Adoção no OnTabs:** A tablatura deve conter explicitamente a afinação de cada corda (ex.: E2, A2, D3, G3, B3, E4) e os acordes devem trazer as posições reais dos dedos para os voicings da música. |

---

### 2.2. Domínio B: Separação de Stems e Acompanhamento Instrumental (Demucs v4, RoFormer & Moises)

| Arquitetura / Modelo | Metodologia | Desempenho e Limites Físicos | Diretriz Mandatória no OnTabs |
| :--- | :--- | :--- | :--- |
| **HTDemucs v4 (Meta AI - MIT)** | Híbrido Transformer + U-Net operando simultaneamente no domínio temporal e espectral (STFT). Separa 4 stems: `drums`, `bass`, `vocals`, `other`. | SDR (Signal-to-Distortion Ratio) de ~9.0 dB em vocais e ~8.5 dB em bateria. O stem `other` contém guitarras, teclados, sopros e efeitos somados. | **Diretriz Mandatória:** O stem `other` NUNCA é tratado como guitarra solo isolada. O OnTabs declara com verdade quando uma faixa tem stems reais e quando não tem. |
| **BS-RoFormer (Band-Split RoFormer)** | Band-split transformer com Rotary Position Embeddings. Estado-da-arte atual em isolamento de vocais e redução de vazamento (bleed). | Altíssimo custo computacional (exige GPU com 8GB+ VRAM e inferência em lotes de 10s). | **Diretriz de Escalabilidade:** A separação neural deve ser assíncrona em backend com cache permanente de áudio estéreo 44.1kHz. Em runtime no navegador, o cliente consome os buffers estéreo pré-separados. |
| **Moises / BandLab Playback** | Player multitrack web: 4 a 5 faders sincronizados conectados a um único `AudioContext.destination` através de `GainNode` individuais. | Solo/Mute por canal com comutação de ganho em rampa exponencial (`exponentialRampToValueAtTime`) de 15ms para evitar cliques digitais. | **Adoção no OnTabs:** Implementação do `StemsMixer` conectado diretamente à reprodução da Highway, permitindo atenuar a guitarra da música e colocar a execução do usuário em primeiro plano com 0 latency. |

---

### 2.3. Domínio C: Detecção de Altura, Transcrição Polifônica e Otimização no Braço (Basic Pitch & Dijkstra)

| Projeto | Algoritmo | Precisão e Latência | Aplicação no OnTabs |
| :--- | :--- | :--- | :--- |
| **Spotify Basic Pitch (Apache 2.0)** | Rede neural convolucional leve com estimação de probabilidade de nota (`note onset`) e contorno de pitch polifônico contínuo. | Excelente para cordas acústicas dedilhadas e guitarra limpa. Detecta harmônicos e suprime oitavas duplicadas. | **Pipeline de Transcrição:** Utilizado para gerar a malha inicial de notas da gravação master com limiar de confiança (`confidenceThreshold >= 0.65`). |
| **Fretboard Graph Optimizer (Dijkstra)** | Modelagem do braço do instrumento como um grafo direcionado acíclico (DAG). Nós = pares (corda, casa). Arestas = esforço biomecânico humano (distância em casas + mudança de corda + abertura dos dedos). | Custo temporal $O(N \cdot K^2)$ onde $K \le 4$ posições possíveis por nota. Encontra o caminho de menor esforço físico para a mão esquerda. | **Já integrado no OnTabs:** O algoritmo de Dijkstra mapeia notas para o braço minimizando saltos desnecessários, gerando tablaturas ergonomicamente viáveis e confortáveis para o guitarrista/baixista. |

---

### 2.4. Domínio D: Gameplay Rítmico, Lookahead Scheduling e Highway (Clone Hero & Chris Wilson Web Audio Pattern)

| Mecanismo | Problema Técnico | Solução Consagrada pela Indústria | Implementação no OnTabs 6.0 |
| :--- | :--- | :--- | :--- |
| **Relógio Musical Mestre (AudioContext vs RAF)** | `setInterval` e `requestAnimationFrame` sofrem de jitter severo (10ms a 50ms) no navegador, gerando atrasos em notas e descompasso auditivo. | **Lookahead Scheduler (Chris Wilson Pattern):** O relógio de áudio (`ctx.currentTime`) roda no hardware de som com precisão de microssegundos. Um laço periódico de 25ms agenda notas futuras para daqui a `0.1s` diretamente no buffer do Web Audio. | **Adoção no OnTabs:** Todas as notas e cliques do metrônomo são agendados via `ctx.currentTime` com lookahead de 100ms. A renderização visual (Highway e Tablatura) usa interpolação para casar perfeitamente com a saída auditiva. |
| **Highway & Hit Window (Clone Hero / Rocksmith)** | Janelas de julgamento de acerto de nota (`Perfect`, `Great`, `Good`, `Miss`). | Janela simétrica: `Perfect` = ±35ms, `Great` = ±70ms, `Good` = ±110ms. Notas sustentadas (`holds`) mantêm verificação contínua no input manager. | **Adoção no OnTabs:** Pistas mapeadas para a afinação real das cordas. Ao acertar, a amostra PCM real do instrumento é disparada imediatamente com volume 1.0. |

---

### 2.5. Domínio E: Integração Unificada de Visualizações (TabsPlay All-in-One Viewport)

* **Problema anterior:** A interface possuía telas isoladas (`/play` vs `/tab`). Se o usuário quisesse consultar o acorde ou a tablatura detalhada durante a reprodução, precisava sair do jogo, perder o andamento e voltar à estaca zero.
* **Solução de Referência (Guitar Pro / Soundslice):** Um viewport musical único com abas de perspectiva:
  1. **Aba 1: Highway Rítmica (Game Mode)** — Para prática dinâmica e leitura temporal de notas em cascata.
  2. **Aba 2: Tablatura Partitura Completa (Sheet & Editor)** — Visualização compasso a compasso com playhead sincronizado em tempo real, capacidade de clique para inspeção e edição.
  3. **Aba 3: Diagramas de Acordes Reais (Chords & Voicings)** — Desenho do braço da guitarra com posições exatas dos dedos nos acordes da música.
  4. **Aba 4: Padrão Rítmico & Batidas (Strumming Pattern)** — Direção das palhetadas (Down/Up/Ghost Chuks) mapeadas no tempo.
  5. **Aba 5: Mixer de Stems & Banda (Multitrack Faders)** — Controle de volume, Mute e Solo para Vocais, Bateria, Baixo e Harmonia.
* **Garantia Arquitetural:** A comutação entre essas abas **não interrompe o áudio, não reinicia a música e não perde a posição temporal**.
