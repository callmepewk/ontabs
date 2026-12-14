// src/server/mediaValidator.ts
// Ontabs Secure Media Ingestion & Anti-Traversal Validator
// Verificação de assinaturas mágicas (magic bytes), limites de recurso, isolamento multiusuário e higienização de arquivos.

import fs from 'node:fs';
import path from 'node:path';

export interface MediaValidationConfig {
  maxSizeBytes: number; // Padrão: 30 MB
  maxDurationSeconds: number; // Padrão: 600 segundos (10 minutos)
  allowedExtensions: string[];
}

export const DEFAULT_MEDIA_CONFIG: MediaValidationConfig = {
  maxSizeBytes: 30 * 1024 * 1024,
  maxDurationSeconds: 600,
  allowedExtensions: ['.mp3', '.mp4', '.m4a', '.wav', '.ogg'],
};

export type DetectedFormat = 'mp3' | 'mp4' | 'm4a' | 'wav' | 'ogg' | 'unknown';

export interface MediaValidationResult {
  isValid: boolean;
  detectedFormat: DetectedFormat;
  mimeType: string;
  sizeBytes: number;
  reasonCode: string;
  error?: string;
}

/**
 * Detecta a assinatura binária real (magic bytes) no início do buffer.
 */
export function detectAudioSignature(buffer: Buffer): { format: DetectedFormat; mimeType: string } {
  if (!buffer || buffer.length < 8) {
    return { format: 'unknown', mimeType: 'application/octet-stream' };
  }

  // 1. MP3 com Header ID3v2: "ID3" (0x49, 0x44, 0x33)
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return { format: 'mp3', mimeType: 'audio/mpeg' };
  }

  // 2. MP3 sem ID3 (Frame Sync padrão MPEG-1/2 Audio Layer 3: 0xFF seguido de 0xFB, 0xF3, 0xF2, 0xE3)
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    const layer = (buffer[1] >> 1) & 0x03;
    if (layer === 0x01) {
      // Layer III
      return { format: 'mp3', mimeType: 'audio/mpeg' };
    }
  }

  // 3. MP4 / M4A: Caixa ftyp no offset 4 ("ftyp" = 0x66, 0x74, 0x79, 0x70)
  if (
    buffer.length >= 12 &&
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70
  ) {
    const brand = buffer.toString('latin1', 8, 12);
    if (brand.startsWith('M4A') || brand.startsWith('m4a')) {
      return { format: 'm4a', mimeType: 'audio/mp4' };
    }
    return { format: 'mp4', mimeType: 'video/mp4' };
  }

  // 4. RIFF / WAV ("RIFF" ... "WAVE")
  if (
    buffer.length >= 12 &&
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WAVE'
  ) {
    return { format: 'wav', mimeType: 'audio/wav' };
  }

  // 5. Ogg Vorbis ("OggS" = 0x4F, 0x67, 0x67, 0x53)
  if (
    buffer[0] === 0x4f &&
    buffer[1] === 0x67 &&
    buffer[2] === 0x67 &&
    buffer[3] === 0x53
  ) {
    return { format: 'ogg', mimeType: 'audio/ogg' };
  }

  return { format: 'unknown', mimeType: 'application/octet-stream' };
}


// ── Diretiva 006 / A14: validação ESTRUTURAL, não só de assinatura ─────────────────────────────
// Antes: bastava "ID3" nos 3 primeiros bytes para o arquivo ser aceito como MP3 — um poliglota
// "ID3" + HTML passava. Agora cada contêiner precisa ter estrutura coerente e nenhum marcador de
// documento ativo (HTML/SVG/script) pode aparecer em lugar algum do arquivo.

const ACTIVE_MARKUP = /<\s*(script|html|!doctype|svg|iframe|object|embed|body|meta|img\b[^>]*on\w+\s*=)|<\?php|javascript\s*:/i;

export function containsActiveMarkup(buffer: Buffer): boolean {
  // latin1 mapeia byte→char 1:1; varre o arquivo inteiro (o anexo HTML pode vir depois de quadros válidos)
  return ACTIVE_MARKUP.test(buffer.toString('latin1'));
}

const MPEG_BITRATES: Record<string, number[]> = {
  // [versão][camada] → kbps por índice 1..14
  '1-3': [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  '1-2': [32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  '1-1': [32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  '2-3': [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  '2-2': [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  '2-1': [32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
};
const MPEG_SAMPLE_RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Interpreta um cabeçalho de quadro MPEG de áudio; retorna o tamanho do quadro em bytes ou null se inválido. */
export function parseMpegFrameHeader(buf: Buffer, off: number): number | null {
  if (off + 4 > buf.length) return null;
  if (buf[off] !== 0xff || (buf[off + 1] & 0xe0) !== 0xe0) return null;
  const versionBits = (buf[off + 1] >> 3) & 0x03; // 3=MPEG1, 2=MPEG2, 0=MPEG2.5, 1=reservado
  const layerBits = (buf[off + 1] >> 1) & 0x03; // 1=III, 2=II, 3=I, 0=reservado
  const bitrateIdx = buf[off + 2] >> 4;
  const srIdx = (buf[off + 2] >> 2) & 0x03;
  const padding = (buf[off + 2] >> 1) & 0x01;
  if (versionBits === 1 || layerBits === 0 || bitrateIdx === 0 || bitrateIdx === 0x0f || srIdx === 3) return null;
  const layer = 4 - layerBits;
  const v = versionBits === 3 ? 1 : 2;
  const kbps = MPEG_BITRATES[`${v}-${layer}`][bitrateIdx - 1];
  const sr = MPEG_SAMPLE_RATES[versionBits][srIdx];
  if (layer === 1) return Math.floor((12 * kbps * 1000) / sr + padding) * 4;
  const coef = layer === 3 && v === 2 ? 72 : 144;
  return Math.floor((coef * kbps * 1000) / sr) + padding;
}

function validateMp3Structure(buf: Buffer, sampleOnly: boolean): string | null {
  let off = 0;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    if (buf.length < 10) return 'Cabeçalho ID3 truncado.';
    const major = buf[3];
    if (major < 2 || major > 4 || buf[4] === 0xff) return 'Versão ID3 inválida.';
    for (let i = 6; i < 10; i++) if (buf[i] & 0x80) return 'Tamanho ID3 inválido (não syncsafe).';
    const size = (buf[6] << 21) | (buf[7] << 14) | (buf[8] << 7) | buf[9];
    off = 10 + size + (buf[5] & 0x10 ? 10 : 0);
    // tolera preenchimento com zeros entre a tag e o primeiro quadro
    let pad = 0;
    while (off < buf.length && buf[off] === 0x00 && pad < 4096) { off++; pad++; }
    // Amostra parcial (pré-checagem do navegador envia só os primeiros 32 KB): a tag ID3 — por exemplo
    // com capa do álbum — pode ir além da amostra. O arquivo completo é revalidado na conversão.
    if (sampleOnly && off >= buf.length) return null;
  }
  const len1 = parseMpegFrameHeader(buf, off);
  if (len1 === null) return 'Nenhum quadro de áudio MPEG válido após o cabeçalho.';
  const next = off + len1;
  // Se o arquivo contém um segundo quadro, ele também precisa ser válido (resiste a "sync" acidental)
  if (next + 4 <= buf.length && parseMpegFrameHeader(buf, next) === null) {
    return 'Sequência de quadros MPEG inconsistente.';
  }
  return null;
}

function validateWavStructure(buf: Buffer, sampleOnly: boolean): string | null {
  let off = 12;
  let fmtOk = false;
  let dataOk = false;
  while (off + 8 <= buf.length) {
    const id = buf.toString('latin1', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') {
      if (size < 16 || off + 8 + 16 > buf.length) return 'Bloco fmt truncado.';
      const audioFormat = buf.readUInt16LE(off + 8);
      const channels = buf.readUInt16LE(off + 10);
      const sampleRate = buf.readUInt32LE(off + 12);
      const bits = buf.readUInt16LE(off + 22);
      if (![1, 3, 0xfffe].includes(audioFormat)) return 'Codificação WAV não suportada.';
      if (channels < 1 || channels > 8) return 'Número de canais inválido.';
      if (sampleRate < 4000 || sampleRate > 384000) return 'Taxa de amostragem inválida.';
      if (![8, 16, 24, 32].includes(bits)) return 'Profundidade de bits inválida.';
      fmtOk = true;
    } else if (id === 'data') {
      if (!fmtOk) return 'Bloco data antes do fmt.';
      dataOk = true;
      break;
    }
    off += 8 + size + (size & 1);
  }
  if (!fmtOk) return 'WAV sem bloco fmt.';
  if (!dataOk && !(sampleOnly && off >= buf.length)) return 'WAV sem bloco data.';
  return null;
}

function validateOggStructure(buf: Buffer): string | null {
  if (buf.length < 28 || buf[4] !== 0) return 'Página Ogg inválida.';
  const nSeg = buf[26];
  const payload = 27 + nSeg;
  if (payload + 8 > buf.length) return 'Página Ogg truncada.';
  const head = buf.toString('latin1', payload, payload + 8);
  if (head.startsWith('\x01vorbis') || head === 'OpusHead' || head.startsWith('\x7fFLAC')) return null;
  return 'Ogg sem cabeçalho Vorbis/Opus/FLAC.';
}

function validateMp4Structure(buf: Buffer): string | null {
  const ftypSize = buf.readUInt32BE(0);
  if (ftypSize < 12 || ftypSize > 4096 || ftypSize > buf.length) return 'Caixa ftyp com tamanho inválido.';
  // Percorre as caixas de primeiro nível: todas precisam ter tamanho coerente
  let off = 0;
  let boxes = 0;
  while (off + 8 <= buf.length && boxes < 10000) {
    let size = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    if (!/^[\x20-\x7e]{4}$/.test(type)) return 'Tipo de caixa MP4 inválido.';
    if (size === 1) {
      if (off + 16 > buf.length) break;
      size = Number(buf.readBigUInt64BE(off + 8));
    } else if (size === 0) {
      break; // vai até o fim do arquivo
    }
    if (size < 8) return 'Caixa MP4 com tamanho inválido.';
    off += size;
    boxes++;
  }
  return null;
}

/** Retorna null se a estrutura do contêiner é coerente com o formato; senão, o motivo. */
export function validateContainerStructure(buf: Buffer, format: DetectedFormat, sampleOnly = false): string | null {
  switch (format) {
    case 'mp3': return validateMp3Structure(buf, sampleOnly);
    case 'wav': return validateWavStructure(buf, sampleOnly);
    case 'ogg': return validateOggStructure(buf);
    case 'mp4':
    case 'm4a': return validateMp4Structure(buf);
    default: return 'Formato desconhecido.';
  }
}

/**
 * Validação rigorosa de arquivo de mídia. Rejeita extensões mascaradas, arquivos corrompidos ou maliciosos.
 */
export function validateMediaBuffer(
  buffer: Buffer,
  filename: string,
  config: MediaValidationConfig = DEFAULT_MEDIA_CONFIG,
  opts: { sampleOnly?: boolean } = {}
): MediaValidationResult {
  if (!buffer || buffer.length === 0) {
    return {
      isValid: false,
      detectedFormat: 'unknown',
      mimeType: 'application/octet-stream',
      sizeBytes: 0,
      reasonCode: 'EMPTY_FILE',
      error: 'Arquivo de áudio vazio ou sem dados (0 bytes).',
    };
  }

  if (buffer.length > config.maxSizeBytes) {
    return {
      isValid: false,
      detectedFormat: 'unknown',
      mimeType: 'application/octet-stream',
      sizeBytes: buffer.length,
      reasonCode: 'OVERSIZED_FILE',
      error: `Arquivo excede o limite máximo permitido de ${(config.maxSizeBytes / (1024 * 1024)).toFixed(0)}MB.`,
    };
  }

  // Validação de extensão declarada
  const ext = path.extname(filename).toLowerCase();
  if (!config.allowedExtensions.includes(ext)) {
    return {
      isValid: false,
      detectedFormat: 'unknown',
      mimeType: 'application/octet-stream',
      sizeBytes: buffer.length,
      reasonCode: 'UNSUPPORTED_EXTENSION',
      error: `Extensão de arquivo '${ext}' não é suportada. Formatos aceitos: ${config.allowedExtensions.join(', ')}`,
    };
  }

  // Validação estrita de assinatura binária (Magic Bytes)
  const { format, mimeType } = detectAudioSignature(buffer);

  if (format === 'unknown') {
    return {
      isValid: false,
      detectedFormat: 'unknown',
      mimeType: 'application/octet-stream',
      sizeBytes: buffer.length,
      reasonCode: 'SIGNATURE_MISMATCH',
      error: 'Assinatura binária do arquivo não corresponde a nenhum codec de áudio suportado (MP3, MP4, WAV, OGG). Arquivo possivelmente corrompido ou mascarado.',
    };
  }

  // Checagem de correspondência entre extensão e assinatura
  const isCompatible =
    (ext === '.mp3' && format === 'mp3') ||
    ((ext === '.mp4' || ext === '.m4a') && (format === 'mp4' || format === 'm4a')) ||
    (ext === '.wav' && format === 'wav') ||
    (ext === '.ogg' && format === 'ogg');

  if (!isCompatible) {
    return {
      isValid: false,
      detectedFormat: format,
      mimeType,
      sizeBytes: buffer.length,
      reasonCode: 'EXTENSION_SPOOF_DETECTED',
      error: `Incompatibilidade detectada: o arquivo possui extensão '${ext}', mas a assinatura interna é '${format}'. Possível tentativa de spoofing.`,
    };
  }

  if (containsActiveMarkup(buffer)) {
    return {
      isValid: false,
      detectedFormat: format,
      mimeType,
      sizeBytes: buffer.length,
      reasonCode: 'EMBEDDED_MARKUP_DETECTED',
      error: 'O arquivo contém marcação de documento ativo (HTML/SVG/script) embutida. Arquivo poliglota rejeitado.',
    };
  }

  const structuralError = validateContainerStructure(buffer, format, opts.sampleOnly === true);
  if (structuralError) {
    return {
      isValid: false,
      detectedFormat: format,
      mimeType,
      sizeBytes: buffer.length,
      reasonCode: 'STRUCTURE_INVALID',
      error: `Estrutura interna do arquivo ${format.toUpperCase()} inválida: ${structuralError}`,
    };
  }

  return {
    isValid: true,
    detectedFormat: format,
    mimeType,
    sizeBytes: buffer.length,
    reasonCode: 'ACCEPTED_SAFE',
  };
}

/**
 * Higieniza o nome de arquivo para prevenir Path Traversal e injeção de caracteres de controle.
 */
export function sanitizeSafeFilename(rawFilename: string): string {
  if (!rawFilename) return 'audio_track.mp3';

  let base = rawFilename;

  // Se for um caminho com traversal evidente ou diretórios de sistema, extrai o basename
  if (
    base.startsWith('../') ||
    base.startsWith('..\\') ||
    base.includes('/etc/') ||
    base.includes('\\system32\\') ||
    base.includes('/system32/')
  ) {
    const parts = base.split(/[/\\]/);
    base = parts[parts.length - 1];
  }

  // Substitui qualquer caractere que não seja alfanumérico, ponto, underscore ou traço
  const clean = base.replace(/[^a-zA-Z0-9._-]/g, '_');

  if (!clean || clean === '.' || clean === '..' || clean.replace(/[_.-]/g, '').length === 0) {
    return `upload_${Date.now()}.mp3`;
  }

  return clean;
}

/**
 * Prepara o diretório isolado de um usuário garantindo que um usuário não possa acessar arquivos de outro.
 */
export function getIsolatedUserUploadPath(
  baseUploadDir: string,
  userId: string,
  filename: string,
  createDir = true
): { safePath: string; safeFilename: string } {
  // Previne injeção de usuário
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeFilename = sanitizeSafeFilename(filename);

  const userDir = path.join(baseUploadDir, safeUserId);
  if (createDir && !fs.existsSync(userDir)) {
    fs.mkdirSync(userDir, { recursive: true });
  }

  const safePath = path.join(userDir, safeFilename);

  // Verificação de contenção: safePath precisa começar estritamente com userDir
  const normalizedPath = path.normalize(safePath);
  const normalizedUserDir = path.normalize(userDir);

  if (!normalizedPath.startsWith(normalizedUserDir)) {
    throw new Error('Violação de segurança detectada: tentativa de escape de diretório (Path Traversal).');
  }

  return { safePath: normalizedPath, safeFilename };
}
