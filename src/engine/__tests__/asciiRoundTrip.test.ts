// Diretiva 005 §5 — ASCII: exportar → reimportar → comparar, com perda de tempo LIMITADA e declarada.
import { describe, it, expect } from 'vitest';
import { exportToAsciiTab, exportToMusicXml } from '../tabExport';
import { parseAsciiTab, AsciiTabParseError } from '../asciiTabImport';
import { parseTuningToMidi, positionToMidi } from '../tunings';
import { Tab } from '@/types/domain';

const DROP_D = ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'];

function tab(tuning: string[]): Tab {
  return {
    id: 'rt', title: 'Ida e volta', artist: 'OnTabs', instrument: 'guitar', tuning, bpm: 96,
    durationSeconds: 12, difficulty: 'intermediate', sections: [], createdAt: '', updatedAt: '', source: 'manual',
    notes: [
      { timestamp: 0.0, stringNumber: 6, fret: 0 },
      { timestamp: 0.0, stringNumber: 5, fret: 0 },
      { timestamp: 0.5, stringNumber: 4, fret: 12 },   // casa de 2 dígitos
      { timestamp: 1.0, stringNumber: 3, fret: 2 },
      { timestamp: 7.9, stringNumber: 1, fret: 5 },    // fim do 1º bloco de 8 s
      { timestamp: 8.25, stringNumber: 2, fret: 3 },   // 2º bloco
    ],
  };
}
const pitches = (t: Tab) => {
  const tm = parseTuningToMidi(t.tuning);
  return t.notes.map((n) => positionToMidi(n.stringNumber!, n.fret!, tm)).sort((a, b) => a - b);
};

describe('ASCII: ida e volta', () => {
  it('REGRESSÃO F5: exporta a afinação real da tab (antes: sempre E A D G B E)', () => {
    const txt = exportToAsciiTab(tab(DROP_D));
    expect(txt).toMatch(/Afinação: D2 A2 D3 G3 B3 E4/);
    expect(txt).toMatch(/^D2 \|/m);
  });

  it('preserva alturas, cordas, casas, afinação e BPM; tempo dentro do erro máximo declarado', () => {
    const original = tab(DROP_D);
    const r = parseAsciiTab(exportToAsciiTab(original), { id: 'x' });
    expect(r.dialect).toBe('ONTABS');
    expect(r.rhythm).toBe('FROM_GRID');
    expect(r.tab.tuning).toEqual(DROP_D);
    expect(r.tab.bpm).toBe(96);
    expect(pitches(r.tab)).toEqual(pitches(original));
    const key = (n: { stringNumber?: number; fret?: number }) => `${n.stringNumber}/${n.fret}`;
    expect(r.tab.notes.map(key).sort()).toEqual(original.notes.map(key).sort());
    // cada nota reaparece dentro de maxTimingErrorSec (+ 1 coluna de quantização do exportador)
    const colSec = 8 / 64;
    for (const o of original.notes) {
      const m = r.tab.notes.find((n) => n.stringNumber === o.stringNumber && n.fret === o.fret)!;
      expect(Math.abs(m.timestamp - o.timestamp)).toBeLessThanOrEqual(colSec + 1e-6);
    }
    expect(r.maxTimingErrorSec).toBeCloseTo(colSec / 2, 4);
  });

  it('declara a perda: duração das notas não existe no formato ASCII', () => {
    const r = parseAsciiTab(exportToAsciiTab(tab(DROP_D)), { id: 'x' });
    expect(r.tab.notes.every((n) => n.duration === undefined)).toBe(true);
  });
});

describe('ASCII genérico (tabs da internet)', () => {
  const riff = [
    'e|-----------------|',
    'B|-----------------|',
    'G|-----------------|',
    'D|------5h7--7b9~--|',
    'A|--0h3------------|',
    'E|-x---------<12>--|',
  ].join('\n');

  it('lê casas, técnicas (h, b com alvo, ~, harmônico) e sinaliza ritmo aproximado', () => {
    const r = parseAsciiTab(riff, { id: 'g' });
    expect(r.dialect).toBe('GENERIC');
    expect(r.rhythm).toBe('APPROXIMATE_FROM_COLUMNS');
    const byPos = Object.fromEntries(r.tab.notes.map((n) => [`${n.stringNumber}/${n.fret}`, n]));
    expect(byPos['5/0'].technique).toBeUndefined();
    expect(byPos['5/3'].technique).toBe('hammer');
    // corda 4: "5h7--7b9~" → 5, 7 (hammer), 7 (bend até 9). O 9 é alvo do bend, não nota.
    const s4 = r.tab.notes.filter((n) => n.stringNumber === 4).map((n) => `${n.fret}:${n.technique ?? '-'}`);
    expect(s4).toEqual(['5:-', '7:hammer', '7:bend']);
    expect(r.tab.notes.find((n) => n.stringNumber === 4 && n.technique === 'bend')!.bendValue).toBe(1);
    expect(byPos['6/12'].technique).toBe('harmonic');
    expect(r.warnings.join(' ')).toMatch(/nota\(s\) morta/);
    expect(r.warnings.join(' ')).toMatch(/sem informação de ritmo/);
    // ordem temporal das colunas preservada
    expect(byPos['5/0'].timestamp).toBeLessThan(byPos['5/3'].timestamp);
    expect(byPos['5/3'].timestamp).toBeLessThan(byPos['4/5'].timestamp);
  });

  it('baixo de 4 cordas é reconhecido como baixo', () => {
    const r = parseAsciiTab(['G|---|', 'D|---|', 'A|-3-|', 'E|0--|'].join('\n'), { id: 'b' });
    expect(r.tab.instrument).toBe('bass');
  });
});

describe('Jornada H: ASCII malformado', () => {
  it.each([
    ['sem linhas de tab', 'apenas texto qualquer'],
    ['sistemas com números diferentes de cordas', ['e|-0-|', 'B|---|', 'G|---|', 'D|---|', 'A|---|', 'E|---|', '', 'e|-0-|', 'B|---|', 'G|---|', 'D|---|'].join('\n')],
    ['cordas demais', Array.from({ length: 9 }, () => 'e|-0-|').join('\n')],
    ['sem nenhuma nota', ['e|---|', 'B|---|', 'G|---|', 'D|---|', 'A|---|', 'E|---|'].join('\n')],
  ])('%s → AsciiTabParseError', (_n, txt) => {
    expect(() => parseAsciiTab(txt, { id: 'z' })).toThrow(AsciiTabParseError);
  });
});

describe('MusicXML: afinação da tab no <staff-tuning> e nas alturas (F5)', () => {
  it('Drop D: line="1" (linha de baixo) é a 6ª corda = D2; line="6" é E4', () => {
    const xml = exportToMusicXml(tab(DROP_D));
    expect(xml).toMatch(/<staff-tuning line="1"><tuning-step>D<\/tuning-step><tuning-octave>2<\/tuning-octave>/);
    expect(xml).toMatch(/<staff-tuning line="6"><tuning-step>E<\/tuning-step><tuning-octave>4<\/tuning-octave>/);
  });

  it('afinação com sustenidos (Eb) exporta <tuning-alter> (antes: D# virava D)', () => {
    const xml = exportToMusicXml(tab(['D#2', 'G#2', 'C#3', 'F#3', 'A#3', 'D#4']));
    expect(xml).toMatch(/<staff-tuning line="1"><tuning-step>D<\/tuning-step><tuning-alter>1<\/tuning-alter><tuning-octave>2<\/tuning-octave>/);
  });
});
