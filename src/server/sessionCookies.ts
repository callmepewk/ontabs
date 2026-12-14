// src/server/sessionCookies.ts
// RT-06 (Diretiva 008): a sessão vive SOMENTE num cookie HttpOnly. O JavaScript da página nunca vê o
// segredo da sessão (antes: token devolvido no corpo do login e guardado no localStorage, legível por
// qualquer XSS). Requisições que alteram estado exigem o token anti-CSRF da própria sessão no cabeçalho
// X-CSRF-Token (o valor fica num cookie legível pela página, mas o servidor compara com o hash gravado na
// sessão — um site de terceiros não consegue ler esse cookie nem enviar o cabeçalho).

import http from 'node:http';
import crypto from 'node:crypto';

export const SESSION_COOKIE = 'ontabs_session';
export const CSRF_COOKIE = 'ontabs_csrf';
export const CSRF_HEADER = 'x-csrf-token';

/** Sessão expira após 7 dias sem uso; renovada no uso (no máximo 1x por hora); teto absoluto de 30 dias. */
export const SESSION_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_RENEW_INTERVAL_MS = 60 * 60 * 1000;

export function parseCookies(header: string | string[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = Array.isArray(header) ? header.join(';') : header || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const name = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (!name || name in out) continue; // o primeiro vence (não deixa um cookie duplicado sobrescrever)
    try { out[name] = decodeURIComponent(value); } catch { out[name] = value; }
  }
  return out;
}

export function sessionTokenFrom(req: http.IncomingMessage): string | null {
  const v = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  return v && /^[a-f0-9]{64}$/.test(v) ? v : null;
}

/** Só confia em X-Forwarded-Proto quando a conexão vem de um proxy listado (o cloudflared local). */
export function isHttpsRequest(req: http.IncomingMessage, env: NodeJS.ProcessEnv = process.env): boolean {
  const norm = (a: string) => a.trim().replace(/^::ffff:/, '');
  const remote = norm(String(req.socket?.remoteAddress || ''));
  const trusted = new Set((env.ONTABS_TRUSTED_PROXIES || '').split(',').map(norm).filter(Boolean));
  if (!trusted.has(remote)) return false;
  const proto = req.headers['x-forwarded-proto'];
  const first = (Array.isArray(proto) ? proto[0] : proto || '').split(',')[0].trim().toLowerCase();
  return first === 'https';
}

function cookie(name: string, value: string, maxAgeSec: number, httpOnly: boolean, secure: boolean): string {
  return [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
    'SameSite=Strict',
    httpOnly ? 'HttpOnly' : '',
    secure ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

export function sessionCookies(token: string, csrfToken: string, expiresAtIso: string, secure: boolean): string[] {
  const maxAge = (new Date(expiresAtIso).getTime() - Date.now()) / 1000;
  return [cookie(SESSION_COOKIE, token, maxAge, true, secure), cookie(CSRF_COOKIE, csrfToken, maxAge, false, secure)];
}

export function clearedSessionCookies(secure: boolean): string[] {
  return [cookie(SESSION_COOKIE, '', 0, true, secure), cookie(CSRF_COOKIE, '', 0, false, secure)];
}

export function hashCsrf(csrfToken: string): string {
  return crypto.createHash('sha256').update(`csrf:${csrfToken}`).digest('hex');
}

export function csrfMatches(expectedHash: string | undefined, provided: string | string[] | undefined): boolean {
  if (!expectedHash || typeof provided !== 'string' || !/^[a-f0-9]{64}$/.test(provided)) return false;
  const a = Buffer.from(hashCsrf(provided), 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function isSafeMethod(method: string): boolean {
  return method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
}

/**
 * Defesa adicional ao CSRF: quando o navegador declara Origin numa requisição que altera estado, o host dela
 * precisa ser o mesmo da requisição (ou o ONTABS_ALLOWED_ORIGIN do modo de desenvolvimento).
 * Sem Origin (clientes que não são navegador) a decisão fica com o token anti-CSRF.
 */
export function originAllowed(req: http.IncomingMessage, env: NodeJS.ProcessEnv = process.env): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (origin === 'null') return false;
  let originHost: string;
  try { originHost = new URL(origin).host.toLowerCase(); } catch { return false; }
  const host = String(req.headers.host || '').toLowerCase();
  if (host && originHost === host) return true;
  const allowed = env.ONTABS_ALLOWED_ORIGIN || 'http://localhost:5173';
  try { return new URL(allowed).host.toLowerCase() === originHost; } catch { return false; }
}
