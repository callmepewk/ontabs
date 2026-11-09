// src/engine/instrumentSynthesizer.ts
// OnTabs Physical Modeling & Multi-Harmonic Instrument Synthesizer
// Elimina o som de teclado genérico e entrega timbres acústicos e elétricos autênticos para:
// - Guitarra Elétrica (Electric Guitar - overdrive, pickup resonance, cabinet)
// - Violão / Violão de Nylon / Aço (Acoustic Guitar - Karplus-Strong plucked string & body cavity)
// - Contrabaixo Elétrico (Electric Bass - sub-bass fundamental, pluck transient, punch)
// - Bateria Acústica (Acoustic Drums - kick, snare, hi-hat, cymbals)
// - Piano & Teclados (Acoustic Piano - hammer attack, detuned dual-string resonance)
// - Vocais / Linha Melódica (Vocal Formants)

import { Instrument } from '@/types/domain';
import { SoundFontBank } from './soundfontBank';

export type DrumPieceType = 'kick' | 'snare' | 'hihat_closed' | 'hihat_open' | 'crash' | 'ride' | 'tom';

// Curva de distorção suave para simular saturação valvulada de amplificador de guitarra
function makeDistortionCurve(amount = 20): Float32Array {
  const n_samples = 44100;
  const curve = new Float32Array(n_samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < n_samples; ++i) {
    const x = (i * 2) / n_samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

const DISTORTION_CURVE = makeDistortionCurve(15);

/**
 * Síntese de Violão Acústico / Plucked String (Karplus-Strong modificado com ressonância de corpo)
 */
export function synthesizeAcousticGuitar(
  ctx: AudioContext,
  destination: AudioNode,
  midiPitch: number,
  durationSec = 0.8,
  velocity = 90
): void {
  try {
    const now = ctx.currentTime;
    const freq = 440 * Math.pow(2, (midiPitch - 69) / 12);
    const velScale = Math.max(0.2, Math.min(1.0, velocity / 100));

    // 1. Ruído inicial de palhetada / unhada
    const noiseLength = Math.max(0.005, Math.min(0.02, 1 / freq));
    const noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * noiseLength), ctx.sampleRate);
    const noiseData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) {
      noiseData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (noiseData.length * 0.4));
    }
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;

    // 2. Oscilador principal com harmônicos de corda de nylon/aço
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    // 3. Segundo oscilador para enriquecer os harmônicos ímpares
    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq, now);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.25, now);
    osc2.connect(osc2Gain);

    // 4. Filtro de ressonância do corpo do violão (madeira / tampo harmônico)
    const bodyResonance = ctx.createBiquadFilter();
    bodyResonance.type = 'peaking';
    bodyResonance.frequency.setValueAtTime(220, now); // Ressonância típica de tampo de abeto/cedro
    bodyResonance.Q.setValueAtTime(1.5, now);
    bodyResonance.gain.setValueAtTime(4.0, now);

    // 5. Filtro passa-baixa dinâmico (o brilho decai muito mais rápido que o grave)
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(Math.min(8000, freq * 8), now);
    lowpass.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 1.5), now + durationSec);

    // 6. Envelope de Amplitude (ADSR de corda dedilhada)
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.linearRampToValueAtTime(0.45 * velScale, now + 0.008); // Ataque percussivo
    envelope.gain.exponentialRampToValueAtTime(0.0005, now + durationSec);

    // Roteamento de áudio
    noiseSource.connect(lowpass);
    osc.connect(bodyResonance);
    osc2Gain.connect(bodyResonance);
    bodyResonance.connect(lowpass);
    lowpass.connect(envelope);
    envelope.connect(destination);

    noiseSource.start(now);
    osc.start(now);
    osc2.start(now);

    noiseSource.stop(now + noiseLength);
    osc.stop(now + durationSec + 0.05);
    osc2.stop(now + durationSec + 0.05);
  } catch (e) {
    void e;
  }
}

/**
 * Síntese de Guitarra Elétrica (Pick Attack, Magnetic Pickup Resonance & Overdrive Tube Emulation)
 */
export function synthesizeElectricGuitar(
  ctx: AudioContext,
  destination: AudioNode,
  midiPitch: number,
  durationSec = 1.0,
  velocity = 95
): void {
  try {
    const now = ctx.currentTime;
    const freq = 440 * Math.pow(2, (midiPitch - 69) / 12);
    const velScale = Math.max(0.2, Math.min(1.0, velocity / 100));

    // 1. Duplo oscilador com leve desafinação para 'fatness' de corda vibrando sobre captador
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);

    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(freq * 0.999, now);

    // 2. Filtro do Captador (Single-Coil / Humbucker resonance peak ~2800 Hz)
    const pickupFilter = ctx.createBiquadFilter();
    pickupFilter.type = 'peaking';
    pickupFilter.frequency.setValueAtTime(2800, now);
    pickupFilter.Q.setValueAtTime(2.0, now);
    pickupFilter.gain.setValueAtTime(5.0, now);

    // 3. Emulação de Gabinete de Guitarra (Corte de agudos ásperos acima de 5kHz e subgraves < 90Hz)
    const cabFilter = ctx.createBiquadFilter();
    cabFilter.type = 'lowpass';
    cabFilter.frequency.setValueAtTime(5200, now);

    const cabHighpass = ctx.createBiquadFilter();
    cabHighpass.type = 'highpass';
    cabHighpass.frequency.setValueAtTime(85, now);

    // 4. Overdrive valvulado sutil
    const shaper = ctx.createWaveShaper();
    shaper.curve = DISTORTION_CURVE as any;
    shaper.oversample = '2x';

    // 5. Envelope de Volume com sustentação típica de guitarra elétrica
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.linearRampToValueAtTime(0.38 * velScale, now + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.18 * velScale, now + Math.min(0.3, durationSec * 0.4));
    envelope.gain.exponentialRampToValueAtTime(0.0005, now + durationSec);

    osc.connect(pickupFilter);
    subOsc.connect(pickupFilter);
    pickupFilter.connect(shaper);
    shaper.connect(cabFilter);
    cabFilter.connect(cabHighpass);
    cabHighpass.connect(envelope);
    envelope.connect(destination);

    osc.start(now);
    subOsc.start(now);

    osc.stop(now + durationSec + 0.05);
    subOsc.stop(now + durationSec + 0.05);
  } catch (e) {
    void e;
  }
}

/**
 * Síntese de Contrabaixo Elétrico (Sub-bass Fundamental, Pluck Transient & Punch de Médio-Grave)
 */
export function synthesizeElectricBass(
  ctx: AudioContext,
  destination: AudioNode,
  midiPitch: number,
  durationSec = 0.7,
  velocity = 95
): void {
  try {
    const now = ctx.currentTime;
    const freq = 440 * Math.pow(2, (midiPitch - 69) / 12);
    const velScale = Math.max(0.2, Math.min(1.0, velocity / 100));

    // 1. Fundamental pura e encorpada (Sub-bass 40-150Hz)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(freq, now);

    // 2. Harmônico superior para definição dos dedos/palheta
    const midOsc = ctx.createOscillator();
    midOsc.type = 'triangle';
    midOsc.frequency.setValueAtTime(freq * 2, now);

    const midGain = ctx.createGain();
    midGain.gain.setValueAtTime(0.35, now);
    midOsc.connect(midGain);

    // 3. Transient de Ataque de Dedo (Pluck click)
    const attackNoise = ctx.createOscillator();
    attackNoise.type = 'sawtooth';
    attackNoise.frequency.setValueAtTime(600, now);
    attackNoise.frequency.exponentialRampToValueAtTime(80, now + 0.03);

    const attackGain = ctx.createGain();
    attackGain.gain.setValueAtTime(0.25 * velScale, now);
    attackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    attackNoise.connect(attackGain);

    // 4. Filtro passa-baixa quente
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(850, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + durationSec * 0.8);

    // 5. Envelope de Volume
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.linearRampToValueAtTime(0.6 * velScale, now + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.25 * velScale, now + durationSec * 0.5);
    envelope.gain.exponentialRampToValueAtTime(0.0005, now + durationSec);

    subOsc.connect(filter);
    midGain.connect(filter);
    attackGain.connect(filter);
    filter.connect(envelope);
    envelope.connect(destination);

    subOsc.start(now);
    midOsc.start(now);
    attackNoise.start(now);

    subOsc.stop(now + durationSec + 0.05);
    midOsc.stop(now + durationSec + 0.05);
    attackNoise.stop(now + 0.04);
  } catch (e) {
    void e;
  }
}

/**
 * Síntese de Bateria e Percussão Acústica
 */
export function synthesizeDrum(
  ctx: AudioContext,
  destination: AudioNode,
  piece: DrumPieceType,
  velocity = 95
): void {
  try {
    const now = ctx.currentTime;
    const velScale = Math.max(0.2, Math.min(1.0, velocity / 100));

    if (piece === 'kick') {
      // Bumbo Acústico: Transição exponencial rápida de 140Hz -> 38Hz + sub-grave
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);

      gain.gain.setValueAtTime(0.85 * velScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc.connect(gain);
      gain.connect(destination);

      osc.start(now);
      osc.stop(now + 0.29);
    } else if (piece === 'snare') {
      // Caixa Acústica: Corpo tonal (180Hz) + Esteira de ruído branco (White Noise Burst)
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(80, now + 0.08);
      oscGain.gain.setValueAtTime(0.5 * velScale, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(oscGain);
      oscGain.connect(destination);
      osc.start(now);
      osc.stop(now + 0.13);

      // Esteira de ruído
      const noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.18), ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.3));

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'highpass';
      noiseFilter.frequency.setValueAtTime(1200, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.45 * velScale, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(destination);
      noise.start(now);
      noise.stop(now + 0.18);
    } else if (piece === 'hihat_closed') {
      // Chimbal Fechado: Cluster metálico de altas frequências + decaimento ultrarrápido (40ms)
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(7500, now);

      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(6500, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.22 * velScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(destination);

      osc.start(now);
      osc.stop(now + 0.05);
    } else if (piece === 'hihat_open' || piece === 'ride' || piece === 'crash') {
      // Pratos Abertos: Ressonância metálica longa (350ms a 800ms)
      const duration = piece === 'crash' ? 0.9 : 0.45;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(piece === 'crash' ? 4200 : 5800, now);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(piece === 'crash' ? 5000 : 7000, now);
      filter.Q.setValueAtTime(1.2, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.3 * velScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }
  } catch (e) {
    void e;
  }
}

/**
 * Síntese de Piano Acústico (Hammer Strike, Dual-String Detune & Harmônicos Longos)
 */
export function synthesizePiano(
  ctx: AudioContext,
  destination: AudioNode,
  midiPitch: number,
  durationSec = 1.2,
  velocity = 90
): void {
  try {
    const now = ctx.currentTime;
    const freq = 440 * Math.pow(2, (midiPitch - 69) / 12);
    const velScale = Math.max(0.2, Math.min(1.0, velocity / 100));

    // Dois osciladores levemente desfasados para o 'chorus' acústico de cordas duplas de piano
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 1.0015, now);

    // Harmônico de sino/martelo no ataque
    const hammer = ctx.createOscillator();
    hammer.type = 'sine';
    hammer.frequency.setValueAtTime(freq * 3, now);
    const hammerGain = ctx.createGain();
    hammerGain.gain.setValueAtTime(0.18 * velScale, now);
    hammerGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    hammer.connect(hammerGain);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(10000, freq * 7), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(200, freq * 1.2), now + durationSec);

    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.linearRampToValueAtTime(0.55 * velScale, now + 0.006); // Ataque imediato do martelo
    envelope.gain.exponentialRampToValueAtTime(0.22 * velScale, now + 0.35); // Decay inicial
    envelope.gain.exponentialRampToValueAtTime(0.0005, now + durationSec); // Sustain longo

    osc1.connect(filter);
    osc2.connect(filter);
    hammerGain.connect(filter);
    filter.connect(envelope);
    envelope.connect(destination);

    osc1.start(now);
    osc2.start(now);
    hammer.start(now);

    osc1.stop(now + durationSec + 0.05);
    osc2.stop(now + durationSec + 0.05);
    hammer.stop(now + 0.07);
  } catch (e) {
    void e;
  }
}

/**
 * Despachante Maestro Inteligente por Família de Instrumento
 */
export function playInstrumentNote(
  ctx: AudioContext,
  destination: AudioNode,
  instrument: Instrument,
  midiPitch: number,
  durationSec = 0.5,
  velocity = 95
): void {
  const sfBank = SoundFontBank.getInstance();
  sfBank.setAudioContext(ctx);

  // Mapeia instrumento para o banco de SoundFont real correspondente
  let sfName: 'electric_guitar_clean' | 'acoustic_guitar_nylon' | 'electric_bass_finger' = 'electric_guitar_clean';
  if (instrument === 'bass') {
    sfName = 'electric_bass_finger';
  } else if (instrument === 'acoustic_guitar' || instrument === 'ukulele') {
    sfName = 'acoustic_guitar_nylon';
  } else {
    sfName = 'electric_guitar_clean';
  }

  // Tenta reprodução prioritária da amostra gravada em estúdio
  if (sfBank.isInstrumentLoaded(sfName)) {
    const voice = sfBank.playSample(sfName, midiPitch, velocity, destination);
    if (voice) {
      setTimeout(() => {
        try {
          voice.gain.gain.exponentialRampToValueAtTime(0.0001, voice.gain.context.currentTime + 0.05);
          setTimeout(() => voice.source.stop(), 60);
        } catch {
          // Voice stop error ignored
        }
      }, Math.max(100, Math.round(durationSec * 1000)));
      return;
    }
  } else {
    // Pré-carrega para notas subsequentes
    sfBank.loadInstrument(sfName).catch(() => {});
  }

  // Fallback para modelagem física híbrida enquanto o SoundFont inicializa
  switch (instrument) {
    case 'bass':
      synthesizeElectricBass(ctx, destination, midiPitch, durationSec, velocity);
      break;
    case 'acoustic_guitar':
    case 'ukulele':
      synthesizeAcousticGuitar(ctx, destination, midiPitch, durationSec, velocity);
      break;
    case 'piano':
    case 'keyboard':
    case 'guitar':
    case 'lead_guitar':
    case 'rhythm_guitar':
    default:
      synthesizeElectricGuitar(ctx, destination, midiPitch, durationSec, velocity);
      break;
  }
}
