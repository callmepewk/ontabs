// src/engine/tabEditor.ts
// OnTabs Interactive Tablature Editor Engine — Versão Profissional (Priority Zero)
// Operações atômicas de edição, histórico Undo/Redo, técnicas de expressão (Hammer, Pull, Slide, Bend, Palm Mute),
// gestão de pausas, clipboard (Copy/Paste/Cut), transposição e quantização rítmica.

import { Tab, TabNoteEvent, TabChordEvent, TabNoteTechnique } from '@/types/domain';
import { INSTRUMENT_CONFIGS } from './tunings';
import { optimizeFretSequenceGlobal, NoteEventToMap } from './fretOptimization';

export interface TabEditHistory {
  past: Tab[];
  present: Tab;
  future: Tab[];
}

export class TabEditorHistoryManager {
  private past: Tab[] = [];
  private present: Tab;
  private future: Tab[] = [];
  private maxHistory: number;

  constructor(initialTab: Tab, maxHistory = 50) {
    this.present = JSON.parse(JSON.stringify(initialTab));
    this.maxHistory = maxHistory;
  }

  getCurrent(): Tab {
    return this.present;
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  push(newTab: Tab): void {
    this.past.push(JSON.parse(JSON.stringify(this.present)));
    if (this.past.length > this.maxHistory) {
      this.past.shift();
    }
    this.present = JSON.parse(JSON.stringify(newTab));
    this.future = []; // Limpa futuro ao registrar nova ação
  }

  undo(): Tab | null {
    if (!this.canUndo()) return null;
    const previous = this.past.pop()!;
    this.future.unshift(JSON.parse(JSON.stringify(this.present)));
    this.present = previous;
    return this.present;
  }

  redo(): Tab | null {
    if (!this.canRedo()) return null;
    const next = this.future.shift()!;
    this.past.push(JSON.parse(JSON.stringify(this.present)));
    this.present = next;
    return this.present;
  }
}

export interface MeasureInfo {
  measureNumber: number;
  startTime: number;
  endTime: number;
  noteCount: number;
  chordName?: string;
}

export class TabEditorEngine {
  /**
   * Adiciona uma nota à tablatura de forma ordenada pelo timestamp.
   */
  static addNote(tab: Tab, note: TabNoteEvent): Tab {
    const updatedNotes = [...(tab.notes || []), { ...note }];
    updatedNotes.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

    return {
      ...tab,
      notes: updatedNotes,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Atualiza propriedades de uma nota específica pelo índice.
   */
  static updateNote(tab: Tab, index: number, patch: Partial<TabNoteEvent>): Tab {
    const notes = [...(tab.notes || [])];
    if (index < 0 || index >= notes.length) return tab;

    notes[index] = {
      ...notes[index],
      ...patch,
    };
    notes.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

    return {
      ...tab,
      notes,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Remove uma nota da tablatura pelo índice.
   */
  static deleteNote(tab: Tab, index: number): Tab {
    const notes = [...(tab.notes || [])];
    if (index < 0 || index >= notes.length) return tab;

    notes.splice(index, 1);
    return {
      ...tab,
      notes,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Remove múltiplas notas pelos seus índices.
   */
  static deleteNotes(tab: Tab, indices: number[]): Tab {
    const set = new Set(indices);
    const notes = (tab.notes || []).filter((_, idx) => !set.has(idx));
    return {
      ...tab,
      notes,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Define técnica expressiva de execução (Hammer-on, Pull-off, Slide, Bend, Palm Mute, Vibrato).
   */
  static setNoteTechnique(
    tab: Tab,
    index: number,
    technique: TabNoteTechnique,
    bendValue?: number
  ): Tab {
    return this.updateNote(tab, index, {
      technique,
      bendValue: technique === 'bend' ? (bendValue || 1.0) : undefined,
    });
  }

  /**
   * Ajusta a duração temporal da nota (ex: 1/4 = 0.5s a 120 BPM).
   */
  static setNoteDuration(tab: Tab, index: number, durationSec: number): Tab {
    return this.updateNote(tab, index, { duration: Math.max(0.05, durationSec) });
  }

  /**
   * Insere uma pausa musical na posição temporal indicada.
   */
  static addRest(tab: Tab, timestamp: number, durationSec = 0.5): Tab {
    return this.addNote(tab, {
      timestamp: Number(timestamp.toFixed(3)),
      duration: Number(durationSec.toFixed(3)),
      isRest: true,
      stringNumber: 1,
      strings: [1],
      fret: -1,
    });
  }

  /**
   * Adiciona ou atualiza um acorde harmônico.
   */
  static addChord(tab: Tab, chord: TabChordEvent): Tab {
    const chords = [...(tab.chords || []), { ...chord }];
    chords.sort((a, b) => a.timestamp - b.timestamp);
    return {
      ...tab,
      chords,
      updatedAt: new Date().toISOString(),
    };
  }

  static updateChord(tab: Tab, index: number, patch: Partial<TabChordEvent>): Tab {
    const chords = [...(tab.chords || [])];
    if (index < 0 || index >= chords.length) return tab;
    chords[index] = { ...chords[index], ...patch };
    chords.sort((a, b) => a.timestamp - b.timestamp);
    return {
      ...tab,
      chords,
      updatedAt: new Date().toISOString(),
    };
  }

  static deleteChord(tab: Tab, index: number): Tab {
    const chords = [...(tab.chords || [])];
    if (index < 0 || index >= chords.length) return tab;
    chords.splice(index, 1);
    return {
      ...tab,
      chords,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Copia notas selecionadas para a área de transferência do editor (com timestamps relativos ao início).
   */
  static copyNotes(tab: Tab, indices: number[]): TabNoteEvent[] {
    const notes = tab.notes || [];
    const selected = indices
      .map((i) => notes[i])
      .filter(Boolean)
      .sort((a, b) => a.timestamp - b.timestamp);

    if (selected.length === 0) return [];
    const baseTime = selected[0].timestamp;

    return selected.map((n) => ({
      ...n,
      timestamp: Number((n.timestamp - baseTime).toFixed(3)),
    }));
  }

  /**
   * Cola notas copiadas a partir de um instante de inserção no tempo.
   */
  static pasteNotes(tab: Tab, insertTime: number, clipboard: TabNoteEvent[]): Tab {
    if (!clipboard || clipboard.length === 0) return tab;

    const newNotes: TabNoteEvent[] = clipboard.map((n) => ({
      ...n,
      timestamp: Number((insertTime + n.timestamp).toFixed(3)),
    }));

    const merged = [...(tab.notes || []), ...newNotes];
    merged.sort((a, b) => a.timestamp - b.timestamp);

    return {
      ...tab,
      notes: merged,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Apaga todas as notas dentro de uma faixa de tempo [startTime, endTime].
   */
  static deleteRange(tab: Tab, startTime: number, endTime: number): Tab {
    const notes = (tab.notes || []).filter(
      (n) => n.timestamp < startTime || n.timestamp > endTime
    );
    return {
      ...tab,
      notes,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Calcula a estrutura de compassos e métricas (BPM + Fórmula de Compasso).
   */
  static calculateMeasures(tab: Tab, timeSignature = '4/4'): MeasureInfo[] {
    const bpm = tab.bpm || 120;
    const beatsPerMeasure =
      timeSignature === '3/4' ? 3 : timeSignature === '2/4' ? 2 : timeSignature === '6/8' ? 6 : 4;
    const secondsPerBeat = 60 / bpm;
    const measureDuration = secondsPerBeat * beatsPerMeasure;
    const duration = tab.durationSeconds || 60;
    const totalMeasures = Math.max(1, Math.ceil(duration / measureDuration));

    const measures: MeasureInfo[] = [];
    const notes = tab.notes || [];
    const chords = tab.chords || [];

    for (let m = 0; m < totalMeasures; m++) {
      const startTime = Number((m * measureDuration).toFixed(3));
      const endTime = Number(((m + 1) * measureDuration).toFixed(3));

      const count = notes.filter((n) => n.timestamp >= startTime && n.timestamp < endTime).length;
      const matchingChord = chords.find((c) => c.timestamp >= startTime && c.timestamp < endTime);

      measures.push({
        measureNumber: m + 1,
        startTime,
        endTime,
        noteCount: count,
        chordName: matchingChord?.name,
      });
    }

    return measures;
  }

  /**
   * Transpõe todas as notas da tablatura em N semitons.
   * Recalcula a digitação física respeitando o instrumento.
   */
  static transpose(tab: Tab, semitones: number): Tab {
    if (semitones === 0) return tab;

    const instrument = tab.instrument || 'guitar';
    const config = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS['guitar']!;
    const stringCount = config.stringsCount;

    const notes = (tab.notes || []).map((n) => {
      if (n.isRest || n.fret === -1) return n;

      const strNum = n.stringNumber !== undefined ? n.stringNumber : (n.strings ? n.strings[0] : 1);
      const fret = n.fret !== undefined ? n.fret : 0;
      const originalMidi = (config.defaultTuningMidi[stringCount - strNum] || 40) + fret;
      const targetMidi = originalMidi + semitones;

      // Tenta manter na mesma corda se estiver dentro dos limites do traste (0..maxFret)
      const baseStringMidi = config.defaultTuningMidi[stringCount - strNum] || 40;
      const targetFret = targetMidi - baseStringMidi;

      if (targetFret >= 0 && targetFret <= config.maxFret) {
        return {
          ...n,
          fret: targetFret,
          stringNumber: strNum,
          strings: [strNum],
        };
      }

      // Se estourar a corda, procura a melhor corda disponível
      let bestStr = strNum;
      let bestFret = targetFret;
      let minDiff = Infinity;

      for (let s = 1; s <= stringCount; s++) {
        const sBaseMidi = config.defaultTuningMidi[stringCount - s] || 40;
        const sFret = targetMidi - sBaseMidi;
        if (sFret >= 0 && sFret <= config.maxFret) {
          const diff = Math.abs(sFret - 7); // Prefere casas intermediárias ergonomicamente estáveis
          if (diff < minDiff) {
            minDiff = diff;
            bestStr = s;
            bestFret = sFret;
          }
        }
      }

      return {
        ...n,
        stringNumber: bestStr,
        strings: [bestStr],
        fret: Math.max(0, Math.min(config.maxFret, bestFret)),
      };
    });

    return {
      ...tab,
      notes,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Altera o andamento (BPM) escalando proporcionalmente todos os timestamps.
   */
  static changeTempo(tab: Tab, newBpm: number): Tab {
    const oldBpm = tab.bpm || 120;
    if (newBpm <= 0 || newBpm === oldBpm) return tab;

    const ratio = oldBpm / newBpm;
    const notes = (tab.notes || []).map((n) => ({
      ...n,
      timestamp: Number((n.timestamp * ratio).toFixed(3)),
      duration: n.duration ? Number((n.duration * ratio).toFixed(3)) : undefined,
    }));

    const chords = (tab.chords || []).map((c) => ({
      ...c,
      timestamp: Number((c.timestamp * ratio).toFixed(3)),
      duration: c.duration ? Number((c.duration * ratio).toFixed(3)) : undefined,
    }));

    return {
      ...tab,
      bpm: newBpm,
      durationSeconds: Number(((tab.durationSeconds || 60) * ratio).toFixed(1)),
      notes,
      chords,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Quantiza os timestamps das notas para a grade rítmica mais próxima (ex: 1/16 de compasso).
   */
  static quantize(tab: Tab, subdivision: 4 | 8 | 16 = 16): Tab {
    const bpm = tab.bpm || 120;
    const secondsPerBeat = 60 / bpm;
    const gridStep = secondsPerBeat / (subdivision / 4); // Para 16th = secondsPerBeat / 4

    const notes = (tab.notes || []).map((n) => {
      const quantizedTime = Math.round(n.timestamp / gridStep) * gridStep;
      return {
        ...n,
        timestamp: Number(quantizedTime.toFixed(3)),
      };
    });

    notes.sort((a, b) => a.timestamp - b.timestamp);

    return {
      ...tab,
      notes,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Reotimiza toda a digitação no braço do instrumento usando o Dijkstra Fret Optimizer.
   */
  static reoptimizeFingering(tab: Tab): Tab {
    const instrument = tab.instrument || 'guitar';
    const config = INSTRUMENT_CONFIGS[instrument] || INSTRUMENT_CONFIGS['guitar']!;
    const stringCount = config.stringsCount;

    const midiNotes = (tab.notes || []).map((n) => {
      const strNum = n.stringNumber !== undefined ? n.stringNumber : (n.strings ? n.strings[0] : 1);
      const fret = n.fret !== undefined ? n.fret : 0;
      const midi = (config.defaultTuningMidi[stringCount - strNum] || 40) + fret;
      return {
        midi,
        timestamp: n.timestamp,
        duration: n.duration,
        original: n,
      };
    });

    const frettedInst = instrument === 'bass' ? 'bass' : instrument === 'ukulele' ? 'ukulele' : 'guitar';
    const eventsToMap: NoteEventToMap[] = midiNotes.map((m, i) => ({
      id: `ev_${i}`,
      timestamp: m.timestamp,
      midi: m.midi,
      duration: m.duration,
    }));

    const result = optimizeFretSequenceGlobal(eventsToMap, frettedInst as any);

    const reoptimizedNotes: TabNoteEvent[] = midiNotes.map((m, idx) => {
      const opt = result.path[idx] || { stringNumber: 1, fret: 0 };
      return {
        ...m.original,
        stringNumber: opt.stringNumber,
        strings: [opt.stringNumber],
        fret: opt.fret,
      };
    });

    return {
      ...tab,
      notes: reoptimizedNotes,
      updatedAt: new Date().toISOString(),
    };
  }
}
