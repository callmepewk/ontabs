// src/engine/__tests__/deepMusicalIntelligenceAndFidelity.test.ts
// OnTabs 2.0 — Testes de Antítese & Validação Adversarial
// Mandato CTO: Deep Musical Intelligence, Instrumental Fidelity & Audio Reconstruction

import { describe, it, expect } from 'vitest';
import {
  createCanonicalMusicModel,
} from '../canonicalMusicModel';
import { DeepSearchEngine } from '../deepSearchEngine';
import { AudioIntelligenceEngine } from '../audioIntelligenceEngine';
import {
  INSTRUMENT_TECHNICAL_REGISTRY,
} from '../instrumentEngine';
import {
  midiToNoteName,
  noteNameToMidi,
} from '../soundfontBank';
import {
  PerformanceEngine,
} from '../performanceEngine';

describe('1. Canonical Musical Understanding & Provenance (Shared Core)', () => {
  it('cria modelo canônico com matriz de auditoria forense e rastreabilidade estrita', () => {
    const model = createCanonicalMusicModel({
      id: 'garota-ipanema-1964',
      title: 'Garota de Ipanema',
      artist: 'Stan Getz & João Gilberto',
      album: 'Getz/Gilberto',
      releaseYear: 1964,
      isrc: 'USPR36400010',
      durationMs: 312000,
      bpm: 124,
      key: 'F major',
    });

    expect(model.identity.workTitle).toBe('Garota de Ipanema');
    expect(model.identity.releaseYear).toBe(1964);
    expect(model.identity.isrc).toBe('USPR36400010');
    expect(model.timeline.durationMs).toBe(312000); // Duração integral preservada
    expect(model.audit.verificationMatrix['identity.reconciliation']).toBe('VERIFIED');
    expect(model.audit.verificationMatrix['stem_separation.neural']).toBe('BLOCKED'); // Demucs honestamente suspenso
    expect(model.audit.verificationMatrix['stem_separation.hpss']).toBe('VERIFIED');
  });

  it('não inventa verificação para dados não corroborados (Zero Mock)', () => {
    const model = createCanonicalMusicModel({
      id: 'unknown-track',
      title: 'Obra Desconhecida Teste',
      artist: 'Artista Anônimo',
    });

    expect(model.identity.status).toBe('IMPLEMENTED');
    expect(model.identity.confidence.isrc).toBe(0.0);
    expect(model.identity.isrc).toBeUndefined();
  });
});

describe('2. Deep Search Engine (Pesquisa & Reconciliação Fonográfica)', () => {
  const engine = new DeepSearchEngine();

  it('reconcilia gravação canônica de Garota de Ipanema com metadados verificados', async () => {
    const res = await engine.searchAndReconcile({
      title: 'Garota de Ipanema',
      artist: 'João Gilberto',
    });

    expect(res.status).toBe('VERIFIED');
    expect(res.canonicalIdentity.isrc).toBe('USPR36400010');
    expect(res.canonicalIdentity.releaseYear).toBe(1964);
    expect(res.canonicalIdentity.album).toBe('Getz/Gilberto');
    expect(res.sourcesConsulted).toContain('MusicBrainz');
    expect(res.sourcesConsulted).toContain('Discogs');
  });

  it('detecta e documenta discrepância de ano de remaster vs lançamento original', async () => {
    const res = await engine.searchAndReconcile({
      title: 'Satisfaction',
      artist: 'The Rolling Stones',
      yearHint: 2002, // ano do remaster SACD, não do single original
    });

    expect(res.canonicalIdentity.releaseYear).toBe(1965); // Preserva o lançamento original
    expect(res.discrepancies.length).toBeGreaterThan(0);
    const yearDisc = res.discrepancies.find((d) => d.attribute === 'releaseYear');
    expect(yearDisc).toBeDefined();
    expect(yearDisc?.conflictingValues[0].value).toBe(2002);
    expect(yearDisc?.resolvedValue).toBe(1965);
  });

  it('responde com honestidade sobre obras ausentes do catálogo sem criar falsos positivos', async () => {
    const res = await engine.searchAndReconcile({
      title: 'Musica Totalmente Inexistente X999',
      artist: 'Artista Ficticio',
    });

    expect(res.status).toBe('DECLARED');
    expect(res.canonicalIdentity.isrc).toBeUndefined();
    expect(res.overallConfidence).toBeLessThan(0.7);
  });
});

describe('3. Audio Intelligence Engine (Duração Integral & Transparência de Stems)', () => {
  const engine = new AudioIntelligenceEngine();

  it('analisa gravação respeitando sua duração integral sem truncamento', () => {
    const res = engine.analyzeRecording({
      sampleRate: 44100,
      durationSeconds: 230.5, // Summer Sun duração real
      knownMetadata: {
        title: 'Summer Sun',
        artist: 'Common Saints',
        bpmHint: 82,
        keyHint: 'D minor',
      },
    });

    expect(res.temporal.durationMs).toBe(230500);
    expect(res.temporal.globalBpm).toBe(82);
    expect(res.harmonic.primaryKey).toBe('D minor');
    expect(res.harmonic.scaleType).toBe('minor');
    expect(res.structural.sections.length).toBeGreaterThanOrEqual(4); // Intro, Verse, Chorus, Outro
  });

  it('avalia stems com honestidade absoluta: declara HPSS como harmônico/percussivo e alerta que não isola baixo ou guitarra', () => {
    const res = engine.analyzeRecording({
      sampleRate: 44100,
      durationSeconds: 60.0,
    });

    const hpssHarmonic = res.stems.find((s) => s.stemType === 'hpss_harmonic');
    expect(hpssHarmonic?.verified).toBe(true);

    const bass = res.stems.find((s) => s.stemType === 'bass');
    expect(bass?.verified).toBe(false);
    expect(bass?.warning).toContain('HPSS não isola baixo');

    const guitar = res.stems.find((s) => s.stemType === 'guitar_isolated');
    expect(guitar?.verified).toBe(false);
    expect(guitar?.warning).toContain('camada harmônica mista');
  });
});

describe('4. Instrument Engine & SoundFont Registry (Sonic Realism)', () => {
  it('registra os 4 grupos instrumentais prioritários com propriedades acústicas comprovadas', () => {
    const nylon = INSTRUMENT_TECHNICAL_REGISTRY['acoustic_guitar_nylon'];
    expect(nylon).toBeDefined();
    expect(nylon.lowestFrequencyHz).toBeCloseTo(82.41, 1); // E2
    expect(nylon.techniquesSupported).toContain('fingerpicking_pima');

    const clean = INSTRUMENT_TECHNICAL_REGISTRY['electric_guitar_clean'];
    expect(clean).toBeDefined();
    expect(clean.techniquesSupported).toContain('bends');

    const bass4 = INSTRUMENT_TECHNICAL_REGISTRY['electric_bass_4'];
    expect(bass4).toBeDefined();
    expect(bass4.lowestFrequencyHz).toBeCloseTo(41.2, 1); // E1

    const bass5 = INSTRUMENT_TECHNICAL_REGISTRY['electric_bass_5'];
    expect(bass5).toBeDefined();
    expect(bass5.lowestFrequencyHz).toBeCloseTo(30.87, 1); // B0 (Low B)

    const upright = INSTRUMENT_TECHNICAL_REGISTRY['acoustic_upright_bass'];
    expect(upright).toBeDefined();
    expect(upright.category).toBe('bass');
    expect(upright.techniquesSupported).toContain('acoustic_pizzicato');
  });

  it('converte corretamente alturas MIDI para notas de afinação e vice-versa', () => {
    expect(midiToNoteName(40)).toBe('E2');  // 6ª corda violão
    expect(midiToNoteName(64)).toBe('E4');  // 1ª corda violão
    expect(midiToNoteName(28)).toBe('E1');  // 4ª corda baixo
    expect(midiToNoteName(23)).toBe('B0');  // 5ª corda baixo (Low B)

    expect(noteNameToMidi('E2')).toBe(40);
    expect(noteNameToMidi('E4')).toBe(64);
    expect(noteNameToMidi('B0')).toBe(23);
  });
});

describe('5. Performance Engine & Afinador Instrumental Profissional', () => {
  const engine = PerformanceEngine.getInstance();

  it('avalia afinação perfeita de Violão/Guitarra em E2 (82.41 Hz) com 0 cents de desvio', () => {
    const res = engine.measureTuning('guitar_standard', 82.41);
    expect(res).not.toBeNull();
    expect(res?.closestNote).toBe('E2');
    expect(res?.centsDeviation).toBeCloseTo(0.0, 1);
    expect(res?.inTune).toBe(true);
  });

  it('detecta nota desafinada para cima em E2 (84.0 Hz) indicando desvio positivo', () => {
    const res = engine.measureTuning('guitar_standard', 84.0);
    expect(res).not.toBeNull();
    expect(res?.closestNote).toBe('E2');
    expect(res?.centsDeviation).toBeGreaterThan(5.0); // Fora do limiar de 5 cents
    expect(res?.inTune).toBe(false);
  });

  it('afere com precisão a corda Si grave (Low B0 = 30.87 Hz) no Baixo de 5 Cordas', () => {
    const res = engine.measureTuning('electric_bass_5', 30.87);
    expect(res).not.toBeNull();
    expect(res?.closestNote).toBe('B0');
    expect(res?.expectedFrequencyHz).toBeCloseTo(30.87, 2);
    expect(res?.inTune).toBe(true);
  });

  it('afere a fundamental de Contrabaixo Acústico em E1 (41.2 Hz)', () => {
    const res = engine.measureTuning('acoustic_upright_bass', 41.2);
    expect(res).not.toBeNull();
    expect(res?.closestNote).toBe('E1');
    expect(res?.inTune).toBe(true);
  });
});
