# ONTABS — MANDATO CTO 4.1: MODELO CANÔNICO DE COMPREENSÃO MUSICAL
## `OntabsCanonicalMusicGraph` — Arquitetura de Grafo Relacional e Master Timeline

**Projeto:** OnTabs (`callmepewk/ontabs`)  
**Data:** 07 de Novembro de 2026  
**Auditor Responsável:** Antigravity Twin & CTO Runner  

---

## 1. CONCEITO FUNDAMENTAL

O OnTabs abandona formalmente o modelo simplista de tratar música como uma sequência arbitrária de acordes disparados por um temporizador fixo.

A nova arquitetura adota o **`OntabsCanonicalMusicGraph`**, um grafo estruturado de entidades musicais interligadas que representa a obra sonora em sua totalidade orgânica, preservando a rastreabilidade e a proveniência de cada nota, compasso, palavra cantada e pista de execução.

---

## 2. ESQUEMA DE ENTIDADES MÍNIMAS

```mermaid
erDiagram
    RECORDING ||--o{ AUDIO_ASSET : contains
    RECORDING ||--o{ STEM : separates_into
    RECORDING ||--o{ SECTION : structured_in
    RECORDING ||--o{ TEMPO_SEGMENT : timed_by
    STEM ||--o{ TRACK : maps_to
    TRACK ||--o{ NOTE_EVENT : contains
    TRACK ||--|| INSTRUMENT : played_by
    RECORDING ||--o{ CHORD : harmonized_by
    RECORDING ||--o{ LYRIC_SEGMENT : sung_with
    NOTE_EVENT ||--o{ ARTICULATION : performed_with
    RECORDING ||--o{ CHART : gameplay_projected
    CHART ||--o{ GAMEPLAY_EVENT : drives
    NOTE_EVENT }|--|| SOURCE_PROVENANCE : verified_by
```

### 2.1 Descrição das Entidades

1. **`Recording`:** A identidade fonográfica oficial da gravação (ISRC, título, artista, álbum, ano, duração exata em milissegundos).
2. **`AudioAsset`:** O arquivo de áudio master (taxa de amostragem, canais, bit depth, hash criptográfico SHA-256).
3. **`Stem`:** Pista isolada por separação de fontes (`vocals`, `drums`, `bass`, `guitar_lead`, `guitar_rhythm`, `keyboards`, `other`), com pontuação de isolamento (SDR) e nível de ruído/vazamento medido.
4. **`Instrument`:** Perfil acústico do instrumento físico executante (ex: Violão Aço Martin D-28, Fender Stratocaster Clean, Baixo Fender Jazz Bass 4c).
5. **`Track`:** Trilha instrumental individual associada a um stem e a um papel musical (Lead, Rhythm, Bassline, Drum Groove, Harmony).
6. **`Section`:** Segmento estrutural da música (Intro, Verso 1, Pré-refrão, Refrão, Ponte, Solo de Guitarra, Outro) com timestamps milimétricos de início e fim.
7. **`TempoSegment` & `MeterSegment`:** O Tempo Map canônico da gravação, registrando o andamento real em cada compasso (flutuações de BPM, ritardandos, acelerandos) e a fórmula de compasso (4/4, 3/4, 6/8, etc.).
8. **`Beat`:** Pulsos fundamentais (downbeats no tempo 1 e subdivisions nos tempos 2, 3, 4).
9. **`Chord`:** Evento harmônico com timestamp real de início e fim, frequência fundamental, baixo pedal, qualidade harmônica e posições recomendadas de digitação no braço.
10. **`NoteEvent`:** O átomo musical fundamental:
    - `timestamp`: Início absoluto em segundos (ex: `14.285s`).
    - `duration`: Duração em segundos (`0.650s`).
    - `midiPitch`: Altura MIDI exata (`60` = Dó 4).
    - `frequencyHz`: Frequência em Hertz (`261.63 Hz`).
    - `stringNumber`: Corda física recomendada (1 a 6).
    - `fret`: Casa física recomendada (0 a 24).
    - `velocity`: Dinâmica de execução estimada (0 a 127).
    - `stemSourceId`: ID do stem de onde a nota foi isolada.
11. **`Articulation`:** Técnica instrumental identificada (ex: `hammer-on`, `pull-off`, `slide`, `bend`, `palm-mute`, `vibrato`, `fingerstyle_rest_stroke`).
12. **`LyricSegment`:** Letra com timestamps no nível de palavra e letra fonética, associada ao stem vocal e aos timestamps de início e fim da emissão vocal real.
13. **`Chart`:** Mapeamento de jogo do TabsPlay, projetando os `NoteEvents` validados nas pistas (Lanes 1 a 5) sem simplificação desmedida e sem notas fantasma.
14. **`GameplayEvent`:** Ponto de interação do usuário com janela de acerto configurada (Perfect, Great, Good, Miss) vinculada ao relógio mestre (`SessionClock`).
15. **`SourceProvenance`:** Registro imutável da origem de cada dado.
16. **`ConfidenceRecord`:** Grau de certeza matemática da extração (0.0 a 1.0).

---

## 3. PROVENIÊNCIA DOS DADOS & TAXONOMIA OBRIGATÓRIA

Para garantir transparência radical e impedir qualquer dado fictício no OnTabs, todo e qualquer atributo no grafo deve receber uma etiqueta formal de proveniência:

- `SOURCE_DERIVED`: Extraído diretamente da gravação master por algoritmos validados de MIR ou separação de stems com confiança superior a 80%.
- `MODEL_INFERRED`: Gerado por modelo de inteligência artificial (transcrição polifônica, alinhamento forçado ou segmentação de seções) com índice de confiança anexado.
- `HUMAN_VERIFIED`: Auditado e corrigido manualmente por músico ou pelo CTO Pedro Henrique.
- `ARRANGED`: Arranjo musical derivado formalmente de partitura canônica licenciada.
- `SYNTHETIC`: Dado gerado por motor de teste ou demo acústica autorizada.
- `UNKNOWN`: Estado padrão transitório para dados não verificados. **É expressamente proibido apresentar dados UNKNOWN como definitivos.**

---

## 4. O MASTER AUDIO SESSION CLOCK

Todos os elementos do OnTabs — áudio do stem, animação a 60fps do canvas da Highway, iluminação de acordes, destaque de palavras na letra e detecção de inputs do teclado/gamepad — sincronizam-se por meio de uma única fonte de verdade temporal: o **`SessionClock`**:

$$\text{currentTime} = \text{audioContext.currentTime} - \text{sessionStartTime} - \text{latencyCompensation}$$

- **Zero Interval / Zero setTimeout:** Proibido o uso de `setInterval` para agendamento de eventos musicais.
- **Visual Jitter < 2ms:** Garantido pelo loop de `requestAnimationFrame` que consulta diretamente o relógio de hardware da placa de áudio.
- **Audio Lookahead Scheduling:** O motor pré-agenda notas no Web Audio Context com janela de 100ms de antecedência, eliminando qualquer risco de engasgo por oscilação na thread principal do navegador.
