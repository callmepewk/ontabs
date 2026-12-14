// Diretiva 006 §5 — MusicXML: importação real e ida e volta semântica (não basta "gerar um arquivo").
import { describe, it, expect } from 'vitest';
import { Tab, TabNoteEvent } from '@/types/domain';
import { exportTabToMusicXml, parseMusicXml, parseXml, MusicXmlParseError } from '../musicXmlCodec';
import { exportToAsciiTab, simplifyNotesForStudy } from '../tabExport';

const BPM = 96;
const Q = 60 / BPM; // semínima em segundos

function tab(notes: TabNoteEvent[], extra: Partial<Tab> = {}): Tab {
  return {
    id: 'tab_rt', title: 'Ida & Volta <teste>', artist: 'Autor Original', instrument: 'guitar',
    tuning: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'], bpm: BPM, durationSeconds: 8 * Q, difficulty: 'medium',
    sections: [], notes, createdAt: '', updatedAt: '', source: 'manual', ...extra,
  };
}

// Frase que exercita: colcheias, semínima pontuada, tercinas, acorde, pausa, nota que cruza a barra,
// afinação Drop D (corda 6 em D2), e todas as técnicas.
const PHRASE: TabNoteEvent[] = [
  { timestamp: 0, stringNumber: 6, fret: 0, duration: Q / 2, velocity: 100 },             // D2 colcheia (só existe em Drop D)
  { timestamp: Q / 2, stringNumber: 5, fret: 2, duration: Q / 2, technique: 'hammer' },
  { timestamp: Q, stringNumber: 4, fret: 2, duration: 1.5 * Q, technique: 'vibrato' },     // semínima pontuada
  { timestamp: 2.5 * Q, stringNumber: 3, fret: 2, duration: Q / 2, technique: 'pull' },
  // pausa de semínima em 3Q
  { timestamp: 4 * Q, stringNumber: 1, fret: 5, duration: Q / 3, technique: 'slide' },     // tercina de colcheia
  { timestamp: 4 * Q + Q / 3, stringNumber: 1, fret: 7, duration: Q / 3 },
  { timestamp: 4 * Q + 2 * Q / 3, stringNumber: 2, fret: 8, duration: Q / 3, technique: 'bend', bendValue: 1 },
  { timestamp: 5 * Q, stringNumber: 3, fret: 12, duration: Q, technique: 'harmonic' },
  { timestamp: 6 * Q, stringNumber: 6, fret: 3, duration: Q / 2, technique: 'palm_mute' },
  // acorde (3 notas simultâneas) que começa no tempo 4 do compasso 2 e cruza a barra (dura 2 tempos)
  { timestamp: 7 * Q, stringNumber: 3, fret: 0, duration: 2 * Q },
  { timestamp: 7 * Q, stringNumber: 2, fret: 0, duration: 2 * Q },
  { timestamp: 7 * Q, stringNumber: 1, fret: 0, duration: 2 * Q },
];

const key = (n: TabNoteEvent) => `${n.timestamp.toFixed(4)}|${n.stringNumber}`;

describe('MusicXML — exportação, importação e ida e volta', () => {
  it('preserva tempo de ataque, duração, corda, casa, afinação, técnicas, dinâmica, BPM e metadados', () => {
    const src = tab(PHRASE, { durationSeconds: 12 * Q });
    const xml = exportTabToMusicXml(src);
    const { tab: back, warnings, stats } = parseMusicXml(xml, { id: 'tab_back' });

    expect(back.title).toBe(src.title);
    expect(back.artist).toBe(src.artist);
    expect(back.bpm).toBe(BPM);
    expect(back.tuning).toEqual(['D2', 'A2', 'D3', 'G3', 'B3', 'E4']);
    expect(back.rhythm?.timeSignature).toBe('4/4');
    expect(stats.derivedPositions).toBe(0);
    expect(stats.tiesMerged).toBe(3); // as 3 notas do acorde cruzam a barra e voltam unidas
    expect(warnings).toEqual([]);

    expect(back.notes.length).toBe(PHRASE.length);
    const byKey = new Map(back.notes.map((n) => [key(n), n]));
    for (const orig of PHRASE) {
      const got = byKey.get(key(orig));
      expect(got, `nota ${key(orig)} perdida`).toBeDefined();
      expect(got!.fret).toBe(orig.fret);
      expect(got!.duration!).toBeCloseTo(orig.duration!, 6);
      expect(got!.technique ?? 'normal').toBe(orig.technique ?? 'normal');
      if (orig.bendValue !== undefined) expect(got!.bendValue).toBe(orig.bendValue);
    }
    expect(byKey.get(key(PHRASE[0]))!.velocity).toBe(100);
  });

  it('um segundo ciclo é idempotente (export → import → export → import)', () => {
    const once = parseMusicXml(exportTabToMusicXml(tab(PHRASE)), { id: 'a' }).tab;
    const twice = parseMusicXml(exportTabToMusicXml(once), { id: 'b' }).tab;
    expect(twice.notes).toEqual(once.notes);
  });

  it('o XML exportado tem acorde (<chord/>), pausa, ligadura e tercina explícitos', () => {
    const xml = exportTabToMusicXml(tab(PHRASE));
    expect(xml.match(/<chord\/>/g)?.length).toBe(4); // 2 notas extras × 2 segmentos (antes e depois da barra)
    expect(xml).toContain('<rest/>');
    expect(xml).toContain('<tie type="start"/>');
    expect(xml).toContain('<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>');
    expect(xml).toContain('<staff-tuning line="1"><tuning-step>D</tuning-step><tuning-octave>2</tuning-octave>');
  });

  it('importa MusicXML de terceiros: sem <string>/<fret>, com duas vozes (<backup>), apojatura, mudança de andamento e anacruse', () => {
    const xml = `<?xml version="1.0"?>
<score-partwise version="4.0">
  <movement-title>Exemplo externo</movement-title>
  <part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
  <part id="P1">
    <measure number="0" implicit="yes">
      <attributes><divisions>2</divisions><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
      <direction><sound tempo="60"/></direction>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration></note>
    </measure>
    <measure number="1">
      <note><grace/><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>6</duration></note>
      <backup><duration>6</duration></backup>
      <note><pitch><step>E</step><octave>2</octave></pitch><duration>6</duration><voice>2</voice></note>
    </measure>
    <measure number="2">
      <direction><sound tempo="120"/></direction>
      <note><pitch><step>A</step><octave>3</octave></pitch><duration>2</duration></note>
      <note><rest/><duration>4</duration></note>
    </measure>
  </part>
</score-partwise>`;
    const { tab: t, warnings, stats } = parseMusicXml(xml, { id: 'ext', instrument: 'guitar' });
    expect(t.title).toBe('Exemplo externo');
    expect(t.rhythm?.timeSignature).toBe('3/4');
    expect(stats.skippedGrace).toBe(1);
    expect(stats.derivedPositions).toBe(4);
    expect(stats.tempoChanges).toBe(1);
    const sorted = [...t.notes].sort((a, b) => a.timestamp - b.timestamp || (a.stringNumber! - b.stringNumber!));
    // anacruse de 1 tempo a 60 BPM = 1 s; G4 e E2 começam juntos em 1 s (duas vozes); A3 em 1+3 = 4 s
    expect(sorted.map((n) => n.timestamp)).toEqual([0, 1, 1, 4]);
    expect(sorted[0]).toMatchObject({ stringNumber: 1, fret: 0, duration: 1 });   // E4 = corda 1 solta
    expect(sorted[3]).toMatchObject({ stringNumber: 3, fret: 2, duration: 0.5 });  // A3 a 120 BPM: semínima = 0,5 s
    expect(warnings.some((w) => /afinação padrão/.test(w))).toBe(true);
    expect(warnings.some((w) => /posição derivada/.test(w))).toBe(true);
  });

  it('legato segue a convenção OnTabs/ASCII ("5h7": técnica na nota de destino) e a do MusicXML (start na origem, stop no destino)', () => {
    const xml = exportTabToMusicXml(tab([
      { timestamp: 0, stringNumber: 3, fret: 5, duration: Q },
      { timestamp: Q, stringNumber: 3, fret: 7, duration: Q, technique: 'hammer' },
    ]));
    const notesXml = xml.split('<note').slice(1);
    expect(notesXml[0]).toContain('<fret>5</fret>');
    expect(notesXml[0]).toContain('<hammer-on type="start">');
    expect(notesXml[1]).toContain('<fret>7</fret>');
    expect(notesXml[1]).toContain('<hammer-on type="stop"/>');
    const back = parseMusicXml(xml, { id: 'x' }).tab.notes;
    expect(back.map((n) => n.technique ?? 'normal')).toEqual(['normal', 'hammer']);
  });

  it('recusa entradas perigosas ou fora do contrato com erro claro', () => {
    expect(() => parseMusicXml('<!DOCTYPE x [<!ENTITY a "aaaa">]><score-partwise/>', { id: 'x' })).toThrow(MusicXmlParseError);
    expect(() => parseMusicXml('PK\u0003\u0004...', { id: 'x' })).toThrow(/compactado/);
    expect(() => parseMusicXml('<score-timewise/>', { id: 'x' })).toThrow(/timewise/);
    expect(() => parseMusicXml('<html><body/></html>', { id: 'x' })).toThrow(/não é MusicXML/);
    expect(() => parseMusicXml('<score-partwise><part id="P1"><measure></part></score-partwise>', { id: 'x' })).toThrow(MusicXmlParseError);
    expect(() => parseXml('<a b="1">x &amp; y</a>')).not.toThrow();
  });

  it('posição <string>/<fret> incoerente com a altura é corrigida e avisada (não confia cegamente no arquivo)', () => {
    const xml = exportTabToMusicXml(tab([{ timestamp: 0, stringNumber: 1, fret: 3, duration: Q }]))
      .replace('<fret>3</fret>', '<fret>9</fret>');
    const { tab: t, warnings } = parseMusicXml(xml, { id: 'x' });
    expect(t.notes[0]).toMatchObject({ stringNumber: 1, fret: 3 });
    expect(warnings.some((w) => /não confere/.test(w))).toBe(true);
  });
});

describe('ASCII — simplificação rítmica (antes: descartava uma nota sim, outra não)', () => {
  it('mantém ataques nos tempos, o 1º ataque de cada tempo e acordes inteiros', () => {
    const e = (t: number, s: number) => ({ timestamp: t, stringNumber: s, fret: 0 });
    const notes = [
      e(0.12, 1),                // levare antes do tempo 1? não — 0,12 s = 1/4 de tempo a 120 BPM (tempo 0,5 s)
      e(0.5, 2), e(0.5, 3),      // acorde no tempo 2
      e(0.625, 1), e(0.75, 1), e(0.875, 1), // semicolcheias
      e(1.25, 4),                // fora do tempo, mas é o único ataque do tempo 3
      e(1.5, 5),                 // tempo 4
    ];
    const kept = simplifyNotesForStudy(notes, 120);
    expect(kept.map((n) => `${n.timestamp}/${n.stringNumber}`)).toEqual(['0.12/1', '0.5/2', '0.5/3', '1.25/4', '1.5/5']);
    // a regra antiga (idx % 2) mantinha 0.12, 0.5/3 (metade do acorde!), 0.75, 1.25 — e perdia o tempo 4
    const old = notes.filter((_, i) => i % 2 === 0).map((n) => `${n.timestamp}/${n.stringNumber}`);
    expect(old).toEqual(['0.12/1', '0.5/3', '0.75/1', '1.25/4']);
  });

  it('o export simplificado declara quantas notas manteve; a versão completa avisa sobreposição na grade', () => {
    const notes = [0, 0.5, 0.6, 1].map((t) => ({ timestamp: t, stringNumber: 1, fret: 3 }));
    const t = tab(notes, { tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], bpm: 120, durationSeconds: 4 });
    expect(exportToAsciiTab(t, { simplified: true })).toMatch(/Simplificação: 3 de 4 notas mantidas/);
    expect(exportToAsciiTab(t)).toMatch(/AVISO: 1 nota\(s\) sobrepostas/);
  });
});
