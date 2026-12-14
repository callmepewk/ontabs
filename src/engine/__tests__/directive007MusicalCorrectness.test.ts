// Diretiva 007 · P1 — correção musical dos defeitos confirmados no inventário P0.
import { describe, it, expect } from 'vitest';
import { optimizeFretSequence, optimizeFretSequenceGlobal, shapeSpan } from '../fretOptimization';
import { scientificToMidi } from '../notes';

// Voicings de referência (alturas reais de violão em afinação padrão), abertos e com pestana
const VOICINGS: Record<string, string[]> = {
  'E (aberto)': ['E2', 'B2', 'E3', 'G#3', 'B3', 'E4'],
  'A (aberto)': ['A2', 'E3', 'A3', 'C#4', 'E4'],
  'D (aberto)': ['D3', 'A3', 'D4', 'F#4'],
  'G (aberto)': ['G2', 'B2', 'D3', 'G3', 'B3', 'G4'],
  'C (aberto)': ['C3', 'E3', 'G3', 'C4', 'E4'],
  'Am (aberto)': ['A2', 'E3', 'A3', 'C4', 'E4'],
  'Em (aberto)': ['E2', 'B2', 'E3', 'G3', 'B3', 'E4'],
  'F (pestana 1)': ['F2', 'C3', 'F3', 'A3', 'C4', 'F4'],
  'Bm (pestana 2)': ['B2', 'F#3', 'B3', 'D4', 'F#4'],
  'B7 (aberto)': ['B2', 'D#3', 'A3', 'B3', 'F#4'],
  'C#m (pestana 4)': ['C#3', 'G#3', 'C#4', 'E4', 'G#4'],
  'G (pestana 3)': ['G2', 'D3', 'G3', 'B3', 'D4', 'G4'],
  'Power chord E5': ['E2', 'B2', 'E3'],
};
const toNotes = (names: string[], t = 0) => names.map((n) => ({ timestamp: t, midi: scientificToMidi(n) }));
const TUNING = [40, 45, 50, 55, 59, 64];

describe('Digitação de acordes (antes: duas notas na mesma corda)', () => {
  for (const [name, notes] of Object.entries(VOICINGS)) {
    it(`${name}: uma nota por corda, todas as notas mantidas, altura exata, abertura ≤ 5 casas`, () => {
      for (const res of [optimizeFretSequence(toNotes(notes), 'guitar'), optimizeFretSequenceGlobal(toNotes(notes), 'guitar').path]) {
        expect(res).toHaveLength(notes.length);
        expect(new Set(res.map((r) => r.stringNumber)).size).toBe(res.length);
        for (const r of res) expect(TUNING[6 - r.stringNumber] + r.fret).toBe(r.midi);
        expect(shapeSpan(res)).toBeLessThanOrEqual(5);
      }
    });
  }

  it('o Mi maior aberto sai na forma aberta clássica (022100)', () => {
    const res = optimizeFretSequence(toNotes(VOICINGS['E (aberto)']), 'guitar');
    const byString = Object.fromEntries(res.map((r) => [r.stringNumber, r.fret]));
    expect(byString).toEqual({ 6: 0, 5: 2, 4: 2, 3: 1, 2: 0, 1: 0 });
  });

  it('progressão C → Am → F → G: cada acorde tocável, e as notas melódicas entre eles seguem custeadas', () => {
    const seq = [
      ...toNotes(VOICINGS['C (aberto)'], 0), { timestamp: 0.5, midi: scientificToMidi('D4') },
      ...toNotes(VOICINGS['Am (aberto)'], 1), ...toNotes(VOICINGS['F (pestana 1)'], 2), ...toNotes(VOICINGS['G (aberto)'], 3),
    ];
    const res = optimizeFretSequenceGlobal(seq, 'guitar').path;
    expect(res).toHaveLength(seq.length);
    const byTime = new Map<number, number[]>();
    for (const r of res) byTime.set(r.timestamp, [...(byTime.get(r.timestamp) ?? []), r.stringNumber]);
    for (const strings of byTime.values()) expect(new Set(strings).size).toBe(strings.length);
  });

  it('mais notas do que cordas: mantém baixo e melodia, nunca empilha na mesma corda', () => {
    const cluster = toNotes(['E2', 'A2', 'D3', 'G3', 'B3', 'E4', 'A4']);
    const res = optimizeFretSequence(cluster, 'guitar');
    expect(res.length).toBeLessThanOrEqual(6);
    expect(new Set(res.map((r) => r.stringNumber)).size).toBe(res.length);
    expect(res.some((r) => r.midi === scientificToMidi('E2'))).toBe(true); // baixo
    expect(res.some((r) => r.midi === scientificToMidi('A4'))).toBe(true); // melodia
  });

  it('frase de uma nota por vez continua igual (sem regressão no caso monofônico)', () => {
    const melody = [64, 66, 67, 69, 71, 72].map((m, i) => ({ timestamp: i * 0.25, midi: m }));
    const res = optimizeFretSequenceGlobal(melody, 'guitar').path;
    expect(res.map((r) => r.midi)).toEqual(melody.map((m) => m.midi));
  });
});

import { buildGuidedPracticeTargets, evaluateChordPerformance, parseChordSymbol, ACTIVE_LISTENER_PITCH_RANGE, calculateTunerPitch } from '../activeListener';
import { estimatePitchAutocorrelation } from '../audioAnalysis';
import { resolveStrummingPattern, getSongFingerpickingPattern } from '../strummingPattern';

describe('Prática guiada: alvo vem de stringNumber/fret e da afinação da tab (antes: todo alvo = C4 livre)', () => {
  it('Drop D: corda 6 solta = D2, corda 5 casa 2 = B2', () => {
    const t = buildGuidedPracticeTargets({ instrument: 'guitar', tuning: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'], chords: [],
      notes: [{ timestamp: 0, stringNumber: 6, fret: 0 }, { timestamp: 0.5, stringNumber: 5, fret: 2 }] });
    expect(t.map((x) => [x.noteName, x.expectedPitch, x.stringDisplay])).toEqual([['D2', 38, 'Corda 6, Casa 0'], ['B2', 47, 'Corda 5, Casa 2']]);
  });
  it('formato legado strings[] continua funcionando; nota sem posição não vira alvo inventado', () => {
    const t = buildGuidedPracticeTargets({ instrument: 'guitar', tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'], chords: [],
      notes: [{ timestamp: 0, strings: [-1, 1, -1, -1, -1, -1] }, { timestamp: 1 }] });
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ noteName: 'C4', stringNumber: 2, fret: 1 });
  });
  it('baixo 4 cordas: corda 4 solta = E1', () => {
    const t = buildGuidedPracticeTargets({ instrument: 'bass', tuning: [], chords: [], notes: [{ timestamp: 0, stringNumber: 4, fret: 0 }] });
    expect(t[0].noteName).toBe('E1');
  });
});

describe('Avaliação de acorde executado (antes: 5 de 8 casos errados)', () => {
  const m = (...n: string[]) => n.map((x) => scientificToMidi(x));
  const cases: [string, string[], boolean, string][] = [
    ['C', ['C3', 'E3', 'G3'], true, 'MATCH'],
    ['C', ['C3', 'F#3'], false, 'CREATIVE_VARIATION'],
    ['Cm', ['C3', 'E3', 'G3'], false, 'CREATIVE_VARIATION'],
    ['C#m', ['C#3', 'E3', 'G#3'], true, 'MATCH'],
    ['C#m', ['C3', 'E3', 'G3'], false, 'CREATIVE_VARIATION'],
    ['Bdim', ['B2', 'D3', 'F3'], true, 'MATCH'],
    ['Bdim', ['B2', 'D#3', 'F#3'], false, 'CREATIVE_VARIATION'],
    ['G7', ['G2', 'B2', 'D3', 'F3'], true, 'MATCH'],
    ['G7', ['G2', 'B2', 'D3'], true, 'SIMPLIFIED_VOICING'],
    ['C', ['E3', 'G3', 'C4'], true, 'VALID_INVERSION'],
    ['C/E', ['E2', 'G2', 'C3'], true, 'MATCH'],
    ['Am', ['A2', 'E3'], true, 'SIMPLIFIED_VOICING'],
    ['Bb', ['A#2', 'D3', 'F3'], true, 'MATCH'],
  ];
  for (const [chord, notes, ok, status] of cases) {
    it(`${chord} ← ${notes.join(' ')} → ${status}`, () => {
      const r = evaluateChordPerformance(chord, m(...notes));
      expect(r.status).toBe(status);
      expect(r.isCompatible).toBe(ok);
      expect(r.confidence).toBeNull(); // regra, não medição
    });
  }
  it('cifra desconhecida não é avaliada às cegas', () => {
    expect(parseChordSymbol('Xyz')).toBeNull();
    expect(evaluateChordPerformance('H7', m('C3', 'E3')).status).toBe('UNCERTAIN');
  });
});

describe('Detector de altura (NCCF) e faixa do afinador', () => {
  const SR = 44100;
  const tone = (f: number, n = 2048) => Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin(2 * Math.PI * f * i / SR) + 0.25 * Math.sin(4 * Math.PI * f * i / SR) + 0.12 * Math.sin(6 * Math.PI * f * i / SR));
  let seed = 11;
  const noise = (lvl: number) => Float32Array.from({ length: 2048 }, () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5) * 2 * lvl * 1.73);
  const { minHz, maxHz } = ACTIVE_LISTENER_PITCH_RANGE.instrument;

  it('B0 do baixo de 5 cordas (30,87 Hz) é detectado (antes: piso de 35 Hz)', () => {
    const p = estimatePitchAutocorrelation(tone(30.87), SR, 0, 2048, minHz, maxHz, 0.35);
    expect(calculateTunerPitch(p!.frequency)).toMatchObject({ noteName: 'B', octave: 0 });
  });
  it('não cai uma oitava abaixo em notas de guitarra (E2…E5)', () => {
    for (const midi of [40, 45, 52, 64, 76]) {
      const f = 440 * 2 ** ((midi - 69) / 12);
      const p = estimatePitchAutocorrelation(tone(f), SR, 0, 2048, minHz, maxHz, 0.35);
      expect(calculateTunerPitch(p!.frequency)!.midi).toBe(midi);
    }
  });
  it('ruído branco não vira nota (antes, com a normalização errada, a "clareza" era inflada)', () => {
    let falsos = 0;
    for (const lvl of [0.01, 0.03, 0.1]) for (let k = 0; k < 30; k++) if (estimatePitchAutocorrelation(noise(lvl), SR, 0, 2048, minHz, maxHz, 0.35)) falsos++;
    expect(falsos).toBe(0);
  });
  it('com piso de 27 Hz, ruído continua sem nota falsa (isola o defeito de normalização: antes, ~29% dos quadros viravam nota)', () => {
    let falsos = 0;
    for (const lvl of [0.01, 0.03, 0.1]) for (let k = 0; k < 30; k++) if (estimatePitchAutocorrelation(noise(lvl), SR, 0, 2048, 27, 1200, 0.35)) falsos++;
    expect(falsos).toBe(0);
  });
});

describe('Sem evidência, sem padrão inventado', () => {
  it('levada e dedilhado não são escolhidos pelo título', () => {
    expect(resolveStrummingPattern('s', 'Garota de Ipanema', [], 120)).toBeNull();
    expect(getSongFingerpickingPattern('s', 'Angie')).toBeNull();
    expect(getSongFingerpickingPattern('s', 'Carinhoso')).toBeNull();
  });
});

import { describeMicrophoneError, ACTIVE_LISTENER_KNOWN_LIMITS } from '../activeListener';
import { extractWindowChroma } from '../audioAnalysis';
import { identifyChordFromChroma } from '../chords';
import { classifyBackgroundAudioUrl } from '../../features/play/audioEngine';

describe('Ouvinte Ativo: limites e falhas de microfone em linguagem do músico', () => {
  it('permissão negada, sem microfone, ocupado, contexto inseguro e desconexão têm mensagens próprias (antes: texto cru do navegador)', () => {
    expect(describeMicrophoneError({ name: 'NotAllowedError' })).toMatch(/negado/);
    expect(describeMicrophoneError({ name: 'NotFoundError' })).toMatch(/Nenhum microfone/);
    expect(describeMicrophoneError({ name: 'NotReadableError' })).toMatch(/outro programa/);
    expect(describeMicrophoneError({ name: 'NotAllowedError' }, false)).toMatch(/localhost ou por HTTPS/);
    expect(describeMicrophoneError({ name: 'MICROPHONE_DISCONNECTED' })).toMatch(/desconectado/);
    expect(describeMicrophoneError(new Error('Permission denied'))).not.toMatch(/Permission denied/);
  });
  it('declara os limites conhecidos (posição, tempo, zumbido, validação física)', () => {
    const all = ACTIVE_LISTENER_KNOWN_LIMITS.join(' ');
    for (const k of ['corda ou casa', 'tempo', 'Zumbido', 'R-005']) expect(all).toContain(k);
  });
});

describe('Play: áudio enviado pelo usuário (antes: tratado como sintético e nunca tocado)', () => {
  it('classifica a URL do áudio de fundo', () => {
    expect(classifyBackgroundAudioUrl('/api/media/audio/song_123_abc')).toBe('USER_UPLOAD');
    expect(classifyBackgroundAudioUrl('/audio/song_legacy.wav')).toBe('SYNTHETIC_OR_LEGACY');
    expect(classifyBackgroundAudioUrl('synthetic')).toBe('SYNTHETIC_OR_LEGACY');
    expect(classifyBackgroundAudioUrl(undefined)).toBe('SYNTHETIC_OR_LEGACY');
    expect(classifyBackgroundAudioUrl('/audio/comparative/full_mix.wav')).toBe('REMOTE_FILE');
  });
});

describe('Reconhecimento de acorde por áudio (antes: tríade virava 7ª/9ª — C→Cmaj7)', () => {
  const SR = 44100;
  // síntese aditiva com inarmonicidade (gerador diferente do usado no ajuste)
  const str = (f: number, n: number, ph: number) => Float32Array.from({ length: n }, (_, i) => {
    let v = 0; for (let h = 1; h <= 8; h++) { const fh = h * f * Math.sqrt(1 + 0.00012 * h * h); v += (1 / h) * Math.exp(-(1.2 + 0.6 * h) * i / SR) * Math.sin(2 * Math.PI * fh * i / SR + ph * h); } return v; });
  const chord = (midis: number[], n = 8192) => { const o = new Float32Array(n); midis.forEach((m, k) => { const s = str(440 * 2 ** ((m - 69) / 12), n, k * 0.7); for (let i = 0; i < n; i++) o[i] += s[i]; }); return o; };
  const cases: [string, number[]][] = [
    ['C', [48, 52, 55, 60, 64]], ['G', [43, 47, 50, 55, 59, 67]], ['Am', [45, 52, 57, 60, 64]], ['Em', [40, 47, 52, 55, 59, 64]],
    ['D', [50, 57, 62, 66]], ['F', [41, 48, 53, 57, 60, 65]], ['E7', [40, 47, 50, 56, 59, 64]], ['Dm7', [50, 57, 60, 65]],
  ];
  for (const [name, notes] of cases) {
    it(`${name} em janela de 8192 amostras`, () => {
      const top = identifyChordFromChroma(extractWindowChroma(chord(notes), 0, 8192, SR), 1)[0];
      expect(top.name).toBe(name);
    });
  }
});
