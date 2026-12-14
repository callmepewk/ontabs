// src/engine/activeListener.ts
// Ontabs Active Listener - Assistente e Coach Musical Colaborativo
// Afinação cromática em cents e feedback pedagógico sem julgamento ("Divergência vs. Erro").

import { midiToScientific, CHROMATIC_SHARPS } from './notes';
import { CHORD_TEMPLATES } from './chords';
import { extractFrameNotes, estimatePitchAutocorrelation, PitchAnalysisStrategy, ExtractedFrameNote } from './audioAnalysis';
import { extractHarmonicSieveVoices } from './harmonicSieve';
import { INSTRUMENT_CONFIGS, parseTuningToMidi } from './tunings';
import type { Tab } from '@/types/domain';

/**
 * Faixa de busca de f0 do Ouvinte Ativo/afinador. Diretiva 007: o piso era 35 Hz, acima do B0 do
 * baixo de 5 cordas (30,87 Hz) — o preset oferecia a corda, mas ela nunca era detectada.
 */
export const ACTIVE_LISTENER_PITCH_RANGE = {
  instrument: { minHz: 27, maxHz: 1200 },
  vocal: { minHz: 80, maxHz: 900 },
} as const;

export interface TunerResult {
  frequency: number;
  noteName: string;
  octave: number;
  midi: number;
  centsDeviation: number; // -50 a +50
  isInTune: boolean; // desvio <= 5 cents
  referenceA4: number;
}

export interface ChordEvaluationResult {
  expectedChord: string;
  detectedNotes: string[];
  status: 'MATCH' | 'VALID_INVERSION' | 'SIMPLIFIED_VOICING' | 'CREATIVE_VARIATION' | 'UNCERTAIN';
  message: string;
  isCompatible: boolean;
  /** null: avaliação por regra, sem medida de confiança (não inventamos número). */
  confidence: number | null;
}

/**
 * Calcula a nota mais próxima e o desvio em cents para o afinador cromático.
 */
export function calculateTunerPitch(frequency: number, referenceA4 = 440): TunerResult | null {
  if (frequency <= 20 || frequency >= 5000 || isNaN(frequency)) {
    return null;
  }

  const exactMidi = 69 + 12 * Math.log2(frequency / referenceA4);
  const midi = Math.round(exactMidi);
  const centsDeviation = Number(((exactMidi - midi) * 100).toFixed(1));

  const noteScientific = midiToScientific(midi);
  const match = noteScientific.match(/^([A-G][#b]?)(-?\d+)$/);
  const noteName = match ? match[1] : noteScientific;
  const octave = match ? parseInt(match[2], 10) : 4;

  return {
    frequency: Number(frequency.toFixed(2)),
    noteName,
    octave,
    midi,
    centsDeviation,
    isInTune: Math.abs(centsDeviation) <= 5,
    referenceA4,
  };
}

/**
 * Detecção de afinação com desambiguação harmônica (evita travar na 2ª ou 3ª harmônica como fundamental).
 */
export function detectTunerPitchWithHarmonicDisambiguation(
  pcm: Float32Array,
  sampleRate: number,
  referenceA4 = 440
): (TunerResult & { harmonicDisambiguated: boolean }) | null {
  const auto = estimatePitchAutocorrelation(pcm, sampleRate, 0, pcm.length, 40, 1200, 0.3);
  const sieve = extractHarmonicSieveVoices(pcm, {
    sampleRate,
    windowSize: Math.min(4096, pcm.length),
    maxVoices: 2,
    minFreq: 40,
    maxFreq: 1200,
  });

  let chosenFreq = auto ? auto.frequency : 0;
  let harmonicDisambiguated = false;

  if (sieve.length > 0) {
    const fSieve = sieve[0].frequency;
    if (!auto) {
      chosenFreq = fSieve;
      harmonicDisambiguated = true;
    } else {
      const ratio = auto.frequency / Math.max(1e-6, fSieve);
      // Se autocorrelação travou em ~2x ou ~3x da fundamental do crivo harmônico, corrige para a fundamental real
      if ((Math.abs(ratio - 2.0) < 0.08 || Math.abs(ratio - 3.0) < 0.1) && sieve[0].harmonicsFound >= 2) {
        chosenFreq = fSieve;
        harmonicDisambiguated = true;
      }
    }
  }

  if (chosenFreq <= 0) return null;
  const base = calculateTunerPitch(chosenFreq, referenceA4);
  if (!base) return null;
  return { ...base, harmonicDisambiguated };
}

const PC_BY_NAME: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SUFFIX_ALIASES: Record<string, string> = {
  '': '', M: '', maj: '', m: 'm', min: 'm', '-': 'm', '7': '7', dom7: '7', maj7: 'maj7', M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7',
  m7: 'm7', min7: 'm7', '-7': 'm7', dim: 'dim', '°': 'dim', o: 'dim', aug: 'aug', '+': 'aug', sus2: 'sus2', sus4: 'sus4', sus: 'sus4',
  '5': '5', add9: 'add9', '9': '9', maj9: 'maj9', m9: 'm9', m7b5: 'm7b5', 'ø': 'm7b5', dim7: 'dim7', '°7': 'dim7', '7sus4': '7sus4', '6': '6', m6: 'm6',
};

/** Interpreta uma cifra ("C#m7", "Bb/D", "F°") em fundamental, intervalos e baixo. Null se não reconhecida. */
export function parseChordSymbol(symbol: string): { rootPc: number; intervals: number[]; bassPc: number | null; suffix: string } | null {
  const m = String(symbol).trim().match(/^([A-G])([#b♯♭]?)([^/]*)(?:\/([A-G])([#b♯♭]?))?$/);
  if (!m) return null;
  const acc = (x: string) => (x === '#' || x === '♯' ? 1 : x === 'b' || x === '♭' ? -1 : 0);
  const rootPc = (PC_BY_NAME[m[1]] + acc(m[2]) + 12) % 12;
  const suffix = SUFFIX_ALIASES[m[3]];
  if (suffix === undefined) return null;
  const formula = Object.values(CHORD_TEMPLATES).find((f) => f.suffix === suffix);
  if (!formula) return null;
  const bassPc = m[4] ? (PC_BY_NAME[m[4]] + acc(m[5]) + 12) % 12 : null;
  return { rootPc, intervals: formula.intervals, bassPc, suffix };
}

/**
 * Avalia o acorde executado pelo usuário contra a cifra esperada (regra determinística).
 * Diretiva 007 — antes: a fundamental era lida com slice(0,1) (C#m virava C), "m" detectado por
 * substring, e "fundamental + qualquer outra nota" valia MATCH (C+F# = C; C maior = Cm; B = Bdim).
 * Agora: qualquer nota fora do acorde reprova; a terça (qualidade) é obrigatória para MATCH;
 * a quinta pode faltar; sétimas/extensões ausentes contam como voicing simplificado.
 * Mantém a regra de não julgamento nas mensagens. `confidence` = null: é regra, não medição.
 */
export function evaluateChordPerformance(
  expectedChordName: string,
  detectedMidiNotes: number[]
): ChordEvaluationResult {
  const detectedNames = Array.from(new Set(detectedMidiNotes.map((m) => midiToScientific(m).replace(/-?\d+$/, ''))));
  const base = { expectedChord: expectedChordName, detectedNotes: detectedNames, confidence: null };
  const parsed = parseChordSymbol(expectedChordName);
  if (!parsed) {
    return { ...base, status: 'UNCERTAIN', isCompatible: false, message: `Cifra "${expectedChordName}" não reconhecida para comparação.` };
  }
  const pcs = new Set(detectedMidiNotes.map((m) => ((m % 12) + 12) % 12));
  if (pcs.size < 2) {
    return { ...base, status: 'UNCERTAIN', isCompatible: false, message: pcs.size === 0 ? 'Nenhum sinal claro de acorde detectado nesta passagem.' : 'Só uma nota foi detectada; toque o acorde completo.' };
  }
  const chordPcs = new Set(parsed.intervals.map((i) => (parsed.rootPc + i) % 12));
  if (parsed.bassPc !== null) chordPcs.add(parsed.bassPc);
  const foreign = [...pcs].filter((pc) => !chordPcs.has(pc));
  if (foreign.length > 0) {
    const names = foreign.map((pc) => CHROMATIC_SHARPS[pc]).join(', ');
    return { ...base, status: 'CREATIVE_VARIATION', isCompatible: false, message: `Sua interpretação difere da cifra esperada (notas ${names} não fazem parte de ${expectedChordName}); pode funcionar como arranjo autoral.` };
  }
  const thirdInterval = parsed.intervals.find((i) => i === 3 || i === 4);
  const qualityTones = parsed.intervals.filter((i) => i !== 0 && i !== 7); // a quinta pode ser omitida
  const hasRoot = pcs.has(parsed.rootPc);
  const hasThird = thirdInterval === undefined || pcs.has((parsed.rootPc + thirdInterval) % 12);
  const hasAllQuality = qualityTones.every((i) => pcs.has((parsed.rootPc + i) % 12));
  const lowestPc = ((Math.min(...detectedMidiNotes) % 12) + 12) % 12;
  const expectedBass = parsed.bassPc ?? parsed.rootPc;

  if (!hasThird) {
    return { ...base, status: 'SIMPLIFIED_VOICING', isCompatible: true, message: 'Voicing sem a terça (como um power chord): compatível, mas não define se o acorde é maior ou menor.' };
  }
  if (hasRoot && hasAllQuality) {
    if (lowestPc !== expectedBass) {
      return { ...base, status: 'VALID_INVERSION', isCompatible: true, message: 'Acorde completo em inversão (outra nota do acorde no baixo).' };
    }
    return { ...base, status: 'MATCH', isCompatible: true, message: 'Execução do acorde compatível com as notas da referência.' };
  }
  if (!hasRoot) {
    return { ...base, status: 'VALID_INVERSION', isCompatible: true, message: 'Sua execução parece compatível com uma inversão ou voicing sem a fundamental.' };
  }
  return { ...base, status: 'SIMPLIFIED_VOICING', isCompatible: true, message: 'Voicing simplificado: as notas tocadas pertencem ao acorde, mas falta a sétima ou extensão da cifra.' };
}

export const ACTIVE_LISTENER_PRIVACY_DISCLOSURE = {
  mode: 'BROWSER_LOCAL_ONLY',
  audioStorage: 'EPHEMERAL_BUFFER_ZERO_RETENTION',
  serverUpload: false,
  consentRequired: true,
  description: 'O Active Listener processa o áudio do seu microfone 100% no seu navegador para afinador e feedback em tempo real. Nenhum áudio pessoal é gravado ou transmitido para servidores.',
};

export interface ActiveListenerAnalysisResult {
  tuner: TunerResult | null;
  chordEvaluation: ChordEvaluationResult | null;
  detectedNotes: ExtractedFrameNote[];
  strategyUsed: 'monophonic' | 'polyphonic_sieve';
  decisionReason: string;
}

/**
 * Processamento integrado de frames de microfone pelo Active Listener.
 * Suporta modo afinação monofônica ou reconhecimento polifônico de acordes em tempo real.
 */
export function analyzeActiveListenerAudioFrame(
  samples: Float32Array,
  sampleRate = 44100,
  options: {
    mode?: 'tuner' | 'chord_feedback' | 'auto';
    expectedChord?: string;
    referenceA4?: number;
    /** Faixa de busca de f0. Para baixo use ~38 Hz; o padrão (70 Hz) não alcança E1/A1. */
    minFrequency?: number;
    maxFrequency?: number;
  } = {}
): ActiveListenerAnalysisResult {
  const mode = options.mode || 'auto';
  let strategy: PitchAnalysisStrategy = 'monophonic';

  if (mode === 'chord_feedback') {
    strategy = 'polyphonic_sieve';
  } else if (mode === 'auto') {
    strategy = options.expectedChord ? 'auto' : 'monophonic';
  }

  const extraction = extractFrameNotes(samples, sampleRate, {
    strategy,
    minFrequency: options.minFrequency,
    maxFrequency: options.maxFrequency,
  });

  // 1. Afinador cromático (usa a nota dominante)
  const primaryNote = extraction.notes[0];
  const tuner = primaryNote ? calculateTunerPitch(primaryNote.frequency, options.referenceA4 || 440) : null;

  // 2. Avaliação de acorde (quando solicitado ou quando polifônico)
  let chordEvaluation: ChordEvaluationResult | null = null;
  if (options.expectedChord) {
    const midis = extraction.notes.map((n) => n.midi);
    chordEvaluation = evaluateChordPerformance(options.expectedChord, midis);
  }

  return {
    tuner,
    chordEvaluation,
    detectedNotes: extraction.notes,
    strategyUsed: extraction.strategySelected,
    decisionReason: extraction.decisionReason,
  };
}

export type GuidedPitchStatus = 'MATCH' | 'FLAT' | 'SHARP' | 'WRONG_OCTAVE' | 'WRONG_NOTE';

/**
 * Avaliação de altura da prática guiada, com oitava.
 * Tolerância de afinação: ±12 cents conta como MATCH; fora disso, FLAT/SHARP do mesmo semitom.
 * Mesma classe de altura em outra oitava → WRONG_OCTAVE (não é "nota certa").
 */
export function evaluateGuidedPitch(
  detectedMidi: number,
  centsDeviation: number,
  expectedMidi: number,
  toleranceCents = 12,
): { status: GuidedPitchStatus; octaveOffset: number } {
  const octaveOffset = Math.round((detectedMidi - expectedMidi) / 12);
  if (detectedMidi === expectedMidi) {
    if (centsDeviation < -toleranceCents) return { status: 'FLAT', octaveOffset: 0 };
    if (centsDeviation > toleranceCents) return { status: 'SHARP', octaveOffset: 0 };
    return { status: 'MATCH', octaveOffset: 0 };
  }
  if ((((detectedMidi - expectedMidi) % 12) + 12) % 12 === 0) return { status: 'WRONG_OCTAVE', octaveOffset };
  return { status: 'WRONG_NOTE', octaveOffset };
}


// ── Diretiva 007: alvos da prática guiada ─────────────────────────────────────────────────────
export interface GuidedPracticeTarget {
  index: number;
  timestamp: number;
  noteName: string;
  expectedPitch: number;
  stringNumber: number | null;
  fret: number | null;
  chordName?: string;
  stringDisplay: string;
}

/**
 * Converte as notas da tab em alvos da prática guiada.
 * Antes: só lia `note.strings[]` — formato que NENHUM importador grava (todos usam stringNumber/fret)
 * — então todo alvo virava "C4, corda livre"; e usava a afinação padrão em vez da afinação da tab.
 */
export function buildGuidedPracticeTargets(tab: Pick<Tab, 'notes' | 'instrument' | 'tuning' | 'chords'> | null | undefined, limit = 50): GuidedPracticeTarget[] {
  if (!tab?.notes?.length) return [];
  const config = INSTRUMENT_CONFIGS[tab.instrument || 'guitar'] || INSTRUMENT_CONFIGS['guitar']!;
  let tuning = config.defaultTuningMidi;
  if (Array.isArray(tab.tuning) && tab.tuning.length === config.stringsCount) {
    try { tuning = parseTuningToMidi(tab.tuning); } catch { /* afinação inválida: usa a padrão */ }
  }
  const stringCount = tuning.length;
  const out: GuidedPracticeTarget[] = [];
  const sorted = [...tab.notes].filter((n) => !n.isRest).sort((a, b) => a.timestamp - b.timestamp);
  for (const n of sorted) {
    let stringNumber: number | null = null;
    let fret: number | null = null;
    if (n.stringNumber !== undefined && n.fret !== undefined) {
      stringNumber = n.stringNumber; fret = n.fret;
    } else if (Array.isArray(n.strings)) {
      // formato legado: índice 0 = corda 1 (mais aguda), valor = casa (-1 = não tocada)
      const s = n.strings.findIndex((f) => f >= 0);
      if (s >= 0) { stringNumber = s + 1; fret = n.strings[s]; }
    }
    if (stringNumber === null || fret === null || stringNumber < 1 || stringNumber > stringCount) continue; // sem posição: não inventa alvo
    const expectedPitch = tuning[stringCount - stringNumber] + fret;
    const chord = tab.chords?.find((c) => Math.abs(c.timestamp - n.timestamp) < 0.2);
    out.push({
      index: out.length,
      timestamp: n.timestamp,
      noteName: midiToScientific(expectedPitch),
      expectedPitch,
      stringNumber,
      fret,
      chordName: chord?.name,
      stringDisplay: `Corda ${stringNumber}, Casa ${fret}`,
    });
    if (out.length >= limit) break;
  }
  return out;
}


// ── Diretiva 007: limites do Ouvinte Ativo em linguagem do músico ─────────────────────────────
/**
 * Traduz falhas de acesso ao microfone (getUserMedia) em mensagens acionáveis. Antes a tela mostrava
 * a mensagem crua do navegador (geralmente em inglês, ex.: "Permission denied").
 */
export function describeMicrophoneError(err: unknown, secureContext = true): string {
  const name = (err as { name?: string } | null)?.name ?? '';
  if (!secureContext) return 'O microfone só funciona quando o OnTabs é aberto em localhost ou por HTTPS.';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'O acesso ao microfone foi negado. Libere o microfone para este site nas configurações do navegador (ícone de cadeado na barra de endereço) e tente de novo.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'Nenhum microfone foi encontrado. Conecte um microfone ou interface de áudio e tente de novo.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'O microfone está sendo usado por outro programa ou não respondeu. Feche o outro programa e tente de novo.';
    case 'SecurityError':
      return 'O navegador bloqueou o microfone por segurança. Abra o OnTabs em localhost ou por HTTPS.';
    case 'MICROPHONE_DISCONNECTED':
      return 'O microfone foi desconectado durante a escuta. Reconecte e clique em "Ativar Microfone" de novo.';
    case 'UNSUPPORTED':
      return 'Este navegador não oferece acesso ao microfone. Use uma versão recente do Chrome, Edge ou Firefox.';
    default:
      return 'Não foi possível acessar o microfone. Verifique a conexão e as permissões e tente de novo.';
  }
}

/** Limites conhecidos, exibidos ao músico (não são falhas escondidas). */
export const ACTIVE_LISTENER_KNOWN_LIMITS = [
  'Identifica a nota e a oitava; não identifica em qual corda ou casa você tocou (a mesma nota existe em várias posições).',
  'Na prática guiada, o tempo (adiantado/atrasado) não é medido.',
  'Zumbido elétrico (50/60 Hz) e ruído constante podem ser lidos como nota grave; toque em ambiente silencioso e com cabos em bom estado.',
  'A precisão com instrumento e microfone reais ainda não foi validada (protocolo R-005 pendente).',
] as const;
