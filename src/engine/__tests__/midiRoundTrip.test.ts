// Jornada G (Diretiva 004): exportar → reimportar → comparar semântica musical.
// Jornada H: arquivos inválidos/corrompidos falham com erro explícito.
import { describe, it, expect } from 'vitest';
import { exportToMidi } from '../tabExport';
import { parseMidi, midiToTab, MidiParseError } from '../midiImport';
import { parseTuningToMidi, positionToMidi } from '../tunings';
import { Tab } from '@/types/domain';

const DROP_D = ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'];

function makeTab(tuning: string[]): Tab {
  return {
    id: 'rt', title: 'Round trip', artist: 'OnTabs', instrument: 'guitar', tuning, bpm: 90,
    durationSeconds: 8, difficulty: 'intermediate', sections: [], createdAt: '', updatedAt: '', source: 'manual',
    notes: [
      // power chord D5 em Drop D: 6ª/0, 5ª/0, 4ª/0
      { timestamp: 0, stringNumber: 6, fret: 0, duration: 0.6 },
      { timestamp: 0, stringNumber: 5, fret: 0, duration: 0.6 },
      { timestamp: 0, stringNumber: 4, fret: 0, duration: 0.6 },
      // mesma nota repetida colada (regressão da ordenação Note-Off/Note-On)
      { timestamp: 1.0, stringNumber: 3, fret: 2, duration: 0.5 },
      { timestamp: 1.5, stringNumber: 3, fret: 2, duration: 0.5 },
      { timestamp: 2.0, stringNumber: 1, fret: 3, duration: 1.0 },
      { timestamp: 2.0, stringNumber: 2, fret: 3, duration: 1.0 },
    ],
  };
}

const pitchesOf = (t: Tab) => {
  const tm = parseTuningToMidi(t.tuning);
  return t.notes
    .map((n) => ({ t: Number(n.timestamp.toFixed(3)), midi: positionToMidi(n.stringNumber!, n.fret!, tm), d: Number((n.duration ?? 0).toFixed(2)) }))
    .sort((a, b) => a.t - b.t || a.midi - b.midi);
};

describe('MIDI: ida e volta preserva a música', () => {
  it('exporta respeitando a afinação da tab (Drop D: 6ª solta = D2 = MIDI 38)', () => {
    const parsed = parseMidi(exportToMidi(makeTab(DROP_D)));
    expect(parsed.notes.filter((n) => n.startSec === 0).map((n) => n.midi).sort()).toEqual([38, 45, 50]);
  });

  it('nota repetida não é cortada: duas notas de 0,5 s, cada uma com sua duração', () => {
    const parsed = parseMidi(exportToMidi(makeTab(DROP_D)));
    const reps = parsed.notes.filter((n) => n.midi === 57);
    expect(reps).toHaveLength(2);
    for (const r of reps) expect(r.durationSec).toBeCloseTo(0.5, 2);
  });

  it('reimportar dá as mesmas alturas, tempos e durações (posições podem diferir, alturas não)', () => {
    const original = makeTab(DROP_D);
    const { tab, warnings, droppedNotes } = midiToTab(parseMidi(exportToMidi(original)), { id: 'x', title: 'x', tuning: DROP_D });
    expect(droppedNotes).toBe(0);
    expect(warnings).toEqual([]);
    expect(tab.bpm).toBe(90);
    expect(pitchesOf(tab)).toEqual(pitchesOf(original));
    // notas simultâneas sempre em cordas distintas
    const at0 = tab.notes.filter((n) => n.timestamp === 0).map((n) => n.stringNumber);
    expect(new Set(at0).size).toBe(at0.length);
  });

  it('nota fora da extensão é reportada, não inventada', () => {
    const t = makeTab(DROP_D);
    const parsed = parseMidi(exportToMidi(t));
    const r = midiToTab(parsed, { id: 'x', title: 'x' }); // reimporta em afinação PADRÃO: D2 não existe
    expect(r.droppedNotes).toBe(1);
    expect(r.warnings.join(' ')).toMatch(/fora da extensão/);
  });
});

describe('MIDI: arquivo SMF formato 1 escrito à mão (running status, mudança de andamento, canal 10)', () => {
  // PPQ 96; trilha 1: andamento 120 → 60 BPM no tick 96; trilha 2: notas com running status
  const vlq = (n: number) => { const o = [n & 0x7f]; n >>= 7; while (n) { o.unshift((n & 0x7f) | 0x80); n >>= 7; } return o; };
  const chunk = (id: string, data: number[]) => [...id].map((c) => c.charCodeAt(0)).concat([(data.length >>> 24) & 255, (data.length >>> 16) & 255, (data.length >>> 8) & 255, data.length & 255], data);
  const tempoTrack = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, ...vlq(96), 0xff, 0x51, 3, 0x0f, 0x42, 0x40, 0, 0xff, 0x2f, 0];
  const noteTrack = [
    0, 0x90, 64, 100,          // E4 on (t=0)
    ...vlq(96), 64, 0,         // running status: E4 off por velocity 0 (t=0,5 s a 120 BPM)
    0, 67, 90,                 // G4 on (t=0,5 s)
    ...vlq(96), 0x80, 67, 0,   // G4 off após 1 s (60 BPM)
    0, 0x99, 36, 100,          // bumbo no canal 10
    ...vlq(10), 0x89, 36, 0,
    0, 0xff, 0x2f, 0,
  ];
  const bytes = new Uint8Array([
    ...chunk('MThd', [0, 1, 0, 2, 0, 96]),
    ...chunk('MTrk', tempoTrack),
    ...chunk('MTrk', noteTrack),
  ]);

  it('converte ticks em segundos respeitando a mudança de andamento', () => {
    const p = parseMidi(bytes);
    const e4 = p.notes.find((n) => n.midi === 64)!;
    const g4 = p.notes.find((n) => n.midi === 67)!;
    expect(e4.startSec).toBeCloseTo(0, 6);
    expect(e4.durationSec).toBeCloseTo(0.5, 6);
    expect(g4.startSec).toBeCloseTo(0.5, 6);
    expect(g4.durationSec).toBeCloseTo(1.0, 6);
  });

  it('ignora o canal de percussão por padrão, com aviso', () => {
    const r = midiToTab(parseMidi(bytes), { id: 'x', title: 'x' });
    expect(r.tab.notes).toHaveLength(2);
    expect(r.warnings.join(' ')).toMatch(/percussão/);
  });
});

describe('Jornada H: entradas inválidas falham explicitamente', () => {
  it.each([
    ['vazio', new Uint8Array([])],
    ['não-MIDI (WAV)', new TextEncoder().encode('RIFF....WAVEfmt ')],
    ['MThd truncado', new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1])],
    ['trilha declarando bytes além do fim', new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0xff, 0xff, 0])],
  ])('%s → MidiParseError', (_name, data) => {
    expect(() => parseMidi(data)).toThrow(MidiParseError);
  });
});
