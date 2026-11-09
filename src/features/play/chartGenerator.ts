// ontabs-play/chartGenerator.ts
// Converte a tablatura real (TabEvent[]) do OnTabs em um GameChart jogável.
// Isto é o ponto de integração com o parser de tabs já existente no app:
// troque `tabEventsFromOnTabsTrack` pela função real que hoje gera a tab.

import { ChartNote, Difficulty, GameChart, TabEvent, SongSection } from './types';

interface GenerateOptions {
  songId: string;
  title: string;
  artist: string;
  album?: string;
  releaseYear?: number;
  bpm: number;
  bpmSource?: string;
  laneCount: 5 | 6;
  difficulty: Difficulty;
  durationSeconds: number;
  officialDurationSeconds?: number;
  officialUrl?: string;
  officialPlatform?: string;
  isrc?: string;
  rhythmStyle?: string;
  tuning?: string;
  instrument?: string;
  provenance?: 'USER_EXTRACTED' | 'SYNTHETIC_DEMO';
  lyrics?: Array<{ time: number; text: string }>;
  lyricsProvenance?: string;
  chords?: Array<{ name: string; timestamp: number; frequencies?: number[]; frets?: (number | string)[] }>;
  songKey?: string;
  sections?: SongSection[];
}

// Cada dificuldade define: densidade de notas mantidas, se aceita acordes,
// e se aceita sustains. Isso preserva fidelidade musical real (não é aleatório:
// sempre um subconjunto do que foi de fato tocado).
const DIFFICULTY_RULES: Record<Difficulty, { keepRatio: number; allowChords: boolean; allowSustain: boolean; minGapMs: number }> = {
  easy:   { keepRatio: 0.35, allowChords: false, allowSustain: true,  minGapMs: 260 },
  medium: { keepRatio: 0.6,  allowChords: true,  allowSustain: true,  minGapMs: 180 },
  hard:   { keepRatio: 0.85, allowChords: true,  allowSustain: true,  minGapMs: 110 },
  expert: { keepRatio: 1.0,  allowChords: true,  allowSustain: true,  minGapMs: 60  },
};

export function stringToLane(stringIndex: number, laneCount: number): number {
  // Mapeamento determinístico e livre de colisões entre cordas físicas e pistas da esteira:
  if (laneCount >= 6) {
    // Modo 6 Cordas Rocksmith 1:1:
    // Corda 6 (Mizão / Low E) -> Lane 0 (Vermelho - Grave)
    // Corda 5 (Lá)            -> Lane 1 (Amarelo)
    // Corda 4 (Ré)            -> Lane 2 (Azul)
    // Corda 3 (Sol)           -> Lane 3 (Laranja)
    // Corda 2 (Si)            -> Lane 4 (Verde)
    // Corda 1 (Mizinha / High E) -> Lane 5 (Roxo - Agudo)
    const normalized = Math.max(1, Math.min(6, stringIndex));
    return 6 - normalized;
  }

  // Modo 5 Pistas Arcade:
  // Mapeamento estrito por registro acústico. Corda 1 e Corda 6 NUNCA colidem na mesma pista:
  // Corda 6 (Low E) -> Lane 0 (Grave extremo)
  // Corda 5 (A)     -> Lane 1
  // Corda 4 (D)     -> Lane 2
  // Corda 3 (G)     -> Lane 3
  // Cordas 2 e 1    -> Lane 4 (Agudo extremo)
  if (stringIndex >= 6) return 0;
  if (stringIndex === 5) return 1;
  if (stringIndex === 4) return 2;
  if (stringIndex === 3) return 3;
  return 4;
}

export function generateGameChart(tabEvents: TabEvent[], opts: GenerateOptions): GameChart {
  const rules = DIFFICULTY_RULES[opts.difficulty];
  const sorted = [...tabEvents].sort((a, b) => a.timestamp - b.timestamp);

  const notes: ChartNote[] = [];
  let lastKeptMs = -Infinity;
  let keepCounter = 0;

  sorted.forEach((ev, i) => {
    const nowMs = ev.timestamp * 1000;

    // Filtro de densidade por dificuldade (mantém distribuição uniforme, não aleatória)
    keepCounter += rules.keepRatio;
    const shouldKeepByDensity = keepCounter >= 1 || sorted.length === 1;
    if (shouldKeepByDensity && keepCounter >= 1) keepCounter -= 1;
    if (!shouldKeepByDensity) return;

    // Evita notas grudadas demais para a dificuldade (jogabilidade real)
    if (nowMs - lastKeptMs < rules.minGapMs) return;

    const isChord = ev.strings.length > 1;
    if (isChord && !rules.allowChords) {
      // Em dificuldades baixas, acorde vira apenas a nota mais grave
      const lane = stringToLane(Math.min(...ev.strings), opts.laneCount);
      notes.push({
        id: `n${i}`,
        timestamp: ev.timestamp,
        lane,
        type: 'note',
        provenance: opts.provenance,
        midiPitch: ev.midiPitch,
        midiPitches: ev.midiPitches,
      });
    } else if (isChord) {
      const assigned = new Set<number>();
      for (const s of ev.strings) {
        let lane = stringToLane(s, opts.laneCount);
        if (assigned.has(lane)) {
          // Se a lane já estiver ocupada no acorde (ex: cordas 1 e 2 em modo 5 pistas),
          // desvia para a pista livre mais próxima para preservar todas as vozes do acorde
          let altLane = lane > 0 ? lane - 1 : lane + 1;
          while (assigned.has(altLane) && altLane > 0) {
            altLane--;
          }
          if (assigned.has(altLane)) {
            altLane = lane < opts.laneCount - 1 ? lane + 1 : lane;
            while (assigned.has(altLane) && altLane < opts.laneCount - 1) {
              altLane++;
            }
          }
          lane = altLane;
        }
        assigned.add(lane);
      }
      const lanes = Array.from(assigned).sort((a, b) => a - b);
      notes.push({
        id: `n${i}`,
        timestamp: ev.timestamp,
        lane: lanes[0],
        lanes,
        type: 'chord',
        provenance: opts.provenance,
        midiPitch: ev.midiPitch,
        midiPitches: ev.midiPitches,
      });
    } else if (ev.sustainMs && ev.sustainMs > 200 && rules.allowSustain) {
      notes.push({
        id: `n${i}`,
        timestamp: ev.timestamp,
        lane: stringToLane(ev.strings[0], opts.laneCount),
        type: 'sustain',
        duration: ev.sustainMs,
        provenance: opts.provenance,
        midiPitch: ev.midiPitch,
        midiPitches: ev.midiPitches,
      });
    } else {
      notes.push({
        id: `n${i}`,
        timestamp: ev.timestamp,
        lane: stringToLane(ev.strings[0], opts.laneCount),
        type: 'note',
        provenance: opts.provenance,
        midiPitch: ev.midiPitch,
        midiPitches: ev.midiPitches,
      });
    }

    lastKeptMs = nowMs;
  });

  return {
    songId: opts.songId,
    title: opts.title,
    artist: opts.artist,
    album: opts.album,
    releaseYear: opts.releaseYear,
    bpm: opts.bpm,
    bpmSource: opts.bpmSource,
    laneCount: opts.laneCount,
    difficulty: opts.difficulty,
    notes,
    durationSeconds: opts.durationSeconds,
    officialDurationSeconds: opts.officialDurationSeconds,
    officialUrl: opts.officialUrl,
    officialPlatform: opts.officialPlatform,
    isrc: opts.isrc,
    rhythmStyle: opts.rhythmStyle,
    tuning: opts.tuning,
    instrument: opts.instrument || 'guitar',
    provenance: opts.provenance,
    lyrics: opts.lyrics,
    lyricsProvenance: opts.lyricsProvenance,
    chords: opts.chords,
    songKey: opts.songKey,
    sections: opts.sections,
  };
}
