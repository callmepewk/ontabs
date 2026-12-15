// src/server/routes.ts
// Router de APIs REST do Ontabs - Decoupled & Sovereign Backend
// Suporte a CORS, parsing JSON, sessão por cookie HttpOnly + token anti-CSRF (RT-06) e autorização estrita.

import { identifyChordsFromNotes } from '../engine/chordsFromNotes';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { Database, UserRecord, SongRecord, TabRecord, SetlistRecord } from './db';
import { hashPassword, verifyPassword, createSessionForUser, getSessionFromToken, renewSessionIfDue } from './auth';
import {
  sessionTokenFrom, sessionCookies, clearedSessionCookies, isHttpsRequest, csrfMatches, isSafeMethod, originAllowed, CSRF_HEADER,
} from './sessionCookies';
import type { SessionRecord } from './db';
import { isDemoUser, DEMO_EMAIL, DEMO_MAX_SONGS, DEMO_MAX_ANALYSES_PER_HOUR, DEMO_MAX_TABS, DEMO_MAX_SETLISTS, DEMO_MAX_PRACTICE, DEMO_MAX_NOTES_PER_TAB, DEMO_MAX_TOTAL_NOTES, DEMO_MAX_BYTES, isReservedDemoId, looksLikeDemoEmail } from './demoAccount';
import {
  evaluateAccessState,
  authorizeProtectedOperation,
  initializeUserTrial,
  PLAN_CATALOG,
  PlanCode,
  effectiveAnalysesThisMonth,
  nextAnalysesCount,
} from './accessStateMachine';
import { Instrument } from '@/types/domain';
import { optimizeFretSequence } from '../engine/fretOptimization';
import { INSTRUMENT_CONFIGS, FrettedInstrument } from '../engine/tunings';
import { resolveExternalConnectorUrl } from '../engine/connectors';
import {
  validateMediaBuffer,
  sanitizeSafeFilename,
  getIsolatedUserUploadPath,
} from './mediaValidator';
import {
  ValidationError,
  boundedString,
  boundedNumber,
  validInstrument,
  validateConvertNotes,
  sanitizeTabPayload,
  sanitizeSetlistUpdate,
  sanitizePractice,
  evaluateRoleChange,
  resolveClientAddress,
  initialOwnerEmails,
  storageExtensionFor,
  LIMITS,
  Role,
} from './requestGuards';
import { isPubliclyListable, publicationPolicyFor, effectiveTabProvenance } from './contentGovernance';

export interface RequestContext {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
  body: any;
  user: UserRecord | null;
  visitorId: string;
}

const ALLOWED_CORS_HEADERS = 'Content-Type, X-CSRF-Token, X-Visitor-Id, Idempotency-Key, X-Idempotency-Key, X-Ontabs-Admin-Key, X-Ontabs-Admin-Secret';

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Diretiva Mestre: sem 'unsafe-inline' em script-src (o build não tem script inline). Com o token de sessão
  // em localStorage (RT-06), bloquear script injetado é a principal barreira contra roubo de sessão por XSS.
  'Content-Security-Policy': "default-src 'self'; script-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
};

function timingSafeSecretEqual(a: string | string[] | undefined, b: string): boolean {
  if (typeof a !== 'string') return false;
  const bufA = Buffer.from(a.trim(), 'utf8');
  const bufB = Buffer.from(b.trim(), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const DUMMY_HASH = hashPassword('ontabs-timing-equalizer');

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkEndpointRateLimit(key: string, maxRequests = 120, windowMs = 60_000): boolean {
  const now = Date.now();
  const cur = rateBuckets.get(key);
  if (!cur || cur.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= maxRequests) return false;
  cur.count += 1;
  return true;
}

/** Só consulta o balde (sem contar): o bloqueio vale para a próxima tentativa, inclusive a com o código certo. */
function isRateLimited(key: string, maxRequests: number): boolean {
  const cur = rateBuckets.get(key);
  return Boolean(cur && cur.resetAt > Date.now() && cur.count >= maxRequests);
}

/** RT-02 (Red Team D008): limites de tentativas erradas de código de convite. */
const INVITE_FAILS_PER_IP_PER_HOUR = 10;
const INVITE_FAILS_GLOBAL_PER_HOUR = 100;

function sendJson(res: http.ServerResponse, statusCode: number, data: any): void {
  const json = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': process.env.ONTABS_ALLOWED_ORIGIN || 'http://localhost:5173',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': ALLOWED_CORS_HEADERS,
    ...SECURITY_HEADERS,
  });
  res.end(json);
}

export function handleCors(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': process.env.ONTABS_ALLOWED_ORIGIN || 'http://localhost:5173',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': ALLOWED_CORS_HEADERS,
      ...SECURITY_HEADERS,
    });
    res.end();
    return true;
  }
  return false;
}

export function computePayloadHash(payload: any): string {
  if (!payload || typeof payload !== 'object') {
    return crypto.createHash('sha256').update(String(payload || '')).digest('hex');
  }
  const sortedKeys = Object.keys(payload).sort();
  const normalized: Record<string, any> = {};
  for (const k of sortedKeys) {
    normalized[k] = payload[k];
  }
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

const RESERVED_IDENTITIES = new Set([
  'system',
  'admin',
  'owner',
  'root',
  'visitor',
  'visitor_default',
  'public',
  'internal',
  'superuser',
  'moderator',
  'test',
]);

const VISITOR_ID_REGEX = /^[a-zA-Z0-9_-]{3,64}$/;

export function sanitizeVisitorId(headerValue: string | string[] | undefined): string {
  if (typeof headerValue !== 'string') {
    return `vis_${crypto.randomUUID()}`;
  }
  const cleaned = headerValue.trim();
  if (!VISITOR_ID_REGEX.test(cleaned)) {
    return `vis_${crypto.randomUUID()}`;
  }
  const lower = cleaned.toLowerCase();
  if (RESERVED_IDENTITIES.has(lower) || lower.startsWith('system') || lower.startsWith('admin')) {
    return `vis_${crypto.randomUUID()}`;
  }
  return lower.startsWith('vis_') ? lower : `vis_${lower}`;
}

// Diretiva Mestre (validação nativa no Windows, 2026-12-11): responder 413 e fechar o socket enquanto
// o cliente ainda envia o corpo faz o Windows mandar RST; o cliente perde a resposta e vê "falha de rede"
// em vez do 413. Aqui o restante do corpo é descartado (sem acumular em memória) até o fim, com tetos de
// volume e de tempo; só então o 413 é enviado e a conexão é encerrada de forma ordenada.
const OVERSIZE_DRAIN_LIMIT_BYTES = 64 * 1024 * 1024;
const OVERSIZE_DRAIN_TIMEOUT_MS = 10_000;
export function rejectOversizedBody(req: http.IncomingMessage, res: http.ServerResponse, message: string, status = 413, extraHeaders: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    let drained = 0;
    const finish = (abort: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (!res.headersSent && !res.writableEnded) {
        res.setHeader('Connection', 'close');
        for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
        sendJson(res, status, { error: message });
      }
      if (abort) res.once('finish', () => req.socket?.destroy());
      resolve();
    };
    const timer = setTimeout(() => finish(true), OVERSIZE_DRAIN_TIMEOUT_MS);
    if (req.complete || req.readableEnded) return finish(false);
    req.on('data', (chunk: Buffer) => {
      drained += chunk.length;
      if (drained > OVERSIZE_DRAIN_LIMIT_BYTES) finish(true);
    });
    req.on('end', () => finish(false));
    req.on('error', () => finish(true));
    req.on('aborted', () => finish(true));
    req.resume();
  });
}

// Diretiva Mestre (camada 09): cada upload de 30 MB custa ~220 MB de memória no backend (corpo + JSON + áudio
// decodificado). Com o túnel público, vários ao mesmo tempo podem esgotar a RAM. Corpos grandes (> 1 MB) passam
// por um limite de concorrência; o excedente recebe 503 + Retry-After, com o corpo drenado (sem RST).
export const LARGE_BODY_THRESHOLD_BYTES = 1024 * 1024;
export const MAX_CONCURRENT_LARGE_BODIES = Math.max(1, Number(process.env.ONTABS_MAX_CONCURRENT_UPLOADS || 2));
let largeBodiesInFlight = 0;
export function largeBodiesInFlightNow(): number { return largeBodiesInFlight; }

export type RegistrationMode = 'open' | 'invite' | 'closed';
export const INVITE_CODE_PLACEHOLDER = 'troque-por-um-codigo-longo';
/** Modo de cadastro. 'invite' sem ONTABS_INVITE_CODE (≥ 8 caracteres) vira 'closed' (falha segura). */
export function registrationMode(env: NodeJS.ProcessEnv = process.env): RegistrationMode {
  // HD-10 (Diretiva 008): com o Quick Tunnel ativo (o launcher define ONTABS_PUBLIC_TUNNEL=1) o cadastro é
  // por convite. "open" não vale com o serviço exposto; sem código de convite válido o cadastro fica fechado.
  const publicTunnel = env.ONTABS_PUBLIC_TUNNEL === '1';
  const declared = (env.ONTABS_REGISTRATION_MODE || '').trim().toLowerCase();
  const m = publicTunnel ? (declared === 'closed' ? 'closed' : 'invite') : (declared || 'open');
  if (m === 'closed') return 'closed';
  if (m === 'invite') {
    const code = env.ONTABS_INVITE_CODE || '';
    // V-11: o código de exemplo do ontabs.config.local.example é público; não vale como convite
    return code.length >= 8 && code !== INVITE_CODE_PLACEHOLDER ? 'invite' : 'closed';
  }
  return 'open';
}

/**
 * HD-07 (Diretiva 008): o limite de músicas do plano (PLAN_CATALOG.maxSongs, o mesmo exibido em /api/plans)
 * passa a valer. Só bloqueia a CRIAÇÃO de músicas novas; nada existente é apagado ou escondido.
 */
export function songLimitExceeded(db: Database, user: UserRecord, visitorConsumed: boolean): { limit: number; count: number } | null {
  const planLimit = authorizeProtectedOperation(user, visitorConsumed, 'save_tab').plan.maxSongs;
  // Diretiva 011: a conta demo (credencial pública) tem teto próprio
  const limit = isDemoUser(user) ? Math.min(planLimit, DEMO_MAX_SONGS) : planLimit;
  const count = db.countSongsByUser(user.id);
  return count >= limit ? { limit, count } : null;
}

/**
 * RT-01 (Red Team D008): ao entrar/cadastrar, o conteúdo do visitante só vem para a conta dentro do limite de
 * músicas do plano E da cota mensal de análises; cada música trazida conta como uma análise do mês.
 * Antes: tudo era transferido sem limite (uma conta Free chegou a 4 músicas) e sem contar análises.
 */
function adoptVisitorContent(db: Database, visitorId: string, user: UserRecord): { songs: number; keptWithVisitor: number } {
  const plan = authorizeProtectedOperation(user, false, 'save_tab').plan;
  const songRoom = Math.max(0, plan.maxSongs - db.countSongsByUser(user.id));
  const analysesRoom = Math.max(0, plan.analysesPerMonth - effectiveAnalysesThisMonth(user));
  const moved = db.reassignVisitorContent(visitorId, user.id, Math.min(songRoom, analysesRoom));
  if (moved.songs > 0) {
    const base = nextAnalysesCount(user);
    db.updateUser(user.id, { analysesThisMonth: base.analysesThisMonth - 1 + moved.songs, analysesMonth: base.analysesMonth });
  }
  return { songs: moved.songs, keptWithVisitor: moved.keptWithVisitor };
}

function songLimitMessage(l: { limit: number; count: number }): Record<string, unknown> {
  return {
    error: `Seu plano permite até ${l.limit} ${l.limit === 1 ? 'música' : 'músicas'} na biblioteca (você tem ${l.count}). Apague uma música ou mude de plano para adicionar outra.`,
    reasonCode: 'SONG_LIMIT_REACHED', limit: l.limit, count: l.count,
  };
}

/** Raiz dos arquivos enviados. ONTABS_UPLOADS_DIR isola a verificação automatizada dos arquivos reais do usuário. */
// Diretiva 009: dentro do Vitest, sem ONTABS_UPLOADS_DIR, os envios vão para uma pasta temporária exclusiva deste
// arquivo de teste — nenhum teste grava (nem conta arquivos) no uploads/ real do usuário.
const VITEST_UPLOADS_DIR = process.env.VITEST ? path.join(os.tmpdir(), `ontabs-vitest-uploads-${process.pid}-${crypto.randomBytes(6).toString('hex')}`) : null;

export function uploadsRootDir(): string {
  if (process.env.ONTABS_UPLOADS_DIR) return path.resolve(process.env.ONTABS_UPLOADS_DIR);
  return VITEST_UPLOADS_DIR ?? path.resolve(process.cwd(), 'uploads');
}

export const BODY_TOO_LARGE = Symbol('BODY_TOO_LARGE');
const MAX_BODY_BYTES = 10 * 1024 * 1024;

// Teto do corpo por rota. A conversão recebe o áudio em base64 (≈ 4/3 do arquivo): para cumprir o limite
// de 30 MB anunciado na tela e aplicado pelo validador de mídia, o teto dela é 42 MB. Antes era 10 MB para
// tudo, e qualquer áudio acima de ~7,4 MB recebia 413 apesar da promessa de 30 MB.
export const CONVERT_MAX_BODY_BYTES = 42 * 1024 * 1024;
export const AUTH_MAX_BODY_BYTES = 64 * 1024;
export function maxBodyBytesFor(pathname: string): number {
  if (pathname.startsWith('/api/auth/') || pathname.startsWith('/api/admin/')) return AUTH_MAX_BODY_BYTES;
  if (pathname === '/api/music/convert') return CONVERT_MAX_BODY_BYTES;
  return MAX_BODY_BYTES;
}

export async function parseRequestBody(req: http.IncomingMessage, maxBytes: number = MAX_BODY_BYTES): Promise<any> {
  return new Promise((resolve) => {
    // Os pedaços são guardados como bytes e decodificados de uma vez. Antes, `body += chunk` decodificava
    // cada pedaço isoladamente e um caractere UTF-8 de vários bytes partido na fronteira virava "\uFFFD".
    let chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        settled = true;
        chunks = [];
        // Não pausa: quem recebe BODY_TOO_LARGE drena o restante com rejectOversizedBody().
        resolve(BODY_TOO_LARGE);
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', () => {
      if (!settled) { settled = true; resolve({}); }
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (size === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks, size).toString('utf8')));
      } catch {
        resolve({});
      }
    });
  });
}

const STATIC_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

/** Páginas do aplicativo (só com sessão). Públicas: /, /login, /register, /planos e arquivos estáticos. */
/**
 * Red Team D011 R4-01: a conta demo é pública — nada que ela grava pode fazer o banco (um JSON reescrito a cada
 * escrita) crescer sem limite. `replacedBytes` = tamanho do registro que a escrita substitui; `addedBytes` = o novo.
 */
function demoOverBudget(db: Database, user: { id: string; email: string; isDemo?: boolean } | null | undefined, addedBytes: number, replacedBytes = 0): boolean {
  if (!user || !isDemoUser(user)) return false;
  return db.footprintBytes(user.id) - replacedBytes + addedBytes > DEMO_MAX_BYTES;
}
const DEMO_BUDGET_MSG = { error: 'A conta demo chegou ao limite de espaço. Apague algum conteúdo (ou peça um reset da demo) para continuar.', reasonCode: 'DEMO_LIMIT' };

/** Junta acordes das notas e do áudio em ordem de tempo; onde se sobrepõem, vale a leitura do áudio (trecho polifônico). */
function mergeChordSources<T extends { timestamp: number; duration?: number }>(fromNotes: T[], fromAudio: T[]): T[] {
  const overlaps = (a: T, b: T) => a.timestamp < b.timestamp + (b.duration ?? 0) && b.timestamp < a.timestamp + (a.duration ?? 0);
  return [...fromAudio, ...fromNotes.filter((n) => !fromAudio.some((a) => overlaps(n, a)))].sort((a, b) => a.timestamp - b.timestamp);
}

export function isProtectedPagePath(pathname: string): boolean {
  // Red Team D011 F-04: normaliza variações que o roteador do front aceita (maiúsculas, %XX, barras repetidas,
  // ponto/espaço no fim) — o servidor bloqueia igual
  let p = pathname;
  try { p = decodeURIComponent(p); } catch { /* %XX inválido: segue com o texto cru */ }
  p = p.toLowerCase().replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/[.\s]+$/, '').replace(/\/+$/, '') || '/';
  return /^\/(converter|play|library|setlists|settings|configuracoes|tab|app)(\/|$|[.\s])/.test(p);
}

/** APIs do produto (dados, mídia, conversão): exigem usuário autenticado. */
export function isProtectedApiPath(pathname: string): boolean {
  return /^\/api\/(songs|tabs|setlists|practice|media|music|connectors|account)(\/|$)/.test(pathname)
    || pathname === '/api/entitlement/consume-free';
}

function decodeURIComponentSafe(v: string): string {
  try { return decodeURIComponent(v); } catch { return v; }
}

function tryServeStatic(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): boolean {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (pathname.startsWith('/api')) return false;

  const distDir = path.resolve(process.cwd(), 'dist');
  if (!fs.existsSync(distDir)) return false;

  // Mapas de código-fonte nunca são servidos (expunham o código-fonte inteiro pelo túnel público).
  // RT-04 (Red Team D008): no Windows, "x.js.map." e "x.js.map::$DATA" abriam o mesmo arquivo e escapavam do
  // endsWith('.map'). Agora: só caminhos com caracteres seguros, nenhum segmento terminado em ponto ou espaço,
  // sem ":" nem "\\", e nenhum nome que contenha ".map".
  const segments = pathname.split('/').filter(Boolean);
  const unsafePath = /[^A-Za-z0-9._\-/]/.test(pathname) || segments.some((seg) => /[. ]$/.test(seg));
  if (/\.map(\b|$)/i.test(pathname) || (unsafePath && /\.map/i.test(decodeURIComponentSafe(pathname)))) {
    sendJson(res, 404, { error: 'Endpoint não encontrado.' });
    return true;
  }

  // 1. Arquivo exato requisitado (ex: /assets/index-xxx.js)
  const normalized = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(distDir, normalized);
  // caminho com caractere inseguro nunca vira leitura de arquivo (cai no fallback do SPA)
  const insideDist = !unsafePath && (filePath === distDir || filePath.startsWith(distDir + path.sep));

  if (insideDist && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    const contentType = STATIC_MIME_TYPES[ext] || 'application/octet-stream';
    const content = fs.readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
      // Diretiva 007 (RT-03): antes os arquivos estáticos e o index.html saíam SEM CSP/X-Frame-Options/nosniff
      ...SECURITY_HEADERS,
    });
    res.end(content);
    return true;
  }

  // 2. SPA Fallback: rotas de aplicação (/, /library, /converter, /setlists, etc.)
  const indexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    const content = fs.readFileSync(indexPath);
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      ...SECURITY_HEADERS,
      'Content-Length': content.length,
      'Cache-Control': 'no-cache',
    });
    res.end(content);
    return true;
  }

  return false;
}

export interface AuthContext {
  user: UserRecord | null;
  via: 'cookie' | 'm2m' | null;
  session: SessionRecord | null;
  token: string | null;
}

export function extractAuthUser(req: http.IncomingMessage, db: Database): UserRecord | null {
  return extractAuthContext(req, db).user;
}

export function extractAuthContext(req: http.IncomingMessage, db: Database): AuthContext {
  // 1. RT-06: sessão SOMENTE pelo cookie HttpOnly (o cabeçalho Authorization: Bearer não é mais aceito;
  // o segredo da sessão nunca é entregue ao JavaScript da página)
  const token = sessionTokenFrom(req);
  if (token) {
    const found = getSessionFromToken(db, token);
    // A6 (auditoria): conta suspensa não opera (antes: só o convert bloqueava)
    if (found && found.user && (found.user as { status?: string }).status !== 'suspended') {
      return { user: found.user, via: 'cookie', session: found.session, token };
    }
  }

  // 2. Autenticação de máquina (M2M) segura: EXCLUSIVAMENTE via variável de ambiente do processo
  // Proibido qualquer segredo literal embutido ou fallback padrão previsível
  const envAdminSecret = process.env.ONTABS_ADMIN_SECRET;
  if (envAdminSecret && envAdminSecret.trim().length >= 16) {
    const providedSecret = req.headers['x-ontabs-admin-secret'];
    if (timingSafeSecretEqual(providedSecret, envAdminSecret)) {
      // A3 (auditoria): antes resolvia por e-mail fixo no código — qualquer um que se cadastrasse
      // com esse e-mail (sem verificação) recebia as ações M2M. Agora: id explícito no ambiente.
      const m2mUserId = process.env.ONTABS_M2M_USER_ID;
      const m2mUser = m2mUserId ? db.findUserById(m2mUserId) : null;
      return { user: m2mUser, via: m2mUser ? 'm2m' : null, session: null, token: null };
    }
  }

  return { user: null, via: null, session: null, token: null };
}

export async function dispatchApiRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  db: Database
): Promise<void> {
  try {
    return await dispatchApiRequestInner(req, res, db);
  } catch (err) {
    if (err instanceof ValidationError) {
      if (!res.headersSent) return sendJson(res, err.status, { error: err.message });
      return;
    }
    console.error('[api] erro não tratado:', err);
    if (!res.headersSent) return sendJson(res, 500, { error: 'Erro interno.' });
  }
}

/** Verificação efetiva: 'VERIFIED_*' declarado sem evidência registrada vira UNVERIFIED (o declarado é preservado). */
function annotateVerification<T extends { id: string; userId?: string }>(song: T): T & { verificationStatus?: string; declaredVerificationStatus?: string } {
  const declared = (song as { verificationStatus?: string }).verificationStatus;
  if (song.userId !== 'system' || !declared || !declared.startsWith('VERIFIED')) return song;
  const prov = effectiveTabProvenance(song.id);
  if (prov.verification === 'VERIFIED') return song;
  return { ...song, verificationStatus: 'UNVERIFIED', declaredVerificationStatus: declared };
}

function annotateTab(tab: TabRecord): TabRecord & { provenance: unknown } {
  const own = (tab as TabRecord & { provenance?: unknown }).provenance;
  return { ...tab, provenance: own ?? effectiveTabProvenance(tab.songId) };
}

function clientKey(req: http.IncomingMessage): string {
  // Diretiva 006: X-Forwarded-For só vale vindo de proxy listado em ONTABS_TRUSTED_PROXIES
  return resolveClientAddress(req.socket?.remoteAddress, req.headers['x-forwarded-for']);
}

/** Token de verificação só é devolvido na resposta em ambiente de desenvolvimento explícito. */
function verificationDelivery(token: string): Record<string, string> {
  if (process.env.ONTABS_DEV_RETURN_VERIFICATION_TOKEN === '1') {
    return { status: 'PENDING', delivery: 'DEV_RESPONSE_ONLY', devToken: token };
  }
  // Nenhum provedor de e-mail está configurado (exigiria contrato/custo — Human Gate)
  return { status: 'PENDING', delivery: 'NOT_CONFIGURED' };
}

/** Apaga os arquivos de áudio (uploads/audio/<songId>.*) das músicas indicadas. */
function deleteSongAudioFiles(songIds: string[]): { filesDeleted: number; remaining: string[] } {
  const audioDir = path.resolve(uploadsRootDir(), 'audio');
  let filesDeleted = 0;
  const remaining: string[] = [];
  if (!fs.existsSync(audioDir) || songIds.length === 0) return { filesDeleted, remaining };
  const wanted = new Set(songIds);
  for (const f of fs.readdirSync(audioDir)) {
    if (!wanted.has(f.replace(/\.[a-z0-9]+$/i, ''))) continue;
    try { fs.unlinkSync(path.join(audioDir, f)); filesDeleted++; } catch { remaining.push(f); }
  }
  return { filesDeleted, remaining };
}

/** Remove os arquivos privados de mídia de um conjunto de músicas e a pasta isolada do usuário. */
function deletePrivateMediaFor(userId: string, songIds: string[]): { filesDeleted: number; dirsDeleted: number; remaining: string[] } {
  const uploadsRoot = path.resolve(uploadsRootDir());
  const audioDir = path.join(uploadsRoot, 'audio');
  let filesDeleted = 0;
  let dirsDeleted = 0;
  const remaining: string[] = [];
  if (fs.existsSync(audioDir)) {
    const wanted = new Set(songIds);
    for (const f of fs.readdirSync(audioDir)) {
      const base = f.replace(/\.[a-z0-9]+$/i, '');
      if (!wanted.has(base)) continue;
      const full = path.join(audioDir, f);
      try { fs.unlinkSync(full); filesDeleted++; } catch { remaining.push(f); }
    }
  }
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const userDir = path.join(uploadsRoot, safeUserId);
  if (safeUserId && safeUserId !== 'audio' && userDir.startsWith(uploadsRoot + path.sep) && fs.existsSync(userDir)) {
    try { fs.rmSync(userDir, { recursive: true, force: true }); dirsDeleted++; } catch { remaining.push(safeUserId + '/'); }
  }
  return { filesDeleted, dirsDeleted, remaining };
}

async function dispatchApiRequestInner(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  db: Database
): Promise<void> {
  if (handleCors(req, res)) return;

  const fullUrl = `http://${req.headers.host || 'localhost'}${req.url}`;
  const url = new URL(fullUrl);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  // Diretiva 011 (Fase B): páginas do app exigem sessão JÁ NO SERVIDOR. Acesso direto pela URL ou refresh sem
  // sessão válida recebe 302 para /login?next=… (antes: qualquer rota abria para qualquer visitante; só os dados
  // vinham vazios). O frontend repete a checagem (RequireAuth), mas não é a única barreira.
  if ((method === 'GET' || method === 'HEAD') && isProtectedPagePath(pathname) && !extractAuthContext(req, db).user) {
    const next = encodeURIComponent(pathname + (url.search || ''));
    res.writeHead(302, { Location: `/login?next=${next}`, 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
    res.end();
    return;
  }

  // Servir arquivos estáticos do frontend em produção/standalone (SPA fallback para /, /library, etc.)
  if (tryServeStatic(req, res, pathname)) return;

  const authCtx = extractAuthContext(req, db);
  const user = authCtx.user;
  // Diretiva 011 (Fase B): as APIs do produto exigem conta. O antigo "modo visitante" (dados por X-Visitor-Id,
  // 1 conversão grátis sem cadastro) foi encerrado: autenticação passa a proteger o aplicativo de fato.
  if (!user && isProtectedApiPath(pathname)) {
    return rejectOversizedBody(req, res, 'Faça login para usar o OnTabs.', 401, { 'X-OnTabs-Reason': 'AUTH_REQUIRED' });
  }
  const secureCookies = isHttpsRequest(req);
  // RT-06: o que altera estado exige origem compatível e, com sessão por cookie, o token anti-CSRF da sessão
  if (!isSafeMethod(method) && pathname.startsWith('/api/')) {
    if (!originAllowed(req)) {
      return rejectOversizedBody(req, res, 'Origem da requisição não permitida.', 403);
    }
    const csrfExempt = pathname === '/api/auth/login' || pathname === '/api/auth/register';
    if (authCtx.via === 'cookie' && !csrfExempt && !csrfMatches(authCtx.session?.csrfHash, req.headers[CSRF_HEADER])) {
      return rejectOversizedBody(req, res, 'Token anti-CSRF ausente ou inválido. Recarregue a página.', 403);
    }
  }
  if (authCtx.via === 'cookie' && authCtx.token && authCtx.session) {
    const renewedUntil = renewSessionIfDue(db, authCtx.token, authCtx.session);
    if (renewedUntil) {
      // reemite os cookies com a nova validade; o token anti-CSRF continua o mesmo (lido do cookie atual)
      const csrfCookie = /(?:^|;\s*)ontabs_csrf=([a-f0-9]{64})/.exec(String(req.headers.cookie || ''));
      if (csrfCookie) res.setHeader('Set-Cookie', sessionCookies(authCtx.token, csrfCookie[1], renewedUntil, secureCookies));
    }
  }
  const visitorId = sanitizeVisitorId(req.headers['x-visitor-id']);
  const visitorConsumed = db.hasVisitorConsumedFreeUse(visitorId);
  // A5 (auditoria): rejeita cedo pelo Content-Length, antes de bufferizar; rotas de auth têm teto de 64 KB
  if (method === 'POST' || method === 'PUT') {
    const declared = Number(req.headers['content-length'] || 0);
    const cap = maxBodyBytesFor(pathname);
    if (declared > cap) {
      return rejectOversizedBody(req, res, 'Corpo da requisição grande demais para esta rota.');
    }
  }
  const declaredBytes = Number(req.headers['content-length'] || 0);
  const isLargeBody = (method === 'POST' || method === 'PUT')
    && (declaredBytes > LARGE_BODY_THRESHOLD_BYTES || (!req.headers['content-length'] && pathname === '/api/music/convert'));
  if (isLargeBody && largeBodiesInFlight >= MAX_CONCURRENT_LARGE_BODIES) {
    return rejectOversizedBody(req, res, 'Servidor ocupado processando outros envios grandes. Tente de novo em alguns segundos.', 503, { 'Retry-After': '5' });
  }
  if (isLargeBody) largeBodiesInFlight++;
  let released = !isLargeBody;
  const releaseLarge = () => { if (!released) { released = true; largeBodiesInFlight--; } };
  if (isLargeBody) { res.once('close', releaseLarge); res.once('finish', releaseLarge); }
  const rawBody = method === 'POST' || method === 'PUT' ? await parseRequestBody(req, maxBodyBytesFor(pathname)) : {};
  if (rawBody === BODY_TOO_LARGE) {
    return rejectOversizedBody(req, res, 'Corpo da requisição excede o limite desta rota.');
  }
  // A13: corpo JSON que não é objeto (null, número, string) vira {} em vez de TypeError → 500
  const body = rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody) ? rawBody : {};

  // --- HEALTH CHECK ---
  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, {
      status: 'healthy',
      service: 'ontabs-independent-runtime',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    });
  }

  // --- AUTH ENDPOINTS ---
  // Diretiva Mestre (camada 08): com o Quick Tunnel por padrão, qualquer pessoa com o link chega ao cadastro.
  // ONTABS_REGISTRATION_MODE: open (padrão, comportamento anterior) | invite (exige ONTABS_INVITE_CODE) | closed.
  if (pathname === '/api/auth/registration-mode' && method === 'GET') {
    return sendJson(res, 200, { mode: registrationMode() });
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const { email, password, name } = body;
    // Diretiva 011: o e-mail da conta demo é reservado (ninguém o cadastra como conta própria)
    if (typeof email === 'string' && (email.trim().toLowerCase() === DEMO_EMAIL || looksLikeDemoEmail(email))) {
      return sendJson(res, 409, { error: 'Este e-mail é reservado para a conta de demonstração.', reasonCode: 'EMAIL_RESERVED' });
    }
    const regMode = registrationMode();
    if (regMode === 'closed') {
      return sendJson(res, 403, { error: 'O cadastro de novas contas está fechado nesta instalação.', reasonCode: 'REGISTRATION_CLOSED' });
    }
    if (regMode === 'invite') {
      // RT-02 (Red Team D008): o bloqueio é verificado ANTES de comparar o código. Antes, o 429 só trocava a
      // resposta do erro e o código certo continuava aceito depois de tentativas ilimitadas. Também há um teto
      // global de erros por hora (vários IPs), que fecha o convite para todos até a janela virar.
      const ipKey = `invite-fail:${clientKey(req)}`;
      if (isRateLimited(ipKey, INVITE_FAILS_PER_IP_PER_HOUR) || isRateLimited('invite-fail:*', INVITE_FAILS_GLOBAL_PER_HOUR)) {
        return sendJson(res, 429, { error: 'Muitas tentativas de convite. Tente mais tarde.', reasonCode: 'INVITE_RATE_LIMITED' });
      }
      if (!timingSafeSecretEqual(typeof body.inviteCode === 'string' ? body.inviteCode : undefined, process.env.ONTABS_INVITE_CODE as string)) {
        checkEndpointRateLimit(ipKey, INVITE_FAILS_PER_IP_PER_HOUR, 60 * 60_000);
        checkEndpointRateLimit('invite-fail:*', INVITE_FAILS_GLOBAL_PER_HOUR, 60 * 60_000);
        return sendJson(res, 403, { error: 'Código de convite inválido.', reasonCode: 'INVITE_REQUIRED' });
      }
    }
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return sendJson(res, 400, { error: 'E-mail e senha são obrigatórios.' });
    }
    const registerLimit = Number(process.env.ONTABS_REGISTER_LIMIT_PER_HOUR) > 0 ? Number(process.env.ONTABS_REGISTER_LIMIT_PER_HOUR) : 20;
    if (!checkEndpointRateLimit(`register:${clientKey(req)}`, registerLimit, 60 * 60_000)) {
      return sendJson(res, 429, { error: 'Muitos cadastros a partir deste endereço. Tente mais tarde.' });
    }
    if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email)) {
      return sendJson(res, 400, { error: 'E-mail inválido.' });
    }
    if (password.length < 8 || password.length > 256) {
      return sendJson(res, 400, { error: 'A senha deve ter entre 8 e 256 caracteres.' });
    }

    const existing = db.findUserByEmail(email);
    if (existing) {
      return sendJson(res, 409, { error: 'Este e-mail já está cadastrado.' });
    }

    // Antes: lista padrão embutida ('admin@ontabs.com', ...) — qualquer pessoa que se cadastrasse
    // com um desses e-mails (sem verificação de e-mail) virava 'owner'. Agora só via ambiente.
    // A4 (auditoria): sem verificação de e-mail, o papel só é concedido no primeiro uso (nenhum owner ainda)
    // Diretiva 006: o cadastro NUNCA concede owner. O e-mail listado em ONTABS_ADMIN_EMAILS só vira
    // owner depois de verificado (POST /api/auth/email/verify) e se ainda não existir nenhum owner.
    const role: 'user' | 'admin' | 'owner' = 'user';

    const trial = initializeUserTrial();
    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();

    const newUser: UserRecord = {
      id: `usr_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`,
      email,
      name: boundedString(name, 'name', email.split('@')[0]),
      role,
      passwordHash: hash,
      salt,
      status: 'active',
      trialStartedAt: trial.trialStartedAt,
      trialEndsAt: trial.trialEndsAt,
      trialConsumed: true,
      subscriptionStatus: 'none',
      planCode: trial.planCode,
      analysesThisMonth: 0,
      createdAt: now,
      updatedAt: now,
    };

    db.createUser(newUser);
    const visitorContent = adoptVisitorContent(db, visitorId, newUser); // V-07 + RT-01
    const session = createSessionForUser(db, newUser.id);
    res.setHeader('Set-Cookie', sessionCookies(session.token, session.csrfToken, session.expiresAt, secureCookies));
    const verificationToken = db.createEmailVerification(newUser.id);

    return sendJson(res, 201, {
      user: {
        id: newUser.id,
        email: newUser.email,
        name: newUser.name,
        role: newUser.role,
        planCode: newUser.planCode,
        trialEndsAt: newUser.trialEndsAt,
        emailVerified: false,
      },
      csrfToken: session.csrfToken,
      visitorContent,
      emailVerification: verificationDelivery(verificationToken),
    });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const { email, password } = body;
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return sendJson(res, 400, { error: 'E-mail e senha são obrigatórios.' });
    }
    // Anti força bruta: por endereço de origem e por conta
    // A7 (auditoria): o balde só por conta permitia a terceiros bloquear a vítima. Agora:
    // por (conta, IP) apertado + por conta global folgado (freia força bruta distribuída).
    if (
      !checkEndpointRateLimit(`login-ip:${clientKey(req)}`, 30, 15 * 60_000) ||
      !checkEndpointRateLimit(`login-acct-ip:${email.toLowerCase()}:${clientKey(req)}`, 10, 15 * 60_000) ||
      !checkEndpointRateLimit(`login-acct:${email.toLowerCase()}`, 100, 15 * 60_000)
    ) {
      return sendJson(res, 429, { error: 'Muitas tentativas de login. Aguarde alguns minutos.' });
    }

    const existing = db.findUserByEmail(email);
    if (!existing) {
      // A11 (auditoria): roda o scrypt mesmo sem conta, para não revelar existência pelo tempo
      verifyPassword(password, DUMMY_HASH.hash, DUMMY_HASH.salt);
      return sendJson(res, 401, { error: 'Credenciais inválidas.' });
    }
    const isValid = verifyPassword(password, existing.passwordHash, existing.salt);
    if (!isValid) {
      return sendJson(res, 401, { error: 'Credenciais inválidas.' });
    }
    // V-09: a suspensão só é revelada a quem provou a senha (antes: respondia 403 antes de verificar,
    // dizendo a qualquer um que o e-mail existe e está suspenso)
    if ((existing as { status?: string }).status === 'suspended') {
      return sendJson(res, 403, { error: 'Conta suspensa.' });
    }

    if (isDemoUser(existing)) {
      // Diretiva 011 §3.2: credencial pública — limite próprio de logins por origem e trilha de auditoria
      if (!checkEndpointRateLimit(`demo-login:${clientKey(req)}`, 30, 60 * 60_000)) {
        return sendJson(res, 429, { error: 'Muitos acessos à conta demo a partir deste endereço. Aguarde.' });
      }
      db.appendAudit({ action: 'DEMO_LOGIN', actorId: existing.id, targetId: existing.id, details: {}, ip: clientKey(req) });
    }
    const visitorContent = adoptVisitorContent(db, visitorId, existing); // V-07 + RT-01
    // RT-06: uma sessão anterior deste navegador é encerrada (sem fixação de sessão)
    if (authCtx.via === 'cookie' && authCtx.token) db.deleteSession(authCtx.token);
    const session = createSessionForUser(db, existing.id);
    res.setHeader('Set-Cookie', sessionCookies(session.token, session.csrfToken, session.expiresAt, secureCookies));
    return sendJson(res, 200, {
      user: {
        id: existing.id,
        email: existing.email,
        name: existing.name,
        role: existing.role || 'user',
        planCode: existing.planCode,
        trialEndsAt: existing.trialEndsAt,
      },
      csrfToken: session.csrfToken,
      visitorContent,
    });
  }

  // Diretiva 011 §3.2: a conta demo não altera conta, plano nem e-mail (a verificação de e-mail é o caminho que
  // promove e-mails de ONTABS_ADMIN_EMAILS) e não é apagada por quem a usa.
  if (user && isDemoUser(user) && method === 'POST' && (
    pathname === '/api/account/delete' || pathname === '/api/plans/select'
    || pathname === '/api/auth/email/request-verification' || pathname === '/api/auth/email/verify')) {
    return sendJson(res, 403, { error: 'A conta de demonstração não pode alterar conta, plano ou e-mail.', reasonCode: 'DEMO_RESTRICTED' });
  }

  // --- Diretiva 006: verificação de e-mail ---
  if (pathname === '/api/auth/email/request-verification' && method === 'POST') {
    if (!user) return sendJson(res, 401, { error: 'Não autenticado.' });
    if (user.emailVerifiedAt) return sendJson(res, 200, { status: 'ALREADY_VERIFIED' });
    if (!checkEndpointRateLimit(`email-verif:${user.id}`, 5, 60 * 60_000)) {
      return sendJson(res, 429, { error: 'Muitas solicitações de verificação. Aguarde.' });
    }
    return sendJson(res, 200, verificationDelivery(db.createEmailVerification(user.id)));
  }

  if (pathname === '/api/auth/email/verify' && method === 'POST') {
    if (!checkEndpointRateLimit(`email-verify:${clientKey(req)}`, 30, 60 * 60_000)) {
      return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde.' });
    }
    const token = typeof body.token === 'string' ? body.token : '';
    if (!/^[a-f0-9]{64}$/.test(token)) return sendJson(res, 400, { error: 'Token de verificação inválido.' });
    const userId = db.consumeEmailVerification(token);
    const target = userId ? db.findUserById(userId) : null;
    if (!target) return sendJson(res, 400, { error: 'Token de verificação inválido ou expirado.' });
    db.updateUser(target.id, { emailVerifiedAt: new Date().toISOString() });
    db.appendAudit({ action: 'EMAIL_VERIFIED', actorId: target.id, targetId: target.id, details: {}, ip: clientKey(req) });
    let grantedRole: string | null = null;
    if (initialOwnerEmails().has(target.email.toLowerCase()) && db.countUsersWithRole('owner') === 0) {
      db.updateUser(target.id, { role: 'owner' });
      grantedRole = 'owner';
      db.appendAudit({ action: 'OWNER_GRANTED_BY_ENV', actorId: 'system:ONTABS_ADMIN_EMAILS', targetId: target.id, details: { from: target.role ?? 'user', to: 'owner' }, ip: clientKey(req) });
    }
    return sendJson(res, 200, { success: true, emailVerified: true, grantedRole });
  }

  // --- Diretiva 006: revogação de todas as sessões ---
  if (pathname === '/api/auth/logout-all' && method === 'POST') {
    if (!user) return sendJson(res, 401, { error: 'Não autenticado.' });
    // Red Team D011 F-07: a conta demo é compartilhada — "sair de todos os aparelhos" derrubaria quem está usando
    if (isDemoUser(user)) return sendJson(res, 403, { error: 'Indisponível na conta demo (ela é compartilhada).', reasonCode: 'DEMO_RESTRICTED' });
    const revoked = db.revokeSessionsForUser(user.id);
    db.appendAudit({ action: 'SESSIONS_REVOKED', actorId: user.id, targetId: user.id, details: { revoked }, ip: clientKey(req) });
    return sendJson(res, 200, { success: true, revoked });
  }

  // --- Diretiva 006 / LGPD: portabilidade e eliminação ---
  if (pathname === '/api/account/export' && method === 'GET') {
    if (!user) return sendJson(res, 401, { error: 'Não autenticado.' });
    res.setHeader('Content-Disposition', 'attachment; filename="ontabs-meus-dados.json"');
    return sendJson(res, 200, { exportedAt: new Date().toISOString(), data: db.exportUserData(user.id) });
  }

  if (pathname === '/api/account/delete' && method === 'POST') {
    if (!user) return sendJson(res, 401, { error: 'Não autenticado.' });
    if (body.confirm !== 'EXCLUIR MINHA CONTA') {
      return sendJson(res, 400, { error: 'Confirmação ausente. Envie confirm: "EXCLUIR MINHA CONTA".' });
    }
    if (!checkEndpointRateLimit(`acct-delete:${user.id}`, 10, 15 * 60_000)) {
      return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde.' });
    }
    const pw = typeof body.password === 'string' ? body.password : '';
    if (!pw || !verifyPassword(pw, user.passwordHash, user.salt)) {
      return sendJson(res, 401, { error: 'Senha atual incorreta.' });
    }
    if (user.role === 'owner' && db.countUsersWithRole('owner') <= 1) {
      return sendJson(res, 409, { error: 'Você é o único owner. Transfira o papel a outro owner antes de excluir a conta.' });
    }
    const { songIds, counts } = db.deleteUserCascade(user.id);
    // V-03: áudio de músicas apagadas ANTES desta correção não tem mais dono identificável; não é apagado
    // automaticamente (com um banco de teste, uma varredura apagaria áudio real). Ver o relatório de órfãos.
    const media = deletePrivateMediaFor(user.id, songIds);
    db.appendAudit({
      action: 'ACCOUNT_DELETED', actorId: user.id, targetId: user.id,
      details: { ...counts, filesDeleted: media.filesDeleted, dirsDeleted: media.dirsDeleted, filesRemaining: media.remaining.length },
      ip: clientKey(req),
    });
    return sendJson(res, 200, { success: true, deleted: { ...counts, filesDeleted: media.filesDeleted, dirsDeleted: media.dirsDeleted }, filesRemaining: media.remaining });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    // RT-06: encerra a sessão no servidor e apaga os cookies no navegador
    const logoutToken = sessionTokenFrom(req);
    if (logoutToken) db.deleteSession(logoutToken);
    res.setHeader('Set-Cookie', clearedSessionCookies(secureCookies));
    return sendJson(res, 200, { success: true });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    if (!user) {
      return sendJson(res, 401, { error: 'Não autenticado.' });
    }
    const state = evaluateAccessState(user, visitorConsumed);
    return sendJson(res, 200, {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role || 'user',
        planCode: user.planCode,
        trialStartedAt: user.trialStartedAt,
        trialEndsAt: user.trialEndsAt,
        subscriptionStatus: user.subscriptionStatus,
        analysesThisMonth: effectiveAnalysesThisMonth(user),
        emailVerified: Boolean(user.emailVerifiedAt),
      },
      accessState: state,
    });
  }

  // --- ENTITLEMENT & TRIAL STATUS ---
  // Acesso ilimitado de proprietário/administrador é validado estritamente no servidor via identidade autenticada
  if (pathname === '/api/entitlement/status' && method === 'GET') {
    // Red Team D011 F-09: sem sessão não há uso gratuito (o modo visitante acabou) — antes anunciava FREE_USE_AVAILABLE
    if (!user) {
      return sendJson(res, 200, { accessState: 'LOGIN_REQUIRED', isAuthorized: false, role: 'visitor', remainingTrialHours: 0, reason: 'Faça login para usar o OnTabs.', plan: null });
    }
    const authResult = authorizeProtectedOperation(user, visitorConsumed, 'audio_analysis');
    return sendJson(res, 200, {
      accessState: authResult.state,
      isAuthorized: authResult.isAuthorized,
      role: user?.role || 'visitor',
      remainingTrialHours: authResult.remainingTrialHours || (user?.role === 'owner' || user?.role === 'admin' ? 999999 : 0),
      reason: authResult.reason || null,
      plan: authResult.plan,
    });
  }

  if (pathname === '/api/entitlement/consume-free' && method === 'POST') {
    // A10 (auditoria): qualquer pessoa podia queimar o uso gratuito de OUTRO visitante enviando o
    // X-Visitor-Id dele. O frontend nunca chamou esta rota; o consumo acontece só no servidor, dentro
    // de uma conversão bem-sucedida. A rota foi aposentada.
    return sendJson(res, 410, { error: 'Rota desativada: o uso gratuito é consumido pelo servidor ao concluir uma conversão.' });
  }

  // --- PLANOS & CHECKOUT READINESS ---
  if (pathname === '/api/plans' && method === 'GET') {
    return sendJson(res, 200, {
      plans: Object.values(PLAN_CATALOG),
      billingConfigured: false, // Checkout Stripe transparente para homologação
    });
  }

  if (pathname === '/api/plans/select' && method === 'POST') {
    if (!user) {
      return sendJson(res, 401, { error: 'Autenticação necessária para escolher um plano.' });
    }
    const { planCode } = body as { planCode: PlanCode };
    if (!planCode || !PLAN_CATALOG[planCode]) {
      return sendJson(res, 400, { error: 'Plano inválido.' });
    }

    if (planCode !== 'free') {
      return sendJson(res, 402, {
        error:
          'Ambiente de pagamento em homologação (Stripe/Pix não configurado para cobrança real). Utilize o período de Trial Pro de 7 dias para testar todas as funcionalidades do OnTabs.',
        code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
      });
    }

    const updated = db.updateUser(user.id, {
      planCode: 'free',
      subscriptionStatus: 'none',
    });

    return sendJson(res, 200, {
      success: true,
      message: `Plano alterado para Gratuito.`,
      user: {
        id: updated?.id,
        planCode: updated?.planCode,
        subscriptionStatus: updated?.subscriptionStatus,
      },
    });
  }

  // --- CONECTORES DE MÍDIA EXTERNA (YOUTUBE / SPOTIFY) ---
  if (pathname === '/api/connectors/resolve' && method === 'POST') {
    const { url: mediaUrl } = body as { url?: string };
    if (!mediaUrl) {
      return sendJson(res, 400, { error: 'O parâmetro "url" é obrigatório.' });
    }
    try {
      const resolved = resolveExternalConnectorUrl(mediaUrl);
      return sendJson(res, 200, resolved);
    } catch (err: any) {
      return sendJson(res, 400, { error: err.message || 'Falha ao validar conector externo.' });
    }
  }

  // --- MÚSICAS & BIBLIOTECA (PAGINADA) ---
  if (pathname === '/api/songs' && method === 'GET') {
    const search = url.searchParams.get('search') || undefined;
    const instrument = url.searchParams.get('instrument') || undefined;
    const page = parseInt(url.searchParams.get('page') || '1', 10);
    const pageSize = parseInt(url.searchParams.get('pageSize') || '10', 10);

    const isAdmin = user && (user.role === 'admin' || user.role === 'owner');
    const result = db.listSongs({
      userId: isAdmin ? undefined : (user ? user.id : visitorId),
      search,
      instrument,
      page: Number.isFinite(page) && page > 0 ? page : 1,
      pageSize: Number.isFinite(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : 10,
      // Músicas de sistema só aparecem se a política de publicação permitir (quarentena F1/F2)
      visible: isAdmin ? undefined : (s) => s.userId !== 'system' || isPubliclyListable(s),
    });

    return sendJson(res, 200, result);
  }

  if (pathname.startsWith('/api/songs/') && method === 'GET') {
    const songId = pathname.replace('/api/songs/', '');
    let song = db.getSong(songId);
    if (!song) {
      // Se não encontrou diretamente por song.id, tenta resolver unívoca e referencialmente via tabId associado
      const associatedTab = db.getTab(songId);
      if (associatedTab?.songId) {
        song = db.getSong(associatedTab.songId);
      }
    }
    if (!song) {
      return sendJson(res, 404, { error: 'Música não encontrada.' });
    }

    const isSystemResource = song.userId === 'system';
    const isOwner = user
      ? (user.id === song.userId || user.role === 'admin' || user.role === 'owner')
      : (song.userId === visitorId);

    if (!isSystemResource && !isOwner) {
      return sendJson(res, 403, { error: 'Acesso negado: recurso privado restrito ao proprietário.' });
    }
    const isAdminViewer = user?.role === 'admin' || user?.role === 'owner';
    const policy = publicationPolicyFor(song);
    if (isSystemResource && !policy.publiclyListable && !isAdminViewer) {
      return sendJson(res, 451, { error: 'Conteúdo indisponível: direitos de publicação não verificados.', publicationPolicy: policy });
    }

    const tab = song.tabId ? db.getTab(song.tabId) : db.getTabBySongId(song.id);
    return sendJson(res, 200, {
      song: annotateVerification(song),
      tab: tab ? annotateTab(tab) : tab,
      publicationPolicy: isSystemResource ? policy : undefined,
    });
  }

  if (pathname.startsWith('/api/songs/') && method === 'DELETE') {
    if (!user) {
      return sendJson(res, 401, { error: 'Autenticação necessária para excluir músicas.' });
    }
    const songId = pathname.replace('/api/songs/', '');
    const deleted = db.deleteSong(songId, user.id);
    if (!deleted) {
      return sendJson(res, 403, { error: 'Operação não autorizada ou música não encontrada.' });
    }
    // V-03: o áudio enviado vai junto com a música
    const media = deleteSongAudioFiles([songId]);
    return sendJson(res, 200, { success: true, filesDeleted: media.filesDeleted });
  }

  // --- CATÁLOGO VERIFICADO & DIREITOS AUTORAIS ---
  if (pathname === '/api/catalog' && method === 'GET') {
    const catalogPath = path.resolve(process.cwd(), 'data', 'music-library', 'catalog.json');
    if (!fs.existsSync(catalogPath)) {
      return sendJson(res, 404, { error: 'Catálogo de músicas não encontrado no servidor.' });
    }
    try {
      const catalogData = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));
      const collection = url.searchParams.get('collection');
      const genre = url.searchParams.get('genre');
      const isAdmin = user?.role === 'admin' || user?.role === 'owner';
      const includeRestricted = isAdmin && url.searchParams.get('includeRestricted') === '1';
      // Política de publicação (Diretiva 005 §4): obras sem direitos verificados não são listadas
      // publicamente. Os registros originais continuam no arquivo, intactos.
      let filteredAssets = (catalogData.assets || [])
        .filter((a: any) => includeRestricted || isPubliclyListable(a))
        .map((a: any) => ({ ...a, publicationPolicy: publicationPolicyFor(a) }));

      if (collection) {
        filteredAssets = filteredAssets.filter((a: any) => a.targetCollection === collection);
      }
      if (genre) {
        filteredAssets = filteredAssets.filter((a: any) =>
          a.genre?.toLowerCase() === genre.toLowerCase()
        );
      }

      return sendJson(res, 200, {
        version: catalogData.version,
        updatedAt: catalogData.updatedAt,
        totalAssets: filteredAssets.length,
        collectionsCount: catalogData.collectionsCount,
        assets: filteredAssets,
      });
    } catch (err: any) {
      console.error('[catalog]', err?.message);
      return sendJson(res, 500, { error: 'Erro ao processar catálogo.' });
    }
  }

  // --- STREAMING DE ÁUDIO SOBERANO (HTTP 206 / 200 COM RANGE) ---
  if (pathname.startsWith('/api/media/audio/') && method === 'GET') {
    const rawAudioId = pathname.replace('/api/media/audio/', '').trim();
    let audioId: string;
    try {
      audioId = decodeURIComponent(rawAudioId);
    } catch {
      return sendJson(res, 400, { error: 'Identificador de áudio inválido.' });
    }
    if (!audioId || audioId.includes('..') || audioId.includes('/') || audioId.includes('\\')) {
      return sendJson(res, 400, { error: 'Identificador de áudio inválido.' });
    }

    const uploadsAudioDir = path.resolve(uploadsRootDir(), 'audio');
    const publicAudioDir = path.resolve(process.cwd(), 'public', 'audio');
    const extensions = ['', '.mp3', '.wav', '.m4a', '.ogg'];
    let targetFilePath: string | null = null;

    for (const ext of extensions) {
      const p1 = path.join(uploadsAudioDir, `${audioId}${ext}`);
      if (fs.existsSync(p1)) { targetFilePath = p1; break; }
      const p2 = path.join(publicAudioDir, `${audioId}${ext}`);
      if (fs.existsSync(p2)) { targetFilePath = p2; break; }
    }

    if (!targetFilePath) {
      return sendJson(res, 404, { error: 'Arquivo de áudio não encontrado no servidor.' });
    }

    // Autorização (antes: nenhuma — qualquer pessoa baixava o áudio enviado por qualquer usuário).
    // Áudio em public/audio é público por definição; em uploads/ pertence ao dono da música.
    if (targetFilePath.startsWith(uploadsAudioDir + path.sep)) {
      const ownerSong = db.getSong(audioId) ?? db.listSongs({}).items.find((s) => s.audioUrl === `/api/media/audio/${audioId}`);
      const isAdmin = user?.role === 'admin' || user?.role === 'owner';
      const actor = user?.id ?? visitorId;
      const allowed = ownerSong && (ownerSong.userId === actor || isAdmin || (ownerSong.userId === 'system' && isPubliclyListable(ownerSong)));
      if (!allowed) {
        // 404 em vez de 403: não confirma a existência de arquivos alheios
        return sendJson(res, 404, { error: 'Arquivo de áudio não encontrado no servidor.' });
      }
    }

    const stat = fs.statSync(targetFilePath);
    const totalSize = stat.size;
    const fileExt = path.extname(targetFilePath).toLowerCase();
    const contentType = fileExt === '.wav' ? 'audio/wav' : fileExt === '.ogg' ? 'audio/ogg' : fileExt === '.m4a' ? 'audio/mp4' : 'audio/mpeg';

    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      // V-10: "bytes=-N" (últimos N bytes) é válido pela RFC 7233; antes virava 416
      const suffix = parts[0] === '' && parts[1] ? parseInt(parts[1], 10) : null;
      const start = suffix != null ? Math.max(0, totalSize - suffix) : parseInt(parts[0], 10);
      const end = suffix != null ? totalSize - 1 : parts[1] ? Math.min(parseInt(parts[1], 10), totalSize - 1) : totalSize - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || end >= totalSize || start > end) {
        return sendJson(res, 416, { error: 'Range inválido.' });
      }
      const chunksize = end - start + 1;
      const fileStream = fs.createReadStream(targetFilePath, { start, end });
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': contentType,
        ...SECURITY_HEADERS,
      });
      fileStream.pipe(res);
      return;
    } else {
      res.writeHead(200, {
        'Content-Length': totalSize,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        ...SECURITY_HEADERS,
      });
      fs.createReadStream(targetFilePath).pipe(res);
      return;
    }
  }

  // --- VALIDAÇÃO RIGOROSA DE MÍDIA BINÁRIA & MAGIC BYTES ---
  if (pathname === '/api/media/validate' && method === 'POST') {
    const { filename = 'audio.mp3', dataBase64 } = body;
    if (!dataBase64 || typeof dataBase64 !== 'string') {
      return sendJson(res, 400, {
        error: 'O parâmetro "dataBase64" é obrigatório para validação binária de mídia.',
        reasonCode: 'MISSING_DATA',
      });
    }

    try {
      const buffer = Buffer.from(dataBase64, 'base64');
      // sampleOnly: pré-checagem com amostra parcial (o navegador envia 32 KB). Nada é gravado aqui;
      // a conversão revalida o arquivo completo sem esse relaxamento.
      const validation = validateMediaBuffer(buffer, filename, undefined, { sampleOnly: body.sampleOnly === true });
      const sanitizedFilename = sanitizeSafeFilename(filename);

      let isolatedPath = null;
      // A9 (auditoria): validar cria pasta isolada por visitante — limitado por IP para anônimos
      if (validation.isValid && !checkEndpointRateLimit(`media-validate:${clientKey(req)}`, 30, 60 * 60_000)) {
        return sendJson(res, 429, { error: 'Muitas validações de mídia a partir deste endereço. Aguarde.' });
      }
      if (validation.isValid) {
        const uploadBase = path.resolve(uploadsRootDir());
        const userId = user?.id || visitorId;
        // Diretiva 006: validar não cria mais pasta em disco (antes deixava diretórios vazios por visitante)
        const isolated = getIsolatedUserUploadPath(uploadBase, userId, sanitizedFilename, false);
        isolatedPath = isolated.safePath;
      }

      return sendJson(res, validation.isValid ? 200 : 400, {
        ...validation,
        sanitizedFilename,
        isolatedPath: isolatedPath ? path.basename(isolatedPath) : null,
      });
    } catch (err: any) {
      console.error('[media/validate]', err?.message);
      return sendJson(res, 500, { error: 'Erro ao validar buffer de mídia.' });
    }
  }

  // --- PIPELINE DE CONVERSÃO PROTEGIDA ---
  if (pathname === '/api/music/convert' && method === 'POST') {
    const rawIdempotencyKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'];
    const idempotencyKey = typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim().length > 0
      ? rawIdempotencyKey.trim()
      : null;
    const actorId = user?.id || visitorId;

    // Se chave de idempotência foi fornecida, verifica se já existe resposta salva
    if (idempotencyKey) {
      const payloadHash = computePayloadHash(body);
      const existing = db.getIdempotencyRecord(idempotencyKey, actorId);
      if (existing) {
        if (existing.payloadHash !== payloadHash) {
          return sendJson(res, 409, {
            error: 'Conflito de idempotência: a chave fornecida já foi utilizada com um payload diferente.',
            idempotencyKey,
          });
        }
        res.setHeader('X-Cache-Lookup', 'HIT');
        res.setHeader('Idempotent-Replayed', 'true');
        return sendJson(res, 200, existing.responseData);
      }
    }

    // V-02 (verificação separada): sem áudio e sem notas não há o que converter. Antes, gravava uma tab vazia
    // "pronta" e consumia a conversão gratuita do visitante ou uma análise do plano.
    const hasMedia = typeof body.mediaBase64 === 'string' && body.mediaBase64.length > 0;
    const hasNotes = (Array.isArray(body.notes) && body.notes.length > 0) || (Array.isArray(body.audioChords) && body.audioChords.length > 0);
    if (!hasMedia && !hasNotes) {
      return sendJson(res, 400, { error: 'Nada para converter: envie um arquivo de áudio ou notas detectadas.', reasonCode: 'NO_MUSICAL_CONTENT' });
    }

    // 0. Validação binária de mídia: OBRIGATÓRIA sempre que houver mídia (antes, sem
    // mediaFilename o arquivo era gravado sem validação nenhuma).
    let detectedStorageExt: string | null = null;
    // Decodificado uma vez só e reaproveitado na gravação (antes: duas cópias de até 30 MB por requisição)
    let decodedMedia: Buffer | null = null;
    if (body.mediaBase64 !== undefined) {
      if (typeof body.mediaBase64 !== 'string' || typeof body.mediaFilename !== 'string' || !body.mediaFilename) {
        return sendJson(res, 400, { error: 'Mídia enviada sem nome de arquivo válido.', reasonCode: 'MISSING_FILENAME' });
      }
      const mediaBuf = Buffer.from(body.mediaBase64, 'base64');
      decodedMedia = mediaBuf;
      const validation = validateMediaBuffer(mediaBuf, body.mediaFilename);
      detectedStorageExt = storageExtensionFor(validation.detectedFormat);
      if (!validation.isValid) {
        return sendJson(res, 400, {
          error: validation.error || 'Arquivo de mídia inválido ou corrompido.',
          reasonCode: validation.reasonCode,
          detectedFormat: validation.detectedFormat,
        });
      }
      if (!detectedStorageExt) {
        return sendJson(res, 400, { error: 'Formato de áudio não suportado para armazenamento.', reasonCode: 'UNSUPPORTED_FORMAT' });
      }
    }

    // 0b. Contrato de entrada (validado ANTES de consumir a cota do usuário)
    const convTitle = boundedString(body.title, 'title', 'Nova Análise Musical');
    const convArtist = boundedString(body.artist, 'artist', 'Artista Independente');
    const convInstrument = validInstrument(body.instrument);
    const convNotes = validateConvertNotes(body.notes);
    const convDuration = boundedNumber(body.durationSeconds, 'durationSeconds', 0, LIMITS.maxDurationSeconds, 60);
    // D011 (Red Team F-08): BPM/tom ausentes = não identificados (antes: 120 BPM e Dó "de padrão", sem aviso)
    const bpmEstimated = body.bpm !== undefined && body.bpm !== null;
    const convBpm = boundedNumber(body.bpm, 'bpm', LIMITS.minBpm, LIMITS.maxBpm, 120);
    const convKey = boundedString(body.songKey, 'songKey', '');
    // D011 (Red Team F-02): acordes lidos do áudio em trechos com várias notas soando juntas
    const convAudioChords = (Array.isArray(body.audioChords) ? body.audioChords : []).slice(0, 500).flatMap((c: unknown) => {
      const o = (c ?? {}) as { name?: unknown; timestamp?: unknown; duration?: unknown; confidence?: unknown };
      const name = typeof o.name === 'string' ? o.name.trim() : '';
      const ts = Number(o.timestamp); const du = Number(o.duration); const cf = Number(o.confidence);
      if (!/^[A-G][#b]?[a-zA-Z0-9#+()/]{0,10}$/.test(name) || !Number.isFinite(ts) || ts < 0 || ts > LIMITS.maxDurationSeconds || !Number.isFinite(du) || du <= 0 || du > 120) return [];
      return [{ name, timestamp: ts, duration: du, confidence: Number.isFinite(cf) ? Math.max(0, Math.min(1, cf)) : 0, source: 'IDENTIFIED_FROM_AUDIO' as const }];
    });
    const convPolySegments = Math.max(0, Math.min(100000, Math.floor(Number(body.polyphonicSegments) || 0)));
    // Red Team D011 N-04: conta só o que cabe no instrumento (notas fora da extensão são descartadas no mapeamento)
    const premappedNotes = convNotes.length > 0 ? optimizeFretSequence(convNotes, convInstrument as Instrument) : [];
    // Red Team D011 R3-01: o teto de notas da conta demo (pública) vale também para a conversão, por tab e no total
    if (user && isDemoUser(user)) {
      if (premappedNotes.length > DEMO_MAX_NOTES_PER_TAB) {
        return sendJson(res, 413, { error: `A conta demo aceita até ${DEMO_MAX_NOTES_PER_TAB} notas por tablatura.`, reasonCode: 'DEMO_LIMIT' });
      }
      const demoTotal = db.countNotesByUser(user.id);
      if (demoTotal + premappedNotes.length > DEMO_MAX_TOTAL_NOTES) {
        return sendJson(res, 413, { error: 'A conta demo chegou ao limite total de notas. Apague alguma música para converter outra.', reasonCode: 'DEMO_LIMIT' });
      }
    }
    if (demoOverBudget(db, user, Buffer.byteLength(JSON.stringify(premappedNotes)) * 2 + 4096)) {
      return sendJson(res, 413, DEMO_BUDGET_MSG);
    }
    if (premappedNotes.length === 0 && convAudioChords.length === 0) {
      // nada a transcrever: não cria música vazia "pronta" e não consome análise
      return sendJson(res, 422, { error: 'Nenhuma nota pôde ser transcrita para este instrumento (silêncio, ruído, notas fora da extensão ou rápidas demais). Nada foi salvo e a análise não foi descontada.', reasonCode: 'NO_NOTES_DETECTED' });
    }

    // A1 (auditoria): o "uso gratuito único" do visitante dependia só do X-Visitor-Id, que o cliente
    // troca à vontade. Teto adicional por IP para anônimos (padrão 3/dia, configurável).
    if (!user) {
      const anonLimit = Number(process.env.ONTABS_ANON_CONVERT_PER_DAY) > 0 ? Number(process.env.ONTABS_ANON_CONVERT_PER_DAY) : 3;
      if (!checkEndpointRateLimit(`anon-convert:${clientKey(req)}`, anonLimit, 24 * 60 * 60_000)) {
        return sendJson(res, 429, { error: 'Limite de conversões sem conta atingido. Crie uma conta gratuita para continuar.' });
      }
    }

    // 1. Verificação de Entitlement Server-Side
    const auth = authorizeProtectedOperation(user, visitorConsumed, 'audio_analysis');
    if (!auth.isAuthorized) {
      return sendJson(res, 403, {
        error: auth.reason || 'Operação protegida não autorizada.',
        accessState: auth.state,
      });
    }

    // 1b. HD-07: limite de músicas do plano, verificado ANTES de consumir a cota
    if (user) {
      const over = songLimitExceeded(db, user, visitorConsumed);
      if (over) return sendJson(res, 403, songLimitMessage(over));
      // Diretiva 011: conta demo (pública) — no máximo 10 análises por hora
      if (isDemoUser(user) && !checkEndpointRateLimit(`demo-convert:${user.id}`, DEMO_MAX_ANALYSES_PER_HOUR, 60 * 60_000)) {
        return sendJson(res, 429, { error: 'A conta demo atingiu o limite de análises por hora. Tente mais tarde.', reasonCode: 'DEMO_RATE_LIMITED' });
      }
    }

    // 2. Se for visitante, consome atomicamente a utilização gratuita única
    if (!user) {
      db.markVisitorFreeUseConsumed(visitorId);
    } else {
      // V-04: contagem com reinício mensal
      db.updateUser(user.id, nextAnalysesCount(user));
    }

    const title = convTitle;
    const artist = convArtist;
    const instrument = convInstrument;
    const notes = convNotes;
    const durationSeconds = convDuration;
    const bpm = convBpm;
    const songKey = convKey;

    // IDs com 64 bits de aleatoriedade criptográfica (antes: 4 caracteres de Math.random — enumeráveis)
    const songId = `song_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
    const tabId = `tab_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();

    // 3. Execução da Otimização Musical de Domínio (sem notas sintéticas fabricadas)
    void notes;
    const mappedNotes = premappedNotes;

    // V-05: a afinação gravada é a mesma que optimizeFretSequence usou para escolher corda e casa
    const convertTuning = [...(INSTRUMENT_CONFIGS[instrument as FrettedInstrument] ?? INSTRUMENT_CONFIGS.guitar)!.defaultTuningNotes];
    const effectiveOwnerId = user ? user.id : visitorId;
    if (effectiveOwnerId === 'system' || effectiveOwnerId.startsWith('system')) {
      return sendJson(res, 400, { error: 'Identificador de titularidade reservado inválido.' });
    }

    // Persistência soberana de áudio real enviado pelo usuário
    let savedAudioUrl: string | undefined = undefined;
    if (body.mediaBase64 && typeof body.mediaBase64 === 'string') {
      try {
        const mediaBuf = decodedMedia ?? Buffer.from(body.mediaBase64, 'base64');
        const audioDir = path.resolve(uploadsRootDir(), 'audio');
        if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });
        // Extensão pelo formato DETECTADO nos magic bytes, nunca pelo nome enviado
        const ext = detectedStorageExt ?? '.mp3';
        const audioFilePath = path.join(audioDir, `${songId}${ext}`);
        fs.writeFileSync(audioFilePath, mediaBuf);
        savedAudioUrl = `/api/media/audio/${songId}`;
      } catch (err: any) {
        console.warn('[convert] Falha ao persistir mídia binária:', err?.message);
      }
    }

    const newSong: SongRecord = {
      id: songId,
      userId: effectiveOwnerId,
      title,
      artist,
      durationSeconds: Number(durationSeconds),
      bpm: Number(bpm),
      songKey,
      tuning: convertTuning, // V-05: afinação do instrumento (antes: de guitarra para qualquer instrumento)
      instrument,
      status: 'ready',
      tabId,
      audioUrl: savedAudioUrl,
      createdAt: now,
      updatedAt: now,
    };

    const newTab: TabRecord = {
      id: tabId,
      songId,
      userId: effectiveOwnerId,
      title: `${title} (${instrument})`,
      artist,
      durationSeconds: Number(durationSeconds),
      instrument,
      tuning: convertTuning, // V-05: afinação do instrumento (antes: de guitarra para qualquer instrumento)
      bpm: Number(bpm),
      difficulty: 'medium',
      sections: [{ id: 'sec_1', name: 'Parte A', startTime: 0, endTime: durationSeconds }],
      notes: mappedNotes,
      // D011: acordes lidos das notas transcritas + acordes lidos do áudio nos trechos polifônicos
      // (antes: a tab convertida não tinha nenhum acorde)
      chords: mergeChordSources(
        identifyChordsFromNotes(mappedNotes, (INSTRUMENT_CONFIGS[instrument as FrettedInstrument] ?? INSTRUMENT_CONFIGS.guitar)!.defaultTuningMidi, { bpm: Number(bpm) }),
        convAudioChords
      ),
      analysis: {
        method: 'ONSET_MONOPHONIC',
        polyphonicSegments: convPolySegments,
        chordsFromAudio: convAudioChords.length,
        bpmEstimated,
        keyEstimated: Boolean(songKey),
      },
      createdAt: now,
      updatedAt: now,
    };

    db.createSong(newSong);
    db.saveTab(newTab);

    // Métricas reais de confiança da análise de áudio
    // Só a clareza MEDIDA conta (antes: nota sem clareza valia 0,7 inventado)
    const measured = notes.filter((n) => typeof n.clarity === 'number');
    const avgClarity = measured.length > 0
      ? measured.reduce((acc: number, n) => acc + (n.clarity as number), 0) / measured.length
      : 0;
    const confidenceScore = measured.length > 0 ? Number((avgClarity * 100).toFixed(1)) : 0;
    const confidenceLevel = notes.length === 0
      ? 'METADATA_INFERRED'
      : measured.length === 0
        ? 'UNMEASURED'
        : (confidenceScore >= 75 ? 'HIGH' : confidenceScore >= 50 ? 'MODERATE' : 'LOW');

    const responsePayload = {
      success: true,
      job: {
        stage: 'done',
        progress: 100,
        resultTabId: tabId,
        songId,
      },
      confidence: {
        score: confidenceScore,
        level: confidenceLevel,
        f0Clarity: Number(avgClarity.toFixed(3)),
        notesDetected: notes.length,
        provenance: notes.length > 0 ? 'AUDIO_SPECTRAL_AUTOCORRELATION' : 'METADATA_DERIVED',
        // Antes: fórmula inventada (0,70 + n/50·0,25). Estabilidade temporal não é medida aqui.
        temporalStability: null,
        clarityMeasuredNotes: measured.length,
      },
      song: newSong,
      tab: newTab,
    };

    if (idempotencyKey) {
      const payloadHash = computePayloadHash(body);
      db.saveIdempotencyRecord({
        key: idempotencyKey,
        userId: actorId,
        payloadHash,
        responseData: responsePayload,
        createdAt: now,
      });
    }

    return sendJson(res, 200, responsePayload);
  }

  // --- TABLATURAS ---
  if (pathname.startsWith('/api/tabs/') && method === 'GET') {
    const tabId = pathname.replace('/api/tabs/', '');
    let tab = db.getTab(tabId);
    if (!tab) {
      // Se não encontrou diretamente por tab.id, tenta resolver unívoca e referencialmente via songId
      tab = db.getTabBySongId(tabId);
    }
    if (!tab) {
      return sendJson(res, 404, { error: 'Tablatura não encontrada.' });
    }

    const isSystemResource = tab.userId === 'system';
    const isOwner = user
      ? (user.id === tab.userId || user.role === 'admin' || user.role === 'owner')
      : (tab.userId === visitorId);

    if (!isSystemResource && !isOwner) {
      return sendJson(res, 403, { error: 'Acesso negado: recurso privado restrito ao proprietário.' });
    }
    if (isSystemResource && !(user?.role === 'admin' || user?.role === 'owner')) {
      const parentSong = tab.songId ? db.getSong(tab.songId) : null;
      const policy = parentSong ? publicationPolicyFor(parentSong) : publicationPolicyFor({ id: tab.id, userId: 'system' });
      if (!policy.publiclyListable) {
        return sendJson(res, 451, { error: 'Conteúdo indisponível: direitos de publicação não verificados.', publicationPolicy: policy });
      }
    }

    return sendJson(res, 200, annotateTab(tab));
  }

  if (pathname === '/api/tabs' && method === 'POST') {
    if (!user) {
      return sendJson(res, 401, { error: 'Autenticação necessária para salvar tablaturas.' });
    }
    // Contrato de entrada: campos do servidor (userId, timestamps, proveniência) nunca vêm do cliente
    const tab = sanitizeTabPayload(body) as unknown as TabRecord;
    // Anti-IDOR: um id existente só pode ser sobrescrito pelo dono (ou admin/owner).
    // Antes, qualquer usuário autenticado sobrescrevia tabs alheias — inclusive as do catálogo
    // ('system') — e ainda tomava a posse delas.
    // A8 (auditoria): id de tab igual a um id de música sombreava a resolução tab↔song
    if (db.getSong(tab.id)) {
      return sendJson(res, 409, { error: 'Identificador de tablatura colide com o de uma música.' });
    }
    const existingTab = db.getTab(tab.id);
    const isPrivileged = (user as { role?: string }).role === 'admin' || (user as { role?: string }).role === 'owner';
    if (existingTab && existingTab.userId !== user.id && !isPrivileged) {
      return sendJson(res, 403, { error: 'Esta tablatura pertence a outro usuário e não pode ser sobrescrita.' });
    }
    // songId só pode apontar para música do próprio usuário (antes: era possível vincular uma tab
    // à música de outra pessoa e ela passava a aparecer em GET /api/songs/:id da vítima)
    if (tab.songId) {
      const song = db.getSong(tab.songId);
      if (song && song.userId !== user.id && !isPrivileged) {
        return sendJson(res, 403, { error: 'A música vinculada pertence a outro usuário.' });
      }
      // Red Team D011 F-03: tab apontando para música inexistente quebrava a integridade referencial
      if (!song) return sendJson(res, 404, { error: 'A música vinculada não existe.', reasonCode: 'SONG_NOT_FOUND' });
    }
    // IDs fixos dos exemplos da demo são reservados
    if (!existingTab && !isDemoUser(user) && (isReservedDemoId(tab.id) || isReservedDemoId(tab.songId))) {
      return sendJson(res, 403, { error: 'Identificador reservado.', reasonCode: 'RESERVED_ID' });
    }
    if (demoOverBudget(db, user, Buffer.byteLength(JSON.stringify(tab)), existingTab ? Buffer.byteLength(JSON.stringify(existingTab)) : 0)) {
      return sendJson(res, 413, DEMO_BUDGET_MSG);
    }
    if (isDemoUser(user)) {
      const prevNotes = existingTab && Array.isArray(existingTab.notes) ? existingTab.notes.length : 0;
      if (Array.isArray(tab.notes) && db.countNotesByUser(user.id) - prevNotes + tab.notes.length > DEMO_MAX_TOTAL_NOTES) {
        return sendJson(res, 413, { error: 'A conta demo chegou ao limite total de notas.', reasonCode: 'DEMO_LIMIT' });
      }
      if (Array.isArray(tab.notes) && tab.notes.length > DEMO_MAX_NOTES_PER_TAB) {
        return sendJson(res, 413, { error: `A conta demo aceita até ${DEMO_MAX_NOTES_PER_TAB} notas por tablatura.`, reasonCode: 'DEMO_LIMIT' });
      }
      if (!existingTab && db.countTabsByUser(user.id) >= DEMO_MAX_TABS) {
        return sendJson(res, 403, { error: `A conta demo chegou ao limite de ${DEMO_MAX_TABS} tablaturas. Apague alguma para criar outra.`, reasonCode: 'DEMO_LIMIT' });
      }
    }
    tab.userId = existingTab && isPrivileged ? existingTab.userId : user.id;
    const nowIso = new Date().toISOString();
    tab.createdAt = existingTab?.createdAt ?? nowIso;
    tab.updatedAt = nowIso;
    (tab as TabRecord & { provenance?: unknown }).provenance = (existingTab as (TabRecord & { provenance?: unknown }) | null)?.provenance ?? {
      kind: 'USER_EDITED',
      verification: 'UNVERIFIED',
      recordedBy: user.id,
      recordedAt: nowIso,
    };
    // D011: os limites da transcrição (análise) pertencem ao servidor: preservados ao salvar, nunca vindos do cliente
    if (existingTab?.analysis) tab.analysis = existingTab.analysis; else delete (tab as { analysis?: unknown }).analysis;
    // V-06 (verificação separada): tab importada (MIDI, MusicXML, texto) sem música não aparecia na Biblioteca e o
    // Play respondia "não encontrada". Uma tab nova sem songId ganha uma música própria (sem áudio).
    if (!existingTab && !tab.songId) {
      const over = songLimitExceeded(db, user, visitorConsumed);
      if (over) return sendJson(res, 403, songLimitMessage(over));
      const t = tab as TabRecord & { bpm?: number; key?: string; tuning?: string[]; instrument?: string; title?: string; artist?: string };
      const notes = Array.isArray(t.notes) ? t.notes : [];
      const lastEnd = notes.reduce((m, n) => Math.max(m, Number(n.timestamp || 0) + Number((n as { duration?: number }).duration || 0)), 0);
      const instrumentName = typeof t.instrument === 'string' ? t.instrument : 'guitar';
      const cfg = INSTRUMENT_CONFIGS[instrumentName as FrettedInstrument] ?? INSTRUMENT_CONFIGS.guitar;
      const songId = `song_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
      db.createSong({
        id: songId,
        userId: user.id,
        title: (t.title || 'Tablatura importada').replace(/\s*\((guitar|bass|ukulele|[a-z_]+)\)\s*$/i, ''),
        artist: t.artist || 'Importada',
        durationSeconds: Math.ceil(lastEnd),
        bpm: Number(t.bpm) > 0 ? Number(t.bpm) : 120,
        songKey: t.key || 'C',
        tuning: Array.isArray(t.tuning) && t.tuning.length ? t.tuning : [...cfg!.defaultTuningNotes],
        instrument: instrumentName,
        status: 'ready',
        tabId: tab.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      } as SongRecord);
      tab.songId = songId;
    }
    const saved = db.saveTab(tab);
    return sendJson(res, 200, saved);
  }

  // --- PRÁTICA E PROGRESSO ---
  const actorOwnerId = user?.id || visitorId;
  if (pathname === '/api/practice' && method === 'POST') {
    if (demoOverBudget(db, user, Buffer.byteLength(JSON.stringify(body ?? {})))) return sendJson(res, 413, DEMO_BUDGET_MSG);
    if (user && isDemoUser(user) && db.listPractice(user.id).length >= DEMO_MAX_PRACTICE) {
      return sendJson(res, 403, { error: 'A conta demo chegou ao limite de registros de prática.', reasonCode: 'DEMO_LIMIT' });
    }
    // Antes: acurácia ausente virava 100% (valor inventado). Agora é obrigatória e limitada a 0..100.
    const { songId, score, accuracy, maxCombo } = sanitizePractice(body);
    const practice = db.recordPractice({
      id: `prc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      userId: actorOwnerId,
      songId,
      score,
      accuracy,
      maxCombo,
      createdAt: new Date().toISOString(),
    });
    return sendJson(res, 201, practice);
  }

  if (pathname === '/api/practice' && method === 'GET') {
    const history = db.listPractice(actorOwnerId);
    return sendJson(res, 200, history);
  }

  // --- SETLISTS & REPERTÓRIO DE BANDA ---
  if (pathname === '/api/setlists' && method === 'GET') {
    const setlists = db.listSetlists(actorOwnerId);
    return sendJson(res, 200, setlists);
  }

  if (pathname.startsWith('/api/setlists/') && method === 'GET') {
    const id = pathname.replace('/api/setlists/', '');
    const setlist = db.getSetlist(id);
    if (!setlist) {
      return sendJson(res, 404, { error: 'Setlist não encontrado.' });
    }
    const isAdmin = user?.role === 'admin' || user?.role === 'owner';
    if (setlist.userId !== actorOwnerId && setlist.userId !== 'system' && !isAdmin) {
      return sendJson(res, 403, { error: 'Acesso não autorizado a este setlist.' });
    }
    return sendJson(res, 200, setlist);
  }

  if (pathname === '/api/setlists' && method === 'POST') {
    if (user && isDemoUser(user) && db.listSetlists(user.id).length >= DEMO_MAX_SETLISTS) {
      return sendJson(res, 403, { error: `A conta demo chegou ao limite de ${DEMO_MAX_SETLISTS} repertórios. Apague algum para criar outro.`, reasonCode: 'DEMO_LIMIT' });
    }
    const { name, description, items } = body;
    if (demoOverBudget(db, user, Buffer.byteLength(JSON.stringify(body ?? {})))) return sendJson(res, 413, DEMO_BUDGET_MSG);
    if (!name || typeof name !== 'string') {
      return sendJson(res, 400, { error: 'O nome do setlist é obrigatório.' });
    }
    const now = new Date().toISOString();
    const safe = sanitizeSetlistUpdate({ name, description, items: items || [] });
    const newSetlist = db.createSetlist({
      id: `set_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      userId: actorOwnerId,
      name: safe.name ?? name.trim(),
      description: safe.description,
      items: (safe.items ?? []) as never,
      createdAt: now,
      updatedAt: now,
    });
    return sendJson(res, 201, newSetlist);
  }

  if (pathname.startsWith('/api/setlists/') && method === 'PUT') {
    const id = pathname.replace('/api/setlists/', '');
    if (demoOverBudget(db, user, Buffer.byteLength(JSON.stringify(body ?? {})), Buffer.byteLength(JSON.stringify(db.getSetlist(id) ?? {})))) return sendJson(res, 413, DEMO_BUDGET_MSG);
    const isAdmin = user?.role === 'admin' || user?.role === 'owner';
    // Só campos editáveis (antes: o corpo inteiro era mesclado, inclusive userId)
    const updated = db.updateSetlist(id, sanitizeSetlistUpdate(body) as Partial<SetlistRecord>, isAdmin ? 'admin' : actorOwnerId);
    if (!updated) {
      return sendJson(res, 404, { error: 'Setlist não encontrado ou acesso não autorizado.' });
    }
    return sendJson(res, 200, updated);
  }

  if (pathname.startsWith('/api/setlists/') && method === 'DELETE') {
    const id = pathname.replace('/api/setlists/', '');
    const isAdmin = user?.role === 'admin' || user?.role === 'owner';
    const deleted = db.deleteSetlist(id, isAdmin ? 'admin' : actorOwnerId);
    if (!deleted) {
      return sendJson(res, 404, { error: 'Setlist não encontrado ou acesso não autorizado.' });
    }
    return sendJson(res, 200, { success: true });
  }

  // --- ADMINISTRAÇÃO E ACESSO ILIMITADO (FASE ADMIN) ---
  if (pathname === '/api/admin/metrics' && method === 'GET') {
    if (!user || (user.role !== 'admin' && user.role !== 'owner')) {
      return sendJson(res, 403, { error: 'Acesso restrito a administradores autorizados.' });
    }
    return sendJson(res, 200, {
      totalUsers: db.countUsers ? db.countUsers() : 1,
      totalSongs: db.listSongs({}).total,
      totalSetlists: db.countAllSetlists(), // V-10: antes contava só os setlists do próprio admin
      uptimeSeconds: Math.round(process.uptime()),
      systemState: 'SOVEREIGN_OPERATIONAL',
      timestamp: new Date().toISOString(),
    });
  }

  if (pathname === '/api/admin/bootstrap' && method === 'POST') {
    const configuredSecret = process.env.ONTABS_ADMIN_SECRET;
    // RT-10 (Red Team D008): o mesmo mínimo de 16 caracteres do caminho M2M (antes aceitava segredo de 3)
    if (!configuredSecret || configuredSecret.trim().length < 16) {
      return sendJson(res, 503, {
        error: 'Endpoint de bootstrap administrativo desabilitado. Configure ONTABS_ADMIN_SECRET (16+ caracteres) no ambiente.',
      });
    }

    // A2 (auditoria): a chave era o X-Visitor-Id (controlado pelo cliente) — agora o IP de origem
    if (!checkEndpointRateLimit(`bootstrap:${clientKey(req)}`, 10, 60 * 60_000)) {
      return sendJson(res, 429, { error: 'Muitas tentativas de bootstrap. Aguarde.' });
    }
    const adminKey = req.headers['x-ontabs-admin-key'];
    if (!timingSafeSecretEqual(adminKey, configuredSecret)) {
      return sendJson(res, 401, { error: 'Chave de segurança de bootstrap administrativo inválida.' });
    }

    const { email, role } = body;
    if (!email || !role || (role !== 'admin' && role !== 'owner' && role !== 'user')) {
      return sendJson(res, 400, { error: 'Parâmetros "email" e "role" (admin|owner|user) são obrigatórios.' });
    }

    const targetUser = db.findUserByEmail(email);
    if (!targetUser) {
      return sendJson(res, 404, { error: 'Usuário não encontrado para bootstrap.' });
    }
    if (isDemoUser(targetUser) && role !== 'user') {
      return sendJson(res, 403, { error: 'A conta de demonstração nunca recebe privilégios.', reasonCode: 'DEMO_RESTRICTED' });
    }

    if (targetUser.role === 'owner' && role !== 'owner' && db.countUsersWithRole('owner') <= 1) {
      return sendJson(res, 409, { error: 'Não é possível remover o último owner.' });
    }
    const previousRole = targetUser.role ?? 'user';
    const updated = db.updateUser(targetUser.id, { role });
    db.appendAudit({ action: 'ADMIN_BOOTSTRAP', actorId: 'system:ONTABS_ADMIN_SECRET', targetId: targetUser.id, details: { from: previousRole, to: role }, ip: clientKey(req) });
    return sendJson(res, 200, {
      success: true,
      user: {
        id: updated?.id,
        email: updated?.email,
        role: updated?.role,
      },
    });
  }

  if (pathname.startsWith('/api/admin/users/') && pathname.endsWith('/role') && method === 'POST') {
    if (!user || (user.role !== 'admin' && user.role !== 'owner')) {
      return sendJson(res, 403, { error: 'Operação permitida exclusivamente para administradores.' });
    }
    const targetUserId = pathname.replace('/api/admin/users/', '').replace('/role', '');
    const { role } = body;
    if (!role || (role !== 'admin' && role !== 'owner' && role !== 'user')) {
      return sendJson(res, 400, { error: 'Role inválido. Deve ser admin, owner ou user.' });
    }

    const target = db.findUserById(targetUserId);
    if (!target) {
      return sendJson(res, 404, { error: 'Usuário alvo não encontrado.' });
    }
    if (isDemoUser(target) && role !== 'user') {
      return sendJson(res, 403, { error: 'A conta de demonstração nunca recebe privilégios.', reasonCode: 'DEMO_RESTRICTED' });
    }
    // Antes: qualquer admin podia promover a 'owner' (inclusive a si mesmo) e rebaixar owners.
    // Diretiva 006: regra completa em evaluateRoleChange (último owner, e-mail verificado, step-up).
    const stepUpVerified = typeof body.currentPassword === 'string'
      && checkEndpointRateLimit(`role-stepup:${user.id}`, 10, 15 * 60_000)
      && verifyPassword(body.currentPassword, user.passwordHash, user.salt);
    const decision = evaluateRoleChange(user, target, role as Role, { ownerCount: db.countUsersWithRole('owner'), stepUpVerified });
    if (!decision.allowed) {
      const messages: Record<string, [number, string]> = {
        SELF_CHANGE: [403, 'Seu papel não permite esta alteração de papel.'],
        INSUFFICIENT_ROLE: [403, 'Seu papel não permite esta alteração de papel.'],
        LAST_OWNER: [409, 'Não é possível remover o último owner.'],
        EMAIL_NOT_VERIFIED: [409, 'O usuário alvo precisa verificar o e-mail antes de receber privilégios.'],
        STEP_UP_REQUIRED: [401, 'Confirme sua senha atual (currentPassword) para alterar papéis de owner.'],
      };
      const [status, error] = messages[decision.reason];
      return sendJson(res, status, { error, reasonCode: decision.reason });
    }
    if (decision.noop) {
      return sendJson(res, 200, { success: true, updatedUserId: targetUserId, newRole: role, changed: false });
    }
    const previousRole = target.role ?? 'user';
    const updated = db.updateUser(targetUserId, { role });
    if (!updated) {
      return sendJson(res, 404, { error: 'Usuário alvo não encontrado.' });
    }
    if (previousRole !== role) {
      // Rebaixar encerra as sessões do alvo (privilégio não sobrevive em tokens já emitidos)
      const revoked = role === 'user' || (previousRole === 'owner' && role === 'admin') ? db.revokeSessionsForUser(targetUserId) : 0;
      db.appendAudit({ action: 'ROLE_CHANGE', actorId: user.id, targetId: targetUserId, details: { from: previousRole, to: role, stepUp: decision.requiresStepUp, sessionsRevoked: revoked }, ip: clientKey(req) });
    }

    return sendJson(res, 200, { success: true, updatedUserId: targetUserId, newRole: role, changed: true });
  }

  if (pathname === '/api/admin/audit' && method === 'GET') {
    if (!user || user.role !== 'owner') {
      return sendJson(res, 403, { error: 'Trilha de auditoria restrita a owners.' });
    }
    return sendJson(res, 200, { entries: db.listAudit(200), chainBrokenAtSeq: db.verifyAuditChain() });
  }

  // Rota não encontrada
  return sendJson(res, 404, { error: 'Endpoint não encontrado.', path: pathname });
}
