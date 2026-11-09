// src/engine/soloArrangementEngine.ts
// OnTabs Mandato CTO 3.1 — Motor de Arranjo Universal para Instrumento Solo
//
// Converte uma obra polifônica de banda completa (bateria, baixo, guitarra, teclados e voz)
// em um arranjo tocável, musicalmente coerente e ergonomicamente viável para instrumento solo
// (Violão Nylon, Violão Aço ou Guitarra Clean).
//
// Referência Canônica de Validação: Summer Sun (Common Saints) adaptada para Violão Solo.

import { UniversalLeadNote, UniversalSongProfile } from './universalMusicEngine';

export type SoloArticulation = 'pluck' | 'strum_down' | 'strum_up' | 'thumb_bass' | 'palm_mute' | 'rest';

export interface SoloNoteEvent {
  timestamp: number;
  stringNumber: number; // 1 (Mizinha) a 6 (Mizão)
  fret: number;
  midiPitch: number;
  durationSeconds: number;
  articulation: SoloArticulation;
  dynamicVelocity: number; // 1 a 127
  voiceType: 'bass_line' | 'melody' | 'harmony_fill';
}

export interface SoloGuitarArrangement {
  songId: string;
  title: string;
  instrument: 'acoustic_guitar_nylon' | 'acoustic_guitar_steel' | 'electric_guitar_clean';
  bpm: number;
  durationSeconds: number;
  timeSignature: string;
  notes: SoloNoteEvent[];
  measuresCount: number;
}

// Afinação padrão EADGBE em MIDI (Mizão E2 = 40, Mizinha E4 = 64)
const STANDARD_GUITAR_BASES = [64, 59, 55, 50, 45, 40]; // Cordas 1 a 6

export class SoloArrangementEngine {
  private static instance: SoloArrangementEngine | null = null;

  private constructor() {}

  static getInstance(): SoloArrangementEngine {
    if (!SoloArrangementEngine.instance) {
      SoloArrangementEngine.instance = new SoloArrangementEngine();
    }
    return SoloArrangementEngine.instance;
  }

  /**
   * Adapta qualquer música da biblioteca em um arranjo tocável de violão solo (fingerstyle / híbrido).
   */
  generateSoloArrangement(
    profile: UniversalSongProfile,
    targetInstrument: 'acoustic_guitar_nylon' | 'acoustic_guitar_steel' | 'electric_guitar_clean' = 'acoustic_guitar_nylon'
  ): SoloGuitarArrangement {
    const bpm = Math.max(40, profile.bpm);
    const secondsPerBeat = 60 / bpm;
    const durationSeconds = Math.max(8, profile.durationSeconds);
    const beatsPerMeasure = profile.rhythm.timeSignature === '3/4' ? 3 : 4;
    const secondsPerMeasure = secondsPerBeat * beatsPerMeasure;
    const totalMeasures = Math.ceil(durationSeconds / secondsPerMeasure);

    const soloNotes: SoloNoteEvent[] = [];
    const chords = profile.chords.length > 0 ? profile.chords : [
      { name: 'C', root: 'C', quality: 'maj', timestamp: 0, frequencies: [261.63], midiNotes: [48, 52, 55] },
    ];

    // Mapeia notas melódicas existentes por timestamp aproximado (janela de 0.15s)
    const leadMap = new Map<number, UniversalLeadNote[]>();
    for (const ln of profile.leadNotes) {
      const beatQuantized = Math.round((ln.timestamp / secondsPerBeat) * 2) / 2;
      const list = leadMap.get(beatQuantized) || [];
      list.push(ln);
      leadMap.set(beatQuantized, list);
    }

    // Para cada compasso da música:
    for (let m = 0; m < totalMeasures; m++) {
      const measureStartTime = m * secondsPerMeasure;
      if (measureStartTime >= durationSeconds) break;

      // Seleciona acorde ativo neste compasso
      const chordIndex = m % chords.length;
      const currentChord = chords[chordIndex];

      // Fundamental do acorde para linha de baixo (Polegar)
      const rootPitchClass = currentChord.midiNotes[0] % 12;
      const bassString = rootPitchClass <= 4 ? 6 : (rootPitchClass <= 9 ? 5 : 4);
      const bassFret = (currentChord.midiNotes[0] - STANDARD_GUITAR_BASES[bassString - 1] + 12) % 12;
      const bassMidi = STANDARD_GUITAR_BASES[bassString - 1] + bassFret;

      // 1. TEMPO 1 (Downbeat): Baixo fundamental firme + nota de harmonia
      const t1 = measureStartTime;
      soloNotes.push({
        timestamp: Number(t1.toFixed(3)),
        stringNumber: bassString,
        fret: bassFret,
        midiPitch: bassMidi,
        durationSeconds: Math.min(secondsPerBeat * 0.9, 0.8),
        articulation: 'thumb_bass',
        dynamicVelocity: 95,
        voiceType: 'bass_line',
      });

      // 2. TEMPO 2: Preenchimento harmônico intermediário (Indicador e Médio nas cordas 3 e 2)
      const t2 = measureStartTime + secondsPerBeat;
      if (t2 < durationSeconds) {
        // Verifica se há nota melódica original neste tempo
        const melodyHits = leadMap.get(Math.round((t2 / secondsPerBeat) * 2) / 2);
        if (melodyHits && melodyHits.length > 0) {
          const lead = melodyHits[0];
          const pos = this.findOptimalFretForPitch(lead.midiPitch, [1, 2, 3]);
          soloNotes.push({
            timestamp: Number(t2.toFixed(3)),
            stringNumber: pos.stringNumber,
            fret: pos.fret,
            midiPitch: lead.midiPitch,
            durationSeconds: Math.min(lead.durationSeconds || 0.4, secondsPerBeat * 0.85),
            articulation: 'pluck',
            dynamicVelocity: 90,
            voiceType: 'melody',
          });
        } else {
          // Preenchimento de acorde dedilhado natural
          const hFret1 = (currentChord.midiNotes[1] || 52) % 12;
          const hFret2 = (currentChord.midiNotes[2] || 55) % 12;
          soloNotes.push({
            timestamp: Number(t2.toFixed(3)),
            stringNumber: 3,
            fret: hFret1,
            midiPitch: STANDARD_GUITAR_BASES[2] + hFret1,
            durationSeconds: secondsPerBeat * 0.45,
            articulation: 'pluck',
            dynamicVelocity: 75,
            voiceType: 'harmony_fill',
          });
          soloNotes.push({
            timestamp: Number((t2 + 0.015).toFixed(3)),
            stringNumber: 2,
            fret: hFret2,
            midiPitch: STANDARD_GUITAR_BASES[1] + hFret2,
            durationSeconds: secondsPerBeat * 0.45,
            articulation: 'pluck',
            dynamicVelocity: 70,
            voiceType: 'harmony_fill',
          });
        }
      }

      // 3. TEMPO 3: Baixo alternado ou síncope (quinta justa do acorde)
      const t3 = measureStartTime + secondsPerBeat * 2;
      if (t3 < durationSeconds && beatsPerMeasure >= 3) {
        const altBassString = bassString === 6 ? 5 : (bassString === 5 ? 4 : 5);
        const altBassFret = (bassFret + 2) % 12;
        const altBassMidi = STANDARD_GUITAR_BASES[altBassString - 1] + altBassFret;

        soloNotes.push({
          timestamp: Number(t3.toFixed(3)),
          stringNumber: altBassString,
          fret: altBassFret,
          midiPitch: altBassMidi,
          durationSeconds: Math.min(secondsPerBeat * 0.8, 0.7),
          articulation: 'thumb_bass',
          dynamicVelocity: 82,
          voiceType: 'bass_line',
        });
      }

      // 4. TEMPO 4: Acorde percutido / abafado ou resolução melódica aguda
      const t4 = measureStartTime + secondsPerBeat * 3;
      if (t4 < durationSeconds && beatsPerMeasure === 4) {
        const melodyHits4 = leadMap.get(Math.round((t4 / secondsPerBeat) * 2) / 2);
        if (melodyHits4 && melodyHits4.length > 0) {
          const lead4 = melodyHits4[0];
          const pos4 = this.findOptimalFretForPitch(lead4.midiPitch, [1, 2]);
          soloNotes.push({
            timestamp: Number(t4.toFixed(3)),
            stringNumber: pos4.stringNumber,
            fret: pos4.fret,
            midiPitch: lead4.midiPitch,
            durationSeconds: Math.min(lead4.durationSeconds || 0.4, secondsPerBeat * 0.75),
            articulation: 'pluck',
            dynamicVelocity: 88,
            voiceType: 'melody',
          });
        } else {
          // Palhetada / dedilhado suave com decay rápido (evita sustain infinito)
          const fillFret = (currentChord.midiNotes[currentChord.midiNotes.length - 1] || 60) % 12;
          soloNotes.push({
            timestamp: Number(t4.toFixed(3)),
            stringNumber: 1,
            fret: fillFret,
            midiPitch: STANDARD_GUITAR_BASES[0] + fillFret,
            durationSeconds: secondsPerBeat * 0.4,
            articulation: 'pluck',
            dynamicVelocity: 68,
            voiceType: 'harmony_fill',
          });
        }
      }
    }

    // Ordena rigorosamente os eventos temporais
    soloNotes.sort((a, b) => a.timestamp - b.timestamp);

    return {
      songId: profile.songId,
      title: `${profile.title} (Arranjo Violão Solo)`,
      instrument: targetInstrument,
      bpm,
      durationSeconds,
      timeSignature: profile.rhythm.timeSignature,
      notes: soloNotes,
      measuresCount: totalMeasures,
    };
  }

  /**
   * Converte o arranjo solo em TabEvents canônicos para visualização em TabViewer e execução no Highway.
   */
  convertToTabEvents(arrangement: SoloGuitarArrangement): Array<{
    timestamp: number;
    strings: number[];
    fret?: number;
    sustainMs?: number;
    midiPitch?: number;
    midiPitches?: number[];
  }> {
    return arrangement.notes.map((n) => ({
      timestamp: n.timestamp,
      strings: [n.stringNumber],
      fret: n.fret,
      sustainMs: Math.round(n.durationSeconds * 1000),
      midiPitch: n.midiPitch,
      midiPitches: [n.midiPitch],
    }));
  }

  /**
   * Encontra a corda e a casa ergonomicamente mais favoráveis (trastes 0 a 12) para uma altura MIDI.
   */
  private findOptimalFretForPitch(midiPitch: number, preferredStrings: number[] = [1, 2, 3]): { stringNumber: number; fret: number } {
    for (const strNum of preferredStrings) {
      const openMidi = STANDARD_GUITAR_BASES[strNum - 1];
      const fret = midiPitch - openMidi;
      if (fret >= 0 && fret <= 12) {
        return { stringNumber: strNum, fret };
      }
    }
    // Fallback para qualquer corda alcançável
    for (let s = 1; s <= 6; s++) {
      const openMidi = STANDARD_GUITAR_BASES[s - 1];
      const fret = midiPitch - openMidi;
      if (fret >= 0 && fret <= 15) {
        return { stringNumber: s, fret };
      }
    }
    return { stringNumber: 1, fret: 0 };
  }
}
