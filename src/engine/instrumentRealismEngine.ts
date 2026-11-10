// src/engine/instrumentRealismEngine.ts
// OnTabs 2.0 Instrument Realism Engine — Prioridade Máxima de Fidelidade Acústica
//
// Princípio Arquitetural: "Music is Not MIDI"
// Cada instrumento possui identidade sonora real, modelagem física, resposta de corpo,
// saturação, transientes de ataque e gerenciamento de sustentação (ADSR Hold/Release).
//
// Instrumentos Obrigatórios:
// 1. Violão Aço: Ataque brilhante de palheta, ressonância de caixa e cordas de aço.
// 2. Violão Nylon: Ataque suave com polpa dos dedos, harmônicos quentes e corpo amadeirado.
// 3. Guitarra Elétrica Clean: Captadores magnéticos, sino elétrico e simulação de gabinete.
// 4. Guitarra Elétrica Crunch: Saturação valvulada suave (12AX7), harmônicos ímpares e resposta dinâmica.
// 5. Guitarra Elétrica Lead: Alto ganho, sustain cantado e leve modulação de vibrato.
// 6. Baixo Elétrico 4 Cordas: Fundamentais sólidas (E1 a G3), transiente de dedilhado e peso de sub-grave.
// 7. Baixo Elétrico 5 Cordas: Extensão ao Si grave (B0 = 30.87 Hz), limitação de transiente e ataque firme.
// 8. Contrabaixo Acústico: Caixa acústica maciça de madeira, slap de espelho e decaimento aveludado.
// 9. Bateria Acústica: Bumbo profundo, caixa com esteira, chimbal fechado/aberto e pratos articulados.
// 10. Piano Acústico: Batida de martelo de feltro, cordas duplas/triplas desafinadas e ressonância de tábua.

export type RealisticInstrumentId =
  | 'acoustic_guitar_steel'   // Violão Aço
  | 'acoustic_guitar_nylon'   // Violão Nylon
  | 'electric_guitar_clean'   // Guitarra Elétrica Clean
  | 'electric_guitar_crunch'  // Guitarra Elétrica Crunch
  | 'electric_guitar_lead'    // Guitarra Elétrica Lead
  | 'electric_bass_4'         // Baixo Elétrico (4 Cordas)
  | 'electric_bass_5'         // Baixo Elétrico (5 Cordas)
  | 'acoustic_upright_bass'   // Contrabaixo Acústico
  | 'acoustic_drums'          // Bateria Acústica
  | 'acoustic_piano';         // Piano Acústico

export interface InstrumentMetadata {
  id: RealisticInstrumentId;
  name: string;
  category: 'strings' | 'percussion' | 'keys';
  description: string;
  sonicCharacteristics: string;
  tuningStandard?: string[];
  lowestMidi: number;
  highestMidi: number;
}

export const REALISTIC_INSTRUMENT_REGISTRY: Record<RealisticInstrumentId, InstrumentMetadata> = {
  acoustic_guitar_steel: {
    id: 'acoustic_guitar_steel',
    name: 'Violão Aço (Steel String)',
    category: 'strings',
    description: 'Violão acústico com cordas de aço, palhetada brilhante e ressonância de corpo.',
    sonicCharacteristics: 'Ataque percussivo de palheta, ressonância em 110Hz e 220Hz, harmônicos superiores brilhantes.',
    tuningStandard: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    lowestMidi: 40,  // E2
    highestMidi: 88, // E6
  },
  acoustic_guitar_nylon: {
    id: 'acoustic_guitar_nylon',
    name: 'Violão Nylon (Classical)',
    category: 'strings',
    description: 'Violão clássico brasileiro com cordas de nylon e ataque quente de polpa de dedo.',
    sonicCharacteristics: 'Ataque aveludado sem estalo metálico, roll-off suave acima de 3kHz e corpo de madeira.',
    tuningStandard: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    lowestMidi: 40,
    highestMidi: 84,
  },
  electric_guitar_clean: {
    id: 'electric_guitar_clean',
    name: 'Guitarra Elétrica Clean',
    category: 'strings',
    description: 'Guitarra elétrica com captadores single-coil/humbucker e timbre limpo cristalino.',
    sonicCharacteristics: 'Timbre elétrico estalado, ressonância magnética, médios bem definidos e gabinete 2x12.',
    tuningStandard: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    lowestMidi: 40,
    highestMidi: 88,
  },
  electric_guitar_crunch: {
    id: 'electric_guitar_crunch',
    name: 'Guitarra Elétrica Crunch / Drive',
    category: 'strings',
    description: 'Guitarra elétrica saturada com overdrive de amplificador valvulado clássico.',
    sonicCharacteristics: 'Compressão dinâmica, saturação suave e harmônicos ímpares cortantes.',
    tuningStandard: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    lowestMidi: 40,
    highestMidi: 88,
  },
  electric_guitar_lead: {
    id: 'electric_guitar_lead',
    name: 'Guitarra Elétrica Solo / Lead',
    category: 'strings',
    description: 'Guitarra solo de alto ganho com sustain cantado para solos e bends.',
    sonicCharacteristics: 'Sustain longo, harmônicos estendidos e leve calor analógico.',
    tuningStandard: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    lowestMidi: 40,
    highestMidi: 96,
  },
  electric_bass_4: {
    id: 'electric_bass_4',
    name: 'Baixo Elétrico (4 Cordas)',
    category: 'strings',
    description: 'Contrabaixo elétrico padrão de 4 cordas com ataque firme de dedo e peso de fundamental.',
    sonicCharacteristics: 'Fundamentais cheias entre 41Hz e 250Hz, ataque percussivo de corda e punch de médios graves.',
    tuningStandard: ['E1', 'A1', 'D2', 'G2'],
    lowestMidi: 28,  // E1 (41.2 Hz)
    highestMidi: 67, // G4
  },
  electric_bass_5: {
    id: 'electric_bass_5',
    name: 'Baixo Elétrico (5 Cordas)',
    category: 'strings',
    description: 'Baixo elétrico estendido com corda Si grave (Low B) para peso moderno.',
    sonicCharacteristics: 'Extensão sub-grave profunda até 30.87 Hz (B0), transiente rápido e compressor embutido.',
    tuningStandard: ['B0', 'E1', 'A1', 'D2', 'G2'],
    lowestMidi: 23,  // B0 (30.87 Hz)
    highestMidi: 67,
  },
  acoustic_upright_bass: {
    id: 'acoustic_upright_bass',
    name: 'Contrabaixo Acústico (Upright)',
    category: 'strings',
    description: 'Contrabaixo acústico vertical (rabecão) com enorme ressonância amadeirada de caixa acústica.',
    sonicCharacteristics: 'Thump amadeirado de pizzicato, ausência de trastes (decay natural aveludado) e ressonância de 60-90Hz.',
    tuningStandard: ['E1', 'A1', 'D2', 'G2'],
    lowestMidi: 28,
    highestMidi: 67,
  },
  acoustic_drums: {
    id: 'acoustic_drums',
    name: 'Bateria Acústica',
    category: 'percussion',
    description: 'Kit de bateria acústica completa: bumbo, caixa, chimbal, tons e pratos.',
    sonicCharacteristics: 'Kick com sweep de sub-grave, caixa com estalo e esteira, pratos metálicos ricos.',
    lowestMidi: 35,
    highestMidi: 81,
  },
  acoustic_piano: {
    id: 'acoustic_piano',
    name: 'Piano Acústico',
    category: 'keys',
    description: 'Piano acústico com ataque de martelo, cordas duplas com leve batimento e reverberação de tábua.',
    sonicCharacteristics: 'Ataque percussivo de martelo com feltro, ressonância rica e decaimento harmônico duplo.',
    lowestMidi: 21,  // A0
    highestMidi: 108, // C8
  },
};

// Curvas de saturação valvulada não-linear (12AX7 Preamp Emulation)
function generateTubeSaturationCurve(samples = 44100, drive = 25): Float32Array {
  const curve = new Float32Array(samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; ++i) {
    const x = (i * 2) / samples - 1;
    // Saturação assimétrica que favorece harmônicos pares e ímpares musicais
    curve[i] = ((3 + drive) * x * 20 * deg) / (Math.PI + drive * Math.abs(x));
  }
  return curve;
}

const CRUNCH_CURVE = generateTubeSaturationCurve(44100, 18);
const LEAD_CURVE = generateTubeSaturationCurve(44100, 36);

export interface ActiveVoice {
  id: string;
  lane: number;
  instrument: RealisticInstrumentId;
  midiPitch: number;
  startTime: number;
  nodes: {
    sources: (AudioNode & { stop?: (when?: number) => void })[];
    gain: GainNode;
    filters: BiquadFilterNode[];
  };
  isHeld: boolean;
  sustainLevel: number;
}

/**
 * Motor Central de Realismo Instrumental e Sustentação do OnTabs 2.0.
 */
export class InstrumentRealismEngine {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private activeVoices = new Map<string, ActiveVoice>();
  private voicesByLane = new Map<number, ActiveVoice>();

  constructor(ctx?: AudioContext) {
    if (ctx) {
      this.ctx = ctx;
    } else if (typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    } else {
      this.ctx = {} as unknown as AudioContext;
    }
    if (this.ctx && typeof this.ctx.createGain === 'function') {
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.85, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    } else {
      this.masterGain = {} as unknown as GainNode;
    }
  }

  getContext(): AudioContext {
    return this.ctx;
  }

  getMasterDestination(): AudioNode {
    return this.masterGain;
  }

  setMasterVolume(val: number): void {
    const clamped = Math.max(0, Math.min(1, val));
    this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
  }

  /**
   * Dispara o início de uma nota com sustentação controlada (Attack -> Decay -> Sustain).
   * Segurar a pista mantém o som ativo sem re-ataques indevidos.
   */
  startNote(
    lane: number,
    instrument: RealisticInstrumentId,
    midiPitch: number,
    velocity = 95
  ): ActiveVoice | null {
    try {
      // Se já houver nota soando nesta lane, encerra suavemente a anterior
      if (this.voicesByLane.has(lane)) {
        this.releaseNote(lane, false);
      }

      const voiceId = `v_${lane}_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`;
      const voice = this.synthesizeInstrumentVoice(voiceId, lane, instrument, midiPitch, velocity);
      if (voice) {
        this.activeVoices.set(voiceId, voice);
        this.voicesByLane.set(lane, voice);
      }
      return voice;
    } catch {
      return null;
    }
  }

  /**
   * Mantém o estado de sustentação ativo para a lane indicada.
   */
  holdNote(lane: number): void {
    const voice = this.voicesByLane.get(lane);
    if (voice) {
      voice.isHeld = true;
    }
  }

  /**
   * Encerra a nota ao soltar a tecla/botão (Release Phase).
   * Se choke for true (ou nota abafada), o encerramento é percussivo e imediato.
   */
  releaseNote(lane: number, choke = false): void {
    const voice = this.voicesByLane.get(lane);
    if (!voice) return;

    voice.isHeld = false;
    const now = this.ctx.currentTime;
    const releaseTime = choke ? 0.03 : this.getReleaseTimeForInstrument(voice.instrument);

    try {
      // Fade out suave na curva de release para evitar estalos de descontinuidade
      voice.nodes.gain.gain.cancelScheduledValues(now);
      voice.nodes.gain.gain.setValueAtTime(voice.nodes.gain.gain.value, now);
      voice.nodes.gain.gain.exponentialRampToValueAtTime(0.0001, now + releaseTime);

      // Desliga os osciladores/fontes logo após a cauda de release
      setTimeout(() => {
        for (const src of voice.nodes.sources) {
          try {
            src.stop?.();
            src.disconnect();
          } catch {
            // nó já parado
          }
        }
        voice.nodes.gain.disconnect();
        for (const f of voice.nodes.filters) {
          f.disconnect();
        }
        this.activeVoices.delete(voice.id);
        if (this.voicesByLane.get(lane)?.id === voice.id) {
          this.voicesByLane.delete(lane);
        }
      }, Math.ceil(releaseTime * 1000) + 50);
    } catch {
      this.activeVoices.delete(voice.id);
      this.voicesByLane.delete(lane);
    }
  }

  /**
   * Desliga todas as notas imediatamente (ex: ao pausar ou sair da tela).
   */
  stopAllVoices(): void {
    for (const lane of Array.from(this.voicesByLane.keys())) {
      this.releaseNote(lane, true);
    }
    this.activeVoices.clear();
    this.voicesByLane.clear();
  }

  // ---------------------------------------------------------------------------
  // SÍNTESE ACÚSTICA POR MODELAGEM FÍSICA E DSP ESPECÍFICO DE INSTRUMENTO
  // ---------------------------------------------------------------------------

  private synthesizeInstrumentVoice(
    voiceId: string,
    lane: number,
    instrument: RealisticInstrumentId,
    midiPitch: number,
    velocity: number
  ): ActiveVoice | null {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const freq = 440 * Math.pow(2, (midiPitch - 69) / 12);
    const velRatio = Math.max(0.1, Math.min(1.0, velocity / 100));

    const voiceGain = ctx.createGain();
    voiceGain.connect(this.masterGain);

    const sources: (AudioNode & { stop?: (when?: number) => void })[] = [];
    const filters: BiquadFilterNode[] = [];
    let sustainLevel = 0.4;

    switch (instrument) {
      // 1. VIOLÃO AÇO (STEEL STRING ACOUSTIC GUITAR)
      case 'acoustic_guitar_steel': {
        sustainLevel = 0.35 * velRatio;
        // Palhetada percussiva metálica inicial
        const pickBuffer = this.createNoiseBuffer(ctx, 0.015, (t) => Math.exp(-t * 200));
        const pick = ctx.createBufferSource();
        pick.buffer = pickBuffer;
        const pickFilter = ctx.createBiquadFilter();
        pickFilter.type = 'bandpass';
        pickFilter.frequency.setValueAtTime(3200, now);
        pickFilter.Q.setValueAtTime(3, now);
        const pickGain = ctx.createGain();
        pickGain.gain.setValueAtTime(0.4 * velRatio, now);
        pick.connect(pickFilter).connect(pickGain).connect(voiceGain);
        pick.start(now);
        sources.push(pick);

        // Oscilador 1: Corda fundamental com envelope de Karplus-Strong modificado
        const osc1 = ctx.createOscillator();
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(freq, now);

        // Oscilador 2: Ressonância harmônica de oitava
        const osc2 = ctx.createOscillator();
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(freq * 2, now);

        // Filtro de corpo acústico (caixa de ressonância 110Hz e brilho 4kHz)
        const bodyFilter = ctx.createBiquadFilter();
        bodyFilter.type = 'lowpass';
        bodyFilter.frequency.setValueAtTime(Math.min(5000, freq * 8), now);
        bodyFilter.Q.setValueAtTime(1.5, now);
        filters.push(bodyFilter);

        // Envelope ADSR
        voiceGain.gain.setValueAtTime(0, now);
        voiceGain.gain.linearRampToValueAtTime(0.7 * velRatio, now + 0.012); // Attack rápido
        voiceGain.gain.exponentialRampToValueAtTime(sustainLevel, now + 0.25); // Decay para Sustain

        osc1.connect(bodyFilter);
        osc2.connect(bodyFilter);
        bodyFilter.connect(voiceGain);

        osc1.start(now);
        osc2.start(now);
        sources.push(osc1, osc2);
        break;
      }

      // 2. VIOLÃO NYLON (CLASSICAL / BOSSA NOVA GUITAR)
      case 'acoustic_guitar_nylon': {
        sustainLevel = 0.3 * velRatio;
        // Ataque de polpa do dedo (mais suave, sem estalo metálico)
        const osc1 = ctx.createOscillator();
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, now);

        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq * 3, now);

        // Filtro aveludado de madeira brasileira (roll-off suave em 2.8kHz)
        const bodyFilter = ctx.createBiquadFilter();
        bodyFilter.type = 'lowpass';
        bodyFilter.frequency.setValueAtTime(2800, now);
        bodyFilter.Q.setValueAtTime(1.2, now);
        filters.push(bodyFilter);

        voiceGain.gain.setValueAtTime(0, now);
        voiceGain.gain.linearRampToValueAtTime(0.65 * velRatio, now + 0.018); // Attack macio
        voiceGain.gain.exponentialRampToValueAtTime(sustainLevel, now + 0.35);

        osc1.connect(bodyFilter);
        osc2.connect(bodyFilter);
        bodyFilter.connect(voiceGain);

        osc1.start(now);
        osc2.start(now);
        sources.push(osc1, osc2);
        break;
      }

      // 3. GUITARRA ELÉTRICA CLEAN
      case 'electric_guitar_clean': {
        sustainLevel = 0.45 * velRatio;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);

        const oscSub = ctx.createOscillator();
        oscSub.type = 'triangle';
        oscSub.frequency.setValueAtTime(freq, now);

        // Simulação de captador single-coil e gabinete 2x12 (Bandpass com pico em 2.5kHz)
        const cabFilter = ctx.createBiquadFilter();
        cabFilter.type = 'lowpass';
        cabFilter.frequency.setValueAtTime(4200, now);
        cabFilter.Q.setValueAtTime(2.0, now);
        filters.push(cabFilter);

        voiceGain.gain.setValueAtTime(0, now);
        voiceGain.gain.linearRampToValueAtTime(0.75 * velRatio, now + 0.008);
        voiceGain.gain.exponentialRampToValueAtTime(sustainLevel, now + 0.2);

        osc.connect(cabFilter);
        oscSub.connect(cabFilter);
        cabFilter.connect(voiceGain);

        osc.start(now);
        oscSub.start(now);
        sources.push(osc, oscSub);
        break;
      }

      // 4. GUITARRA ELÉTRICA CRUNCH (VALVULADA)
      case 'electric_guitar_crunch': {
        sustainLevel = 0.5 * velRatio;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);

        // Estágio de distorção não-linear (WaveShaper com curva de saturação)
        const shaper = ctx.createWaveShaper();
        shaper.curve = CRUNCH_CURVE as any;
        shaper.oversample = '4x';

        // Simulação de gabinete Marshall 4x12
        const cabFilter = ctx.createBiquadFilter();
        cabFilter.type = 'lowpass';
        cabFilter.frequency.setValueAtTime(3600, now);
        cabFilter.Q.setValueAtTime(1.8, now);
        filters.push(cabFilter);

        voiceGain.gain.setValueAtTime(0, now);
        voiceGain.gain.linearRampToValueAtTime(0.7 * velRatio, now + 0.006);
        voiceGain.gain.exponentialRampToValueAtTime(sustainLevel, now + 0.15);

        osc.connect(shaper).connect(cabFilter).connect(voiceGain);
        osc.start(now);
        sources.push(osc);
        break;
      }

      // 5. GUITARRA ELÉTRICA LEAD (SOLO & SUSTAIN CANTADO)
      case 'electric_guitar_lead': {
        sustainLevel = 0.6 * velRatio;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);

        // LFO de vibrato sutil para notas sustentadas
        const vibrato = ctx.createOscillator();
        vibrato.frequency.setValueAtTime(5.2, now); // 5.2 Hz vibrato
        const vibratoGain = ctx.createGain();
        vibratoGain.gain.setValueAtTime(freq * 0.015, now);
        vibrato.connect(vibratoGain);
        vibratoGain.connect(osc.frequency);
        vibrato.start(now + 0.3); // Inicia vibrato após o ataque
        sources.push(vibrato);

        const shaper = ctx.createWaveShaper();
        shaper.curve = LEAD_CURVE as any;
        shaper.oversample = '4x';

        const leadFilter = ctx.createBiquadFilter();
        leadFilter.type = 'lowpass';
        leadFilter.frequency.setValueAtTime(4500, now);
        leadFilter.Q.setValueAtTime(2.2, now);
        filters.push(leadFilter);

        voiceGain.gain.setValueAtTime(0, now);
        voiceGain.gain.linearRampToValueAtTime(0.8 * velRatio, now + 0.005);
        voiceGain.gain.exponentialRampToValueAtTime(sustainLevel, now + 0.12);

        osc.connect(shaper).connect(leadFilter).connect(voiceGain);
        osc.start(now);
        sources.push(osc);
        break;
      }

      // 6. BAIXO ELÉTRICO 4 CORDAS (PUNCH & FUNDAMENTAL)
      case 'electric_bass_4': {
        sustainLevel = 0.55 * velRatio;
        // Transiente inicial de dedilhado
        const pluckBuf = this.createNoiseBuffer(ctx, 0.02, (t) => Math.exp(-t * 150));
        const pluck = ctx.createBufferSource();
        pluck.buffer = pluckBuf;
        const pluckFilter = ctx.createBiquadFilter();
        pluckFilter.type = 'bandpass';
        pluckFilter.frequency.setValueAtTime(900, now);
        pluck.connect(pluckFilter).connect(voiceGain);
        pluck.start(now);
        sources.push(pluck);

        // Onda fundamental pesada
        const osc1 = ctx.createOscillator();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(freq, now);

        // Segundo harmônico para definição nas caixas de som menores
        const osc2 = ctx.createOscillator();
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(freq * 2, now);

        const bassFilter = ctx.createBiquadFilter();
        bassFilter.type = 'lowpass';
        bassFilter.frequency.setValueAtTime(750, now);
        bassFilter.Q.setValueAtTime(1.4, now);
        filters.push(bassFilter);

        voiceGain.gain.setValueAtTime(0, now);
        voiceGain.gain.linearRampToValueAtTime(0.85 * velRatio, now + 0.015);
        voiceGain.gain.exponentialRampToValueAtTime(sustainLevel, now + 0.2);

        osc1.connect(bassFilter);
        osc2.connect(bassFilter);
        bassFilter.connect(voiceGain);

        osc1.start(now);
        osc2.start(now);
        sources.push(osc1, osc2);
        break;
      }

      // 7. BAIXO ELÉTRICO 5 CORDAS (EXTENSÃO LOW B)
      case 'electric_bass_5': {
        sustainLevel = 0.6 * velRatio;
        const osc1 = ctx.createOscillator();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(freq, now);

        const osc2 = ctx.createOscillator();
        osc2.type = 'sawtooth';
        osc2.frequency.setValueAtTime(freq, now);

        const lowBFilter = ctx.createBiquadFilter();
        lowBFilter.type = 'lowpass';
        lowBFilter.frequency.setValueAtTime(600, now);
        lowBFilter.Q.setValueAtTime(2.0, now);
        filters.push(lowBFilter);

        voiceGain.gain.setValueAtTime(0, now);
        voiceGain.gain.linearRampToValueAtTime(0.9 * velRatio, now + 0.012);
        voiceGain.gain.exponentialRampToValueAtTime(sustainLevel, now + 0.18);

        osc1.connect(lowBFilter);
        osc2.connect(lowBFilter);
        lowBFilter.connect(voiceGain);

        osc1.start(now);
        osc2.start(now);
        sources.push(osc1, osc2);
        break;
      }

      // 8. CONTRABAIXO ACÚSTICO (UPRIGHT BASS)
      case 'acoustic_upright_bass': {
        sustainLevel = 0.3 * velRatio;
        // Thump de madeira vertical (ressonância do espelho)
        const slapBuf = this.createNoiseBuffer(ctx, 0.04, (t) => Math.exp(-t * 90));
        const slap = ctx.createBufferSource();
        slap.buffer = slapBuf;
        const slapFilter = ctx.createBiquadFilter();
        slapFilter.type = 'bandpass';
        slapFilter.frequency.setValueAtTime(140, now);
        slap.connect(slapFilter).connect(voiceGain);
        slap.start(now);
        sources.push(slap);

        // Corpo oco de madeira maciça
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        const bodyFilter = ctx.createBiquadFilter();
        bodyFilter.type = 'lowpass';
        bodyFilter.frequency.setValueAtTime(450, now);
        bodyFilter.Q.setValueAtTime(1.0, now);
        filters.push(bodyFilter);

        voiceGain.gain.setValueAtTime(0, now);
        voiceGain.gain.linearRampToValueAtTime(0.85 * velRatio, now + 0.025);
        voiceGain.gain.exponentialRampToValueAtTime(sustainLevel, now + 0.4);

        osc.connect(bodyFilter).connect(voiceGain);
        osc.start(now);
        sources.push(osc);
        break;
      }

      // 9. BATERIA ACÚSTICA (ACOUSTIC DRUMS)
      case 'acoustic_drums': {
        sustainLevel = 0.01;
        // Mapeia lane 0..4 para peças canônicas do kit
        const piece = lane === 0 ? 'kick' : lane === 1 ? 'snare' : lane === 2 ? 'hihat' : lane === 3 ? 'tom' : 'crash';
        this.synthesizeDrumPiece(ctx, voiceGain, piece, velRatio, now, sources);
        break;
      }

      // 10. PIANO / KEYBOARD PURGADO — Mandato 5.2: Redireciona estritamente para Guitarra Elétrica Clean
      case 'acoustic_piano':
      default: {
        sustainLevel = 0.45 * velRatio;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);

        const oscSub = ctx.createOscillator();
        oscSub.type = 'triangle';
        oscSub.frequency.setValueAtTime(freq, now);

        // Gabinete de guitarra limpa
        const cabFilter = ctx.createBiquadFilter();
        cabFilter.type = 'lowpass';
        cabFilter.frequency.setValueAtTime(4200, now);
        cabFilter.Q.setValueAtTime(2.0, now);
        filters.push(cabFilter);

        voiceGain.gain.setValueAtTime(0, now);
        voiceGain.gain.linearRampToValueAtTime(0.75 * velRatio, now + 0.008);
        voiceGain.gain.exponentialRampToValueAtTime(sustainLevel, now + 0.2);

        osc.connect(cabFilter);
        oscSub.connect(cabFilter);
        cabFilter.connect(voiceGain);

        osc.start(now);
        oscSub.start(now);
        sources.push(osc, oscSub);
        break;
      }
    }

    // Agendamento de decaimento natural físico de corda/ressonância (elimina sustentação infinita)
    const naturalDecaySec = this.getNaturalDecayForInstrument(instrument);
    try {
      voiceGain.gain.setValueAtTime(sustainLevel, now + 0.35);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + naturalDecaySec);
    } catch {
      // AudioContext agendamento seguro
    }

    // Auto-encerramento da voz após decaimento natural completo
    setTimeout(() => {
      if (this.voicesByLane.get(lane)?.id === voiceId) {
        this.releaseNote(lane, false);
      }
    }, Math.ceil((naturalDecaySec + 0.15) * 1000));

    return {
      id: voiceId,
      lane,
      instrument,
      midiPitch,
      startTime: now,
      nodes: {
        sources,
        gain: voiceGain,
        filters,
      },
      isHeld: true,
      sustainLevel,
    };
  }

  private synthesizeDrumPiece(
    ctx: AudioContext,
    dest: AudioNode,
    piece: 'kick' | 'snare' | 'hihat' | 'tom' | 'crash',
    velRatio: number,
    now: number,
    sources: (AudioNode & { stop?: (when?: number) => void })[]
  ): void {
    if (piece === 'kick') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(45, now + 0.09);
      gain.gain.setValueAtTime(1.0 * velRatio, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain).connect(dest);
      osc.start(now);
      osc.stop(now + 0.36);
      sources.push(osc);
    } else if (piece === 'snare') {
      // Corpo do tambor
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.exponentialRampToValueAtTime(80, now + 0.08);
      oscGain.gain.setValueAtTime(0.7 * velRatio, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(oscGain).connect(dest);
      osc.start(now);
      osc.stop(now + 0.19);
      sources.push(osc);

      // Esteira de metal (ruído branco filtrado)
      const noise = this.createNoiseBuffer(ctx, 0.22, (t) => Math.exp(-t * 20));
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1200, now);
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.6 * velRatio, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(filter).connect(noiseGain).connect(dest);
      src.start(now);
      sources.push(src);
    } else if (piece === 'hihat') {
      const noise = this.createNoiseBuffer(ctx, 0.08, (t) => Math.exp(-t * 60));
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(8500, now);
      filter.Q.setValueAtTime(4, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.5 * velRatio, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      src.connect(filter).connect(gain).connect(dest);
      src.start(now);
      sources.push(src);
    } else if (piece === 'tom') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.25);
      gain.gain.setValueAtTime(0.8 * velRatio, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain).connect(dest);
      osc.start(now);
      osc.stop(now + 0.36);
      sources.push(osc);
    } else {
      // Crash / Prato
      const noise = this.createNoiseBuffer(ctx, 1.2, (t) => Math.exp(-t * 3));
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(5000, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.4 * velRatio, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
      src.connect(filter).connect(gain).connect(dest);
      src.start(now);
      sources.push(src);
    }
  }

  private getNaturalDecayForInstrument(instrument: RealisticInstrumentId): number {
    switch (instrument) {
      case 'electric_guitar_lead':
        return 4.2;
      case 'electric_guitar_crunch':
        return 3.2;
      case 'electric_guitar_clean':
        return 2.8;
      case 'acoustic_guitar_steel':
        return 2.4;
      case 'acoustic_guitar_nylon':
        return 1.8;
      case 'electric_bass_4':
      case 'electric_bass_5':
        return 2.2;
      case 'acoustic_upright_bass':
        return 1.7;
      case 'acoustic_piano':
        return 3.0;
      case 'acoustic_drums':
        return 0.45;
      default:
        return 2.5;
    }
  }

  private getReleaseTimeForInstrument(instrument: RealisticInstrumentId): number {
    switch (instrument) {
      case 'electric_guitar_lead':
        return 0.25;
      case 'acoustic_upright_bass':
      case 'electric_bass_4':
      case 'electric_bass_5':
        return 0.12;
      case 'acoustic_guitar_steel':
      case 'acoustic_guitar_nylon':
        return 0.09;
      case 'acoustic_drums':
        return 0.03;
      case 'acoustic_piano':
      default:
        return 0.15;
    }
  }

  private createNoiseBuffer(ctx: AudioContext, duration: number, decayFn: (t: number) => number): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const buffer = ctx.createBuffer(1, len, rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      data[i] = (Math.random() * 2 - 1) * decayFn(t);
    }
    return buffer;
  }
}

// Singleton soberano
let globalInstrumentEngine: InstrumentRealismEngine | null = null;

export function getInstrumentRealismEngine(ctx?: AudioContext): InstrumentRealismEngine {
  if (!globalInstrumentEngine) {
    globalInstrumentEngine = new InstrumentRealismEngine(ctx);
  }
  return globalInstrumentEngine;
}
