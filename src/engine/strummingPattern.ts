// src/engine/strummingPattern.ts
// Motor Teórico e Acústico de Levadas (Strumming Patterns) e Dedilhados (Fingerpicking)
// Suporte a direção de palhetada (down/up), notas abafadas (palm mute/chuk), acentuações,
// subdivisões rítmicas (16 avos), compassos, dedilhado polifônico (P-I-M-A) e reprodução independente.

export type StrokeDirection = 'down' | 'up' | 'muted_down' | 'muted_up' | 'rest';

export interface StrummingStroke {
  beat: number;              // 1, 2, 3, 4
  subdivision: string;       // '1', 'e', '&', 'a', '2', etc.
  subdivisionIndex: number;  // 0 a 15 (para compasso 4/4 em semicolcheias)
  direction: StrokeDirection;
  accent: boolean;           // true se o ataque possui ênfase dinâmica
  strumRatio?: number;       // 1.0 = acorde cheio (6 cordas), 0.5 = graves, 0.4 = agudos
}

export interface StrummingPattern {
  id: string;
  name: string;
  timeSignature: string;      // "4/4", "3/4", "2/4", "6/8"
  bpm: number;
  subdivisionType: '8th' | '16th' | 'triplet';
  strokes: StrummingStroke[];
  description: string;
  section?: string;           // 'Intro', 'Verse', 'Chorus', 'Bridge', 'Outro', 'All'
}

export type FingerpickingFinger = 'p' | 'i' | 'm' | 'a' | 'c'; // polegar, indicador, médio, anelar, mínimo

export interface FingerpickingAttack {
  beat: number;
  subdivision: string;
  subdivisionIndex: number;
  stringNumber: number;      // 1 (E agudo) a 6 (E grave)
  finger?: FingerpickingFinger;
  accent?: boolean;
  isThumbBass?: boolean;     // ataque de bordão (baixo)
}

export interface FingerpickingPattern {
  id: string;
  name: string;
  timeSignature: string;
  bpm: number;
  attacks: FingerpickingAttack[];
  description: string;
  section?: string;
}

/**
 * Padrões canônicos de levadas para as principais vertentes do OnTabs:
 * MPB / Bossa Nova, Rock Internacional, Folk Acústico e Cozy Neo-Soul.
 */
export const CANONICAL_STRUMMING_PATTERNS: Record<string, StrummingPattern> = {
  // 1. Bossa Nova Tradicional (João Gilberto / Garota de Ipanema)
  bossa_nova_standard: {
    id: 'bossa_nova_standard',
    name: 'Bossa Nova João Gilberto (Sincopada)',
    timeSignature: '4/4',
    bpm: 125,
    subdivisionType: '16th',
    description: 'Levada clássica de bossa nova: bordão no tempo e puxada sincopada nos contratempos com antecipação harmônica.',
    section: 'All',
    strokes: [
      { beat: 1, subdivision: '1', subdivisionIndex: 0, direction: 'down', accent: true, strumRatio: 0.6 },
      { beat: 1, subdivision: 'e', subdivisionIndex: 1, direction: 'rest', accent: false },
      { beat: 1, subdivision: '&', subdivisionIndex: 2, direction: 'up', accent: false, strumRatio: 0.8 },
      { beat: 1, subdivision: 'a', subdivisionIndex: 3, direction: 'rest', accent: false },
      { beat: 2, subdivision: '2', subdivisionIndex: 4, direction: 'down', accent: false, strumRatio: 0.5 },
      { beat: 2, subdivision: 'e', subdivisionIndex: 5, direction: 'up', accent: true, strumRatio: 0.8 },
      { beat: 2, subdivision: '&', subdivisionIndex: 6, direction: 'rest', accent: false },
      { beat: 2, subdivision: 'a', subdivisionIndex: 7, direction: 'up', accent: false, strumRatio: 0.8 },
      { beat: 3, subdivision: '3', subdivisionIndex: 8, direction: 'rest', accent: false },
      { beat: 3, subdivision: 'e', subdivisionIndex: 9, direction: 'up', accent: true, strumRatio: 0.8 },
      { beat: 3, subdivision: '&', subdivisionIndex: 10, direction: 'down', accent: false, strumRatio: 0.5 },
      { beat: 3, subdivision: 'a', subdivisionIndex: 11, direction: 'rest', accent: false },
      { beat: 4, subdivision: '4', subdivisionIndex: 12, direction: 'up', accent: true, strumRatio: 0.8 },
      { beat: 4, subdivision: 'e', subdivisionIndex: 13, direction: 'rest', accent: false },
      { beat: 4, subdivision: '&', subdivisionIndex: 14, direction: 'up', accent: false, strumRatio: 0.8 },
      { beat: 4, subdivision: 'a', subdivisionIndex: 15, direction: 'rest', accent: false },
    ],
  },

  // 2. Rock Drive Straight 8ths (Rolling Stones - Satisfaction / Paint It Black)
  rock_drive_8ths: {
    id: 'rock_drive_8ths',
    name: 'Rock Drive 8ths (Palhetada Alternada com Acentos)',
    timeSignature: '4/4',
    bpm: 136,
    subdivisionType: '8th',
    description: 'Palhetada contínua com ênfase forte nos tempos 2 e 4 (backbeat). Ideal para rock clássico e riffs com overdrive.',
    section: 'All',
    strokes: [
      { beat: 1, subdivision: '1', subdivisionIndex: 0, direction: 'down', accent: true, strumRatio: 1.0 },
      { beat: 1, subdivision: '&', subdivisionIndex: 2, direction: 'up', accent: false, strumRatio: 0.7 },
      { beat: 2, subdivision: '2', subdivisionIndex: 4, direction: 'down', accent: true, strumRatio: 1.0 },
      { beat: 2, subdivision: '&', subdivisionIndex: 6, direction: 'up', accent: false, strumRatio: 0.7 },
      { beat: 3, subdivision: '3', subdivisionIndex: 8, direction: 'down', accent: true, strumRatio: 1.0 },
      { beat: 3, subdivision: '&', subdivisionIndex: 10, direction: 'up', accent: false, strumRatio: 0.7 },
      { beat: 4, subdivision: '4', subdivisionIndex: 12, direction: 'down', accent: true, strumRatio: 1.0 },
      { beat: 4, subdivision: '&', subdivisionIndex: 14, direction: 'up', accent: false, strumRatio: 0.7 },
    ],
  },

  // 3. Folk / Ballad Acústica (Pink Floyd - Wish You Were Here / Beatles - Blackbird)
  folk_ballad_16ths: {
    id: 'folk_ballad_16ths',
    name: 'Balada Acústica Folk (D . D U . U D U)',
    timeSignature: '4/4',
    bpm: 70,
    subdivisionType: '16th',
    description: 'A levada mais popular do violão mundial: batida de bordão no tempo 1, seguida de varreduras ascendentes e descendentes.',
    section: 'All',
    strokes: [
      { beat: 1, subdivision: '1', subdivisionIndex: 0, direction: 'down', accent: true, strumRatio: 0.6 },
      { beat: 1, subdivision: 'e', subdivisionIndex: 1, direction: 'rest', accent: false },
      { beat: 1, subdivision: '&', subdivisionIndex: 2, direction: 'rest', accent: false },
      { beat: 1, subdivision: 'a', subdivisionIndex: 3, direction: 'rest', accent: false },
      { beat: 2, subdivision: '2', subdivisionIndex: 4, direction: 'down', accent: true, strumRatio: 1.0 },
      { beat: 2, subdivision: 'e', subdivisionIndex: 5, direction: 'rest', accent: false },
      { beat: 2, subdivision: '&', subdivisionIndex: 6, direction: 'up', accent: false, strumRatio: 0.8 },
      { beat: 2, subdivision: 'a', subdivisionIndex: 7, direction: 'rest', accent: false },
      { beat: 3, subdivision: '3', subdivisionIndex: 8, direction: 'rest', accent: false },
      { beat: 3, subdivision: 'e', subdivisionIndex: 9, direction: 'up', accent: true, strumRatio: 0.8 },
      { beat: 3, subdivision: '&', subdivisionIndex: 10, direction: 'down', accent: false, strumRatio: 1.0 },
      { beat: 3, subdivision: 'a', subdivisionIndex: 11, direction: 'rest', accent: false },
      { beat: 4, subdivision: '4', subdivisionIndex: 12, direction: 'up', accent: false, strumRatio: 0.8 },
      { beat: 4, subdivision: 'e', subdivisionIndex: 13, direction: 'rest', accent: false },
      { beat: 4, subdivision: '&', subdivisionIndex: 14, direction: 'down', accent: false, strumRatio: 0.9 },
      { beat: 4, subdivision: 'a', subdivisionIndex: 15, direction: 'up', accent: false, strumRatio: 0.7 },
    ],
  },

  // 4. Neo-Soul / Cozy Laid-Back (Common Saints - Summer Sun)
  neo_soul_groove: {
    id: 'neo_soul_groove',
    name: 'Neo-Soul Laid-Back com Ghost Chuks (Common Saints)',
    timeSignature: '4/4',
    bpm: 84,
    subdivisionType: '16th',
    description: 'Levada macia e relaxada com batidas abafadas (chuks) na corda e puxadas nos agudos com micro-delay humano.',
    section: 'All',
    strokes: [
      { beat: 1, subdivision: '1', subdivisionIndex: 0, direction: 'down', accent: true, strumRatio: 0.8 },
      { beat: 1, subdivision: 'e', subdivisionIndex: 1, direction: 'rest', accent: false },
      { beat: 1, subdivision: '&', subdivisionIndex: 2, direction: 'muted_down', accent: false, strumRatio: 0.5 },
      { beat: 1, subdivision: 'a', subdivisionIndex: 3, direction: 'up', accent: true, strumRatio: 0.7 },
      { beat: 2, subdivision: '2', subdivisionIndex: 4, direction: 'rest', accent: false },
      { beat: 2, subdivision: 'e', subdivisionIndex: 5, direction: 'up', accent: false, strumRatio: 0.6 },
      { beat: 2, subdivision: '&', subdivisionIndex: 6, direction: 'muted_up', accent: false, strumRatio: 0.4 },
      { beat: 2, subdivision: 'a', subdivisionIndex: 7, direction: 'rest', accent: false },
      { beat: 3, subdivision: '3', subdivisionIndex: 8, direction: 'down', accent: true, strumRatio: 0.8 },
      { beat: 3, subdivision: 'e', subdivisionIndex: 9, direction: 'rest', accent: false },
      { beat: 3, subdivision: '&', subdivisionIndex: 10, direction: 'up', accent: false, strumRatio: 0.7 },
      { beat: 3, subdivision: 'a', subdivisionIndex: 11, direction: 'muted_down', accent: false, strumRatio: 0.5 },
      { beat: 4, subdivision: '4', subdivisionIndex: 12, direction: 'rest', accent: false },
      { beat: 4, subdivision: 'e', subdivisionIndex: 13, direction: 'up', accent: true, strumRatio: 0.7 },
      { beat: 4, subdivision: '&', subdivisionIndex: 14, direction: 'rest', accent: false },
      { beat: 4, subdivision: 'a', subdivisionIndex: 15, direction: 'muted_up', accent: false, strumRatio: 0.4 },
    ],
  },

  // 5. Dream Pop / Indie Laid-Back (Men I Trust - Show Me How)
  dream_pop_lofi: {
    id: 'dream_pop_lofi',
    name: 'Dream Pop Lo-Fi com Espaço & Arpejo Suave (Men I Trust)',
    timeSignature: '4/4',
    bpm: 82,
    subdivisionType: '16th',
    description: 'Levada etérea e espaçosa: acordes dedilhados no tempo 1 e antecipação no contratempo do tempo 3, com silêncio musical e sustentação natural.',
    section: 'All',
    strokes: [
      { beat: 1, subdivision: '1', subdivisionIndex: 0, direction: 'down', accent: true, strumRatio: 0.7 },
      { beat: 1, subdivision: '&', subdivisionIndex: 2, direction: 'rest', accent: false },
      { beat: 2, subdivision: '2', subdivisionIndex: 4, direction: 'rest', accent: false },
      { beat: 2, subdivision: '&', subdivisionIndex: 6, direction: 'up', accent: false, strumRatio: 0.5 },
      { beat: 3, subdivision: '3', subdivisionIndex: 8, direction: 'rest', accent: false },
      { beat: 3, subdivision: '&', subdivisionIndex: 10, direction: 'down', accent: true, strumRatio: 0.6 },
      { beat: 4, subdivision: '4', subdivisionIndex: 12, direction: 'rest', accent: false },
      { beat: 4, subdivision: '&', subdivisionIndex: 14, direction: 'rest', accent: false },
    ],
  },

  // 5. Samba-Rock Brasileiro (Jorge Ben - Mas Que Nada)
  samba_rock_groove: {
    id: 'samba_rock_groove',
    name: 'Samba-Rock Brasileiro (Palhetada Raspada)',
    timeSignature: '4/4',
    bpm: 120,
    subdivisionType: '16th',
    description: 'Levada dançante com ataques abafados rápidos, simulando tamborim e frigideira na guitarra/violão.',
    section: 'All',
    strokes: [
      { beat: 1, subdivision: '1', subdivisionIndex: 0, direction: 'down', accent: true, strumRatio: 0.9 },
      { beat: 1, subdivision: 'e', subdivisionIndex: 1, direction: 'muted_up', accent: false },
      { beat: 1, subdivision: '&', subdivisionIndex: 2, direction: 'down', accent: false, strumRatio: 0.6 },
      { beat: 1, subdivision: 'a', subdivisionIndex: 3, direction: 'up', accent: true, strumRatio: 0.8 },
      { beat: 2, subdivision: '2', subdivisionIndex: 4, direction: 'muted_down', accent: false },
      { beat: 2, subdivision: 'e', subdivisionIndex: 5, direction: 'up', accent: false, strumRatio: 0.7 },
      { beat: 2, subdivision: '&', subdivisionIndex: 6, direction: 'down', accent: true, strumRatio: 0.9 },
      { beat: 2, subdivision: 'a', subdivisionIndex: 7, direction: 'muted_up', accent: false },
      { beat: 3, subdivision: '3', subdivisionIndex: 8, direction: 'down', accent: true, strumRatio: 0.9 },
      { beat: 3, subdivision: 'e', subdivisionIndex: 9, direction: 'muted_up', accent: false },
      { beat: 3, subdivision: '&', subdivisionIndex: 10, direction: 'down', accent: false, strumRatio: 0.6 },
      { beat: 3, subdivision: 'a', subdivisionIndex: 11, direction: 'up', accent: true, strumRatio: 0.8 },
      { beat: 4, subdivision: '4', subdivisionIndex: 12, direction: 'muted_down', accent: false },
      { beat: 4, subdivision: 'e', subdivisionIndex: 13, direction: 'up', accent: false, strumRatio: 0.7 },
      { beat: 4, subdivision: '&', subdivisionIndex: 14, direction: 'down', accent: true, strumRatio: 0.9 },
      { beat: 4, subdivision: 'a', subdivisionIndex: 15, direction: 'muted_up', accent: false },
    ],
  },
};

/**
 * Padrões Canônicos de Dedilhado (Fingerpicking P-I-M-A)
 */
export const CANONICAL_FINGERPICKING_PATTERNS: Record<string, FingerpickingPattern> = {
  // 1. Choro / Seresta / Carinhoso (Pixinguinha)
  choro_arpeggio: {
    id: 'choro_arpeggio',
    name: 'Dedilhado Choro Clássico (Baixaria & P-I-M-A)',
    timeSignature: '2/4',
    bpm: 84,
    description: 'Polegar ataca a nota fundamental no tempo, seguido por arpejo suave de indicador, médio e anelar.',
    section: 'All',
    attacks: [
      { beat: 1, subdivision: '1', subdivisionIndex: 0, stringNumber: 5, finger: 'p', isThumbBass: true, accent: true },
      { beat: 1, subdivision: '&', subdivisionIndex: 2, stringNumber: 3, finger: 'i' },
      { beat: 1, subdivision: 'a', subdivisionIndex: 3, stringNumber: 2, finger: 'm' },
      { beat: 2, subdivision: '2', subdivisionIndex: 4, stringNumber: 1, finger: 'a', accent: true },
      { beat: 2, subdivision: '&', subdivisionIndex: 6, stringNumber: 2, finger: 'm' },
      { beat: 2, subdivision: 'a', subdivisionIndex: 7, stringNumber: 3, finger: 'i' },
    ],
  },

  // 2. Blackbird (The Beatles)
  blackbird_fingerpicking: {
    id: 'blackbird_fingerpicking',
    name: 'Dedilhado Folk Travis-Style (Blackbird)',
    timeSignature: '4/4',
    bpm: 94,
    description: 'Ataque simultâneo de polegar no bordão e anelar na prima, com batida rítmica de indicador na terceira corda.',
    section: 'All',
    attacks: [
      { beat: 1, subdivision: '1', subdivisionIndex: 0, stringNumber: 5, finger: 'p', isThumbBass: true, accent: true },
      { beat: 1, subdivision: '1', subdivisionIndex: 0, stringNumber: 2, finger: 'm', accent: true },
      { beat: 1, subdivision: '&', subdivisionIndex: 2, stringNumber: 3, finger: 'i' },
      { beat: 2, subdivision: '2', subdivisionIndex: 4, stringNumber: 2, finger: 'm' },
      { beat: 2, subdivision: '&', subdivisionIndex: 6, stringNumber: 3, finger: 'i' },
      { beat: 3, subdivision: '3', subdivisionIndex: 8, stringNumber: 5, finger: 'p', isThumbBass: true, accent: true },
      { beat: 3, subdivision: '3', subdivisionIndex: 8, stringNumber: 2, finger: 'm', accent: true },
      { beat: 3, subdivision: '&', subdivisionIndex: 10, stringNumber: 3, finger: 'i' },
      { beat: 4, subdivision: '4', subdivisionIndex: 12, stringNumber: 2, finger: 'm' },
      { beat: 4, subdivision: '&', subdivisionIndex: 14, stringNumber: 3, finger: 'i' },
    ],
  },
};

/**
 * Retorna o padrão de levada específico para cada música do catálogo do OnTabs.
 */
export function getSongStrummingPattern(songId: string, title?: string): StrummingPattern {
  const normTitle = (title || songId).toLowerCase();

  if (normTitle.includes('ipanema') || normTitle.includes('chega de saudade') || normTitle.includes('aguas') || normTitle.includes('águas')) {
    return CANONICAL_STRUMMING_PATTERNS.bossa_nova_standard;
  }
  if (normTitle.includes('mas que nada') || normTitle.includes('samba')) {
    return CANONICAL_STRUMMING_PATTERNS.samba_rock_groove;
  }
  if (normTitle.includes('satisfaction') || normTitle.includes('paint it black') || normTitle.includes('sympathy')) {
    return CANONICAL_STRUMMING_PATTERNS.rock_drive_8ths;
  }
  if (normTitle.includes('show me how') || normTitle.includes('men i trust')) {
    return CANONICAL_STRUMMING_PATTERNS.dream_pop_lofi;
  }
  if (
    normTitle.includes('summer sun') ||
    normTitle.includes('idris') ||
    normTitle.includes('secret song') ||
    normTitle.includes('texas sun') ||
    normTitle.includes('our love') ||
    normTitle.includes('thee sacred') ||
    normTitle.includes('three second')
  ) {
    return CANONICAL_STRUMMING_PATTERNS.neo_soul_groove;
  }
  if (normTitle.includes('wish you were here') || normTitle.includes('wild horses') || normTitle.includes('angie') || normTitle.includes('como nossos pais')) {
    return CANONICAL_STRUMMING_PATTERNS.folk_ballad_16ths;
  }

  // Padrão default
  return CANONICAL_STRUMMING_PATTERNS.folk_ballad_16ths;
}

/**
 * Retorna o padrão de dedilhado específico se a música contiver arranjo arpejado.
 */
export function getSongFingerpickingPattern(songId: string, title?: string): FingerpickingPattern | null {
  const normTitle = (title || songId).toLowerCase();

  if (normTitle.includes('carinhoso') || normTitle.includes('odeon') || normTitle.includes('atraente')) {
    return CANONICAL_FINGERPICKING_PATTERNS.choro_arpeggio;
  }
  if (normTitle.includes('blackbird') || normTitle.includes('angie')) {
    return CANONICAL_FINGERPICKING_PATTERNS.blackbird_fingerpicking;
  }

  return null;
}

/**
 * Gera visualização em ASCII de alta legibilidade estilo Ultimate Guitar para inclusão na tablatura exportada.
 */
export function formatStrummingAscii(pattern: StrummingPattern): string {
  const subDivLabels: string[] = [];
  const arrowsLabels: string[] = [];
  const accentsLabels: string[] = [];

  for (const s of pattern.strokes) {
    const pad = s.subdivision.padEnd(3, ' ');
    subDivLabels.push(pad);

    let arrow = '·';
    if (s.direction === 'down') arrow = '↓';
    else if (s.direction === 'up') arrow = '↑';
    else if (s.direction === 'muted_down') arrow = '↓x';
    else if (s.direction === 'muted_up') arrow = '↑x';
    else if (s.direction === 'rest') arrow = '—';

    arrowsLabels.push(arrow.padEnd(3, ' '));
    accentsLabels.push(s.accent ? '>  ' : '   ');
  }

  return [
    `=== PADRÃO DE LEVADA / STRUMMING PATTERN: ${pattern.name} ===`,
    `Compasso: ${pattern.timeSignature} | Andamento: ${pattern.bpm} BPM | Subdivisão: ${pattern.subdivisionType}`,
    pattern.description ? `Instrução: ${pattern.description}` : '',
    '',
    `Tempos:    ${subDivLabels.join(' ')}`,
    `Palhetada: ${arrowsLabels.join(' ')}`,
    `Acentuação:${accentsLabels.join(' ')}`,
    'Legenda: ↓ = Batida para Baixo | ↑ = Batida para Cima | x = Nota Abafada (Mute) | > = Ataque Acentuado',
    '========================================================================',
  ].filter(Boolean).join('\n');
}

/**
 * Síntese acústica dedicada para reprodução independente da levada rítmica (sem necessidade da música inteira).
 */
export function playStrummingStrokeAudio(
  audioCtx: AudioContext,
  stroke: StrummingStroke,
  chordFrequencies: number[] = [82.4, 110.0, 146.8, 196.0, 246.9, 329.6], // E standard
  targetNode: AudioNode,
  startTime: number
): void {
  if (stroke.direction === 'rest') return;

  const isDown = stroke.direction === 'down' || stroke.direction === 'muted_down';
  const isMuted = stroke.direction === 'muted_down' || stroke.direction === 'muted_up';
  const accentGain = stroke.accent ? 1.35 : 1.0;

  // Staggering: palhetada para baixo varre cordas 6 -> 1, para cima varre 1 -> 6
  const freqs = isDown ? [...chordFrequencies] : [...chordFrequencies].reverse();
  const staggerDelay = isMuted ? 0.005 : 0.012; // segundos entre cordas

  freqs.forEach((freq, idx) => {
    const stringTime = startTime + idx * staggerDelay;

    if (isMuted) {
      // Som percussivo e seco (chuk / abafado)
      const noiseBuffer = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * 0.04), audioCtx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audioCtx.sampleRate * 0.01));
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = noiseBuffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq * 1.5, stringTime);
      filter.Q.setValueAtTime(2.0, stringTime);

      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.3 * accentGain, stringTime);
      gain.gain.exponentialRampToValueAtTime(0.001, stringTime + 0.04);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(targetNode);
      noise.start(stringTime);
      noise.stop(stringTime + 0.05);
    } else {
      // Corda de violão acústico dedilhada
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const filter = audioCtx.createBiquadFilter();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, stringTime);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(stroke.accent ? 4200 : 2800, stringTime);
      filter.frequency.exponentialRampToValueAtTime(800, stringTime + 0.3);

      const peakVol = 0.22 * accentGain;
      gain.gain.setValueAtTime(0.001, stringTime);
      gain.gain.linearRampToValueAtTime(peakVol, stringTime + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, stringTime + (stroke.accent ? 0.45 : 0.28));

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(targetNode);

      osc.start(stringTime);
      osc.stop(stringTime + 0.5);
    }
  });
}
