// src/services/conversionService.ts
// Pipeline Real de Conversão de Música para Tablatura
// Execução soberana com análise no navegador e persistência autorizada no backend.

import { Instrument } from '@/types/domain';
import { authService } from './authService';
import {
  computeEnvelopeAndFlux,
  estimateBpmFromFlux,
  PitchAnalysisStrategy,
} from '../engine';
import { transcribe } from '../engine/noteSegmentation';
import { detectKeyFromNotes } from '../engine/keyDetection';

export type ConversionStage =
  | 'queued'
  | 'processing_audio'
  | 'analyzing_music'
  | 'detecting_notes'
  | 'generating_tab'
  | 'done'
  | 'error';

export interface ConversionJob {
  id: string;
  songId: string;
  instrument: Instrument;
  stage: ConversionStage;
  progress: number; // 0-100
  resultTabId?: string;
  error?: string;
  confidence?: {
    score: number;
    level: string;
    f0Clarity: number;
    notesDetected: number;
    provenance: string;
    temporalStability: number;
  };
}

export interface ConversionOptions {
  strategy?: PitchAnalysisStrategy; // Padrão: 'monophonic'
}

export interface ConversionService {
  startConversion(
    fileOrTitle: File | string,
    instrument: Instrument,
    onProgress?: (stage: ConversionStage, progress: number) => void,
    options?: ConversionOptions
  ): Promise<ConversionJob>;
  getJobStatus(jobId: string): Promise<ConversionJob | null>;
}

class SovereignConversionService implements ConversionService {
  private jobs = new Map<string, ConversionJob>();

  async startConversion(
    fileOrTitle: File | string,
    instrument: Instrument = 'guitar',
    onProgress?: (stage: ConversionStage, progress: number) => void,
    options?: ConversionOptions
  ): Promise<ConversionJob> {
    const jobId = `job_${Date.now()}`;
    const title = typeof fileOrTitle === 'string' ? fileOrTitle : fileOrTitle.name.replace(/\.[^/.]+$/, '');
    const strategy = options?.strategy || 'monophonic';

    const update = (stage: ConversionStage, progress: number, errorMsg?: string) => {
      const job: ConversionJob = {
        id: jobId,
        songId: '',
        instrument,
        stage,
        progress,
        error: errorMsg,
      };
      this.jobs.set(jobId, job);
      onProgress?.(stage, progress);
    };

    update('queued', 10);

    // D011 (Red Team F-08): sem base para estimar (poucos ataques), BPM e tom ficam "não identificados" (undefined)
    let detectedBpm: number | undefined;
    let durationSeconds = 60;
    let songKey: string | undefined;
    const detectedNotes: any[] = [];
    let audioChords: { name: string; timestamp: number; duration: number; confidence: number }[] = [];
    let polyphonicSegments = 0;
    let mediaBase64: string | undefined = undefined;
    let mediaFilename: string | undefined = undefined;

    // Validação estrita de arquivos de áudio
    if (typeof fileOrTitle !== 'string') {
      const file = fileOrTitle;
      mediaFilename = file.name;
      const MAX_FILE_SIZE = 30 * 1024 * 1024; // 30MB
      if (file.size > MAX_FILE_SIZE) {
        const msg = `O arquivo selecionado (${(file.size / (1024 * 1024)).toFixed(1)}MB) excede o limite máximo permitido de 30MB.`;
        update('error', 100, msg);
        throw new Error(msg);
      }
      if (file.size === 0) {
        const msg = 'O arquivo selecionado está vazio ou corrompido (0 bytes).';
        update('error', 100, msg);
        throw new Error(msg);
      }
    }

    // Se for arquivo de áudio real, processa via Web Audio API no navegador
    if (typeof fileOrTitle !== 'string' && typeof window !== 'undefined' && (window.AudioContext || (window as any).webkitAudioContext)) {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioCtxClass();

      try {
        update('processing_audio', 30);
        const arrayBuffer = await fileOrTitle.arrayBuffer();

        // Converte para base64 para persistência de áudio real no backend
        try {
          const uint8 = new Uint8Array(arrayBuffer);
          let binary = '';
          const chunkSize = 8192;
          for (let i = 0; i < uint8.length; i += chunkSize) {
            binary += String.fromCharCode.apply(null, Array.from(uint8.subarray(i, i + chunkSize)));
          }
          mediaBase64 = btoa(binary);
        } catch {
          // Fallback se atob/btoa estourar limite
        }

        let audioBuffer: AudioBuffer;

        try {
          audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
        } catch {
          throw new Error(
            'Falha na decodificação do áudio. Se for um vídeo MP4, certifique-se de que ele contém uma faixa de áudio compatível (AAC/MP3/PCM).'
          );
        }

        durationSeconds = Math.round(audioBuffer.duration);
        if (durationSeconds > 600) {
          throw new Error('A duração do áudio ultrapassa o limite máximo permitido de 10 minutos (600 segundos).');
        }

        update('analyzing_music', 50);
        // Canal mono
        const channelData = audioBuffer.getChannelData(0);
        const sampleRate = audioBuffer.sampleRate;
        const { flux, fps } = computeEnvelopeAndFlux(channelData, sampleRate, 512);

        update('detecting_notes', 70);
        // Diretiva 011: uma nota por ATAQUE (transcribe). Antes, a altura era medida a cada meio tempo e cada
        // medida virava uma nota: notas sustentadas eram repetidas e o início ficava preso à grade.
        const isBass = /bass|baixo/i.test(String(instrument));
        const result = transcribe(channelData, sampleRate, {
          strategy,
          // baixo: o padrão de 70 Hz cortava E1 (41 Hz) e A1 (55 Hz); acima de G4 não é nota de baixo (Red Team F-01)
          minFrequency: isBass ? 38 : 70,
          maxMidi: isBass ? 67 : 88,
        });
        audioChords = result.chords;
        polyphonicSegments = result.polyphonicSegments;
        if (result.onsets >= 6) {
          const bpmResult = estimateBpmFromFlux(flux, fps);
          if (bpmResult.bpm) detectedBpm = bpmResult.bpm;
        }
        const segmented = result.notes;
        for (const note of segmented) {
          detectedNotes.push({
            timestamp: note.timestamp,
            midi: note.midi,
            frequency: note.frequency,
            cents: note.cents,
            clarity: note.clarity,
            duration: note.duration,
          });
        }

        // Determinação da Tonalidade Cognitiva Krumhansl-Schmuckler
        // Red Team D011 (F-08): tom só com base mínima (≥ 3 classes de altura e ≥ 4 notas); senão "não identificado"
        if (detectedNotes.length >= 4 && new Set(detectedNotes.map((n) => n.midi % 12)).size >= 3) {
          const keyResult = detectKeyFromNotes(detectedNotes);
          songKey = keyResult.key;
        }
      } catch (err: any) {
        update('error', 100, err?.message);
        throw err;
      } finally {
        await audioCtx.close();
      }
    } else {
      update('analyzing_music', 50);
      update('detecting_notes', 70);

      // Diretiva 011: sem arquivo não há análise. Antes, tom/BPM/duração eram "deduzidos" de palavras do título
      // ("canon" → Ré, 130 BPM; "ipanema" → Fá…), valores inventados que não vinham do áudio.
    }

    // D011 (Red Team F-08): nada detectado → não cria música "pronta" vazia nem gasta uma análise
    if (typeof fileOrTitle !== 'string' && detectedNotes.length === 0 && audioChords.length === 0) {
      const msg = 'Nenhuma nota pôde ser transcrita deste áudio: pode ser silêncio, ruído, volume muito baixo, notas fora da extensão do instrumento escolhido ou notas rápidas/ligadas demais para a análise de uma nota por vez. Nada foi salvo e a análise não foi descontada.';
      update('error', 100, msg);
      throw new Error(msg);
    }

    update('generating_tab', 85);

    // Comunica com endpoint soberano no servidor
    const visitorId = authService.getVisitorId();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Visitor-Id': visitorId,
    };
    // RT-06: a sessão vai no cookie HttpOnly; o anti-CSRF é anexado por installCsrfFetch

    const res = await fetchConvert('/api/music/convert', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title,
        artist: 'Arquivo de Áudio',
        instrument,
        durationSeconds,
        bpm: detectedBpm,
        songKey,
        notes: detectedNotes,
        audioChords,
        polyphonicSegments,
        mediaBase64,
        mediaFilename,
      }),
    });

    if (!res.ok) {
      // Resposta pode não ser JSON (ex.: página 502 da Cloudflare quando o túnel cai)
      const errData = await res.json().catch(() => ({ error: describeHttpFailure(res.status) }));
      const job: ConversionJob = {
        id: jobId,
        songId: '',
        instrument,
        stage: 'error',
        progress: 100,
        error: errData.error || 'Erro ao realizar conversão.',
      };
      this.jobs.set(jobId, job);
      throw new Error(job.error);
    }

    const data = await res.json();
    const completedJob: ConversionJob = {
      id: jobId,
      songId: data.song.id,
      instrument,
      stage: 'done',
      progress: 100,
      resultTabId: data.tab.id,
      confidence: data.confidence,
    };

    this.jobs.set(jobId, completedJob);
    onProgress?.('done', 100);
    return completedJob;
  }

  async getJobStatus(jobId: string): Promise<ConversionJob | null> {
    return this.jobs.get(jobId) ?? null;
  }
}

export const conversionService: ConversionService = new SovereignConversionService();

export const CONVERSION_PIPELINE_STEPS: { stage: ConversionStage; label: string }[] = [
  { stage: 'queued', label: 'Fonte da música' },
  { stage: 'processing_audio', label: 'Processamento' },
  { stage: 'analyzing_music', label: 'Análise musical' },
  { stage: 'detecting_notes', label: 'Detecção de notas' },
  { stage: 'generating_tab', label: 'Geração da tablatura' },
];

/** Diretiva Mestre: falhas de rede e respostas não-JSON viram mensagens em português, não "Failed to fetch". */
export function describeHttpFailure(status: number): string {
  if (status === 413) return 'O arquivo é grande demais para envio (limite: 30 MB).';
  if (status === 503) return 'Servidor ocupado processando outros envios. Tente de novo em alguns segundos.';
  if (status === 502 || status === 504 || status === 530) return 'O servidor do OnTabs não respondeu (o acesso remoto pode ter sido encerrado).';
  return `Erro ao realizar conversão (HTTP ${status}).`;
}

async function fetchConvert(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Error('Não foi possível enviar o arquivo: a conexão com o servidor foi interrompida.');
  }
}
