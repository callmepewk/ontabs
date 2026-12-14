# ONTABS — ESPECIFICAÇÃO DE TIMELINE MUSICAL UNIFICADA (MANDATO 6.0)

## 1. Princípio da Autoridade Temporal Única

O OnTabs não permite relógios concorrentes. Toda reprodução é regida por uma única estrutura mestre:

```mermaid
flowchart TD
    AudioContextClock["Hardware Audio Clock (ctx.currentTime)"]
    SessionClock["SessionClock / Master Musical Timeline"]
    AudioContextClock --> SessionClock

    SessionClock --> AudioEngine["AudioEngine (Playback do Master / Stems / Silêncio)"]
    SessionClock --> MetronomeEngine["MetronomeEngine (Cliques 1600Hz / 900Hz)"]
    SessionClock --> GameEngine["GameEngine (Highway & Hit Detection)"]
    SessionClock --> TabSheet["Tab Sheet Player (Scrubhead Compasso a Compasso)"]
    SessionClock --> ChordsView["Chord Diagrams (Highlight do Acorde Ativo)"]
    SessionClock --> LyricsView["Synchronized Lyrics (Karaokê / Frase Musical)"]
```

## 2. Estrutura Canônica de Eventos Temporais

```typescript
export interface MusicalTimelineState {
  currentTimeSeconds: number;
  currentBarIndex: number;
  currentBeatIndex: number;
  currentSubdivision: number;
  activeSectionId: string;
  activeChordName: string;
  activeChordFrequencies: number[];
  isPlaying: boolean;
  bpm: number;
  timeSignature: '4/4' | '3/4' | '6/8';
}
```

## 3. Comportamento em Transições de Estado

1. **Pause:** Congela instantaneamente o `AudioContext` da faixa de acompanhamento, o timer do metrônomo e o movimento das notas na Highway.
2. **Resume:** Retoma a reprodução a partir da mesma posição de milissegundos sem rearmar notas passadas nem produzir estalos acústicos.
3. **Seek:** Reposiciona o buffer de áudio, atualiza a posição do scrubhead na tablatura, recalcula as notas ativas na Highway e destaca o acorde correspondente àquele timestamp.
4. **Comutação de Visualização (Highway <-> Tablatura <-> Acordes <-> Mixer):**
   - O áudio permanece tocando ininterruptamente.
   - O relógio de tempo não é reiniciado.
   - A visualização recém-aberta sincroniza imediatamente sua posição com `currentTimeSeconds`.
