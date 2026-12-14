# Diretiva 007 · P0 — Modelo de domínio musical e contratos por instrumento

Data: 2026-12-11. Status: **proposta de contrato**, a aprovar antes de ampliar a interface. Nada aqui foi implementado como modelo novo nesta etapa.

## 1. Situação atual (verificada no código)

Existem **quatro modelos musicais paralelos**, e só um chega ao usuário:

| Modelo | Arquivo | Usado por | Persistido? |
|---|---|---|---|
| **`Tab` / `TabNoteEvent` / `Song`** | `types/domain.ts` | **toda a UI, o BFF, os importadores e exportadores** | **sim** (store + API) |
| `CanonicalMusicModel` | `engine/canonicalMusicModel.ts` | motores internos (identidade de obra, mapa de tempo, faixas) | não |
| `IntermediateMusicalRepresentation` | `engine/intermediateRepresentation.ts` | motores de arranjo e pesquisa | não |
| `CanonicalMusicalEvent` | `engine/canonicalEvents.ts` | eventos gravados pelo Ouvinte Ativo, grade rítmica | não |

O que o modelo realmente persistido (`Tab`) **não** representa:
- compassos explícitos e fórmula por compasso (só `rhythm.timeSignature` global, em texto);
- mapa de tempo (um BPM único);
- vozes (baixo × melodia × acompanhamento);
- mãos (piano), peças de bateria e membros, transposição de sopros;
- função harmônica e progressão (`chords` é uma lista de nomes com instante);
- dinâmica além de `velocity`, articulação além das 8 técnicas de corda;
- **a distinção entre composição, arranjo, gravação, performance, notação e interpretação do usuário**.

Há proveniência na tab (Diretiva 005), mas não há **nível de evidência por fato musical**.

## 2. Princípios do contrato (da 007 §5)

1. Cada fato musical carrega o seu **nível de evidência**:
   - `MEASURED`: medido de um sinal (áudio ou microfone) com método e confiança;
   - `SYMBOLIC_SOURCE`: lido de notação importada (MIDI, MusicXML, ASCII, GP);
   - `USER_ASSERTED`: declarado pelo usuário;
   - `DERIVED`: calculado de forma determinística a partir de fatos acima, por exemplo a levada derivada das notas;
   - `SUGGESTED`: sugestão pedagógica, **sempre rotulada, nunca exportada como fato**;
   - `UNKNOWN`.
2. **Proibido:** inferir um arranjo inteiro a partir só de acordes; atribuir levada ou dedilhado por gênero ou título. Sem evidência, o campo fica `UNKNOWN`, e a UI diz "não sabemos" em vez de inventar.
3. Seis camadas distintas, cada uma com direitos próprios (ver `CATALOG_DECISION_REPORT_HD.md`):

| Camada | O que é | Exemplo de dado | Direito associado |
|---|---|---|---|
| Composição | obra abstrata: melodia, harmonia, forma | progressão, melodia | autor / editora |
| Arranjo | escolhas de instrumentação e voicing | partes por instrumento | arranjador |
| Gravação | áudio fixado | arquivo, ISRC | produtor fonográfico |
| Performance instrumental | o que um músico tocou | notas medidas do áudio | intérprete |
| Notação simbólica | uma transcrição | tab, MusicXML | transcritor ou editor |
| Interpretação do usuário | a execução ou edição do usuário | sessão do Ouvinte, tab editada | usuário |

## 3. Contrato proposto (v1) — tipos centrais

```ts
type Evidence = 'MEASURED' | 'SYMBOLIC_SOURCE' | 'USER_ASSERTED' | 'DERIVED' | 'SUGGESTED' | 'UNKNOWN';
interface Fact<T> { value: T | null; evidence: Evidence; confidence?: number; method?: string; sourceRef?: string }

interface MusicalWork {               // composição
  id: string; title: string; composers: Person[]; lyricists?: Person[];
  form?: Fact<SectionPlan[]>; key?: Fact<KeySignature>; harmony?: Fact<HarmonicEvent[]>;
}
interface Arrangement {               // arranjo de uma obra
  id: string; workId: string; parts: Part[]; arranger?: Person; evidence: Evidence;
}
interface Recording {                 // gravação (áudio)
  id: string; workId?: string; audioRef: string; isrc?: string; origin: 'ORIGINAL' | 'USER_UPLOAD' | 'SAMPLED_PLAYBACK' | 'SYNTHESIZED';
}
interface Timeline {                  // compartilhado por arranjo, gravação e notação
  measures: Measure[];                // compassos explícitos
  tempoMap: Fact<{ atMeasure: number; beat: number; bpm: number }[]>;
}
interface Measure { index: number; meter: { beats: number; unit: 2 | 4 | 8 | 16 }; startSec: number }
interface Part {                      // uma parte instrumental
  id: string; instrument: InstrumentContractId; role: 'MELODY' | 'HARMONY' | 'BASS' | 'RHYTHM' | 'PERCUSSION' | 'COUNTERMELODY';
  tuning?: string[]; transposition?: number; voices: Voice[];
}
interface Voice { id: string; events: NoteEvent[] }   // vozes simultâneas (fingerstyle, piano)
interface NoteEvent {
  onsetSec: number; durationSec: number; pitch: number;            // altura sempre explícita
  position?: InstrumentPosition;                                   // corda/casa, mão/dedo, peça de bateria…
  articulation?: Articulation[]; dynamic?: number; evidence: Evidence; confidence?: number;
}
type InstrumentPosition =
  | { kind: 'FRETTED'; string: number; fret: number; finger?: 0 | 1 | 2 | 3 | 4 | 'T' }
  | { kind: 'KEYBOARD'; hand: 'L' | 'R'; finger?: 1 | 2 | 3 | 4 | 5 }
  | { kind: 'DRUM'; piece: DrumPiece; limb?: 'RH' | 'LH' | 'RF' | 'LF' };
interface PerformanceSession {        // interpretação do usuário (Ouvinte Ativo / Play)
  id: string; partId: string; input: 'MICROPHONE' | 'KEYBOARD' | 'GAMEPAD' | 'TOUCH';
  calibration?: { latencyMs: number; noiseFloorDb: number; a4: number };
  events: { onsetSec: number; pitch?: number; matchedEventIdx?: number; pitchStatus?: string; timingErrorMs?: number }[];
}
```

**Migração sem ruptura:** `Tab` continua sendo o formato persistido. Um adaptador `tabToArrangement` / `arrangementToTab` cobre o caso de cordas com trastes, e os campos novos (compassos, vozes, evidência) entram como **opcionais**. Os quatro modelos atuais convergem para este, um consumidor por vez, cada passo com teste de ida e volta.

## 4. Contratos por família de instrumento

Para cada família, o contrato exige **representação + reprodução + caminho de prática validado**. Faltando qualquer um dos três, a família não é anunciada como suportada (007 §6).

| Família | Representação obrigatória | Regras de correção | Reprodução | Validação de prática | Hoje |
|---|---|---|---|---|---|
| **Guitarra / violão** (6 cordas, afinações alternativas) | corda/casa, voicing, técnicas, vozes (fingerstyle), baixo independente | 1 nota por corda por instante; abertura máxima de ~4–5 casas por posição (sem pestana: 4); casa ≤ 22–24; transições de posição custeadas; harmônico só em casas naturais | amostra de guitarra (SoundFont), técnicas audíveis | Ouvinte (altura, oitava, corda provável) + R-005 | PARCIAL: §8 do inventário (acordes impossíveis) |
| **Baixo** (4/5) | idem, monofônico predominante, duração e articulação | extensão B0/E1–G4; duração conta (groove) | amostra de baixo | afinador até **B0** (janela ≥ 8192 a 44,1 kHz) | PARCIAL: B0 falha |
| **Ukulele** | 4 cordas reentrantes (G4 C4 E4 A4) | a reentrância muda a regra de "corda mais grave" | amostra | idem | PARCIAL |
| **Piano / teclado** | duas mãos, polifonia, pedal, inversões, condução de vozes, pauta | abertura da mão ≤ 9ª–10ª; mão esquerda × direita | amostra de piano | entrada MIDI ou microfone polifônico (difícil) | **NÃO SUPORTADO** |
| **Bateria** | mapa de peças (GM), membros, subdivisão, acentos, viradas | membros independentes; dois eventos por membro impossíveis | kit amostrado | entrada MIDI (bateria eletrônica) ou onset por microfone | **NÃO SUPORTADO** |
| **Sopros / cordas friccionadas** | altura escrita × soada (Bb, Eb), extensão, articulação, fôlego ou arco | transposição obrigatória; extensão por instrumento | amostra | afinador monofônico + fraseado | **NÃO SUPORTADO** |

## 5. Critérios de aceite musical (para o P1)

| Regra | Teste exigido |
|---|---|
| Acorde nunca põe duas notas na mesma corda | propriedade sobre todos os voicings de um dicionário de referência |
| Afinação da tab é usada em prática, digitação e exportação | ida e volta com Drop D, Eb e Open D |
| Levada ou dedilhado sem evidência = `UNKNOWN` | sem notas → nenhum padrão; exportação sem padrão inventado |
| Diagrama de acorde sem casas = calculado ou "indisponível", nunca um desenho fixo | — |
| Avaliação de acorde: a qualidade (maior/menor/dim/7) é verificada, e notas fora do acorde reprovam | casos da sonda |
| Afinador cobre a extensão do instrumento escolhido | B0 para baixo de 5 cordas |
| Precisão real de altura e tempo | **somente** pelo R-005 e por datasets licenciados (BLOCKED) |
