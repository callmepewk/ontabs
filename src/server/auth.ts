// src/server/auth.ts
// Autenticação Criptográfica Segura do Ontabs
// PBKDF2/scrypt password hashing com sal único e sessões com tokens criptograficamente seguros.

import crypto from 'node:crypto';
import { Database, UserRecord, SessionRecord } from './db';
import { hashCsrf, SESSION_IDLE_TTL_MS, SESSION_ABSOLUTE_TTL_MS, SESSION_RENEW_INTERVAL_MS } from './sessionCookies';

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64);
  return {
    hash: derived.toString('hex'),
    salt,
  };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const hashBuffer = Buffer.from(hash, 'hex');
    return crypto.timingSafeEqual(derived, hashBuffer);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/** Sessão nova: o segredo e o token anti-CSRF só existem em claro aqui (o banco guarda os hashes). */
export function createSessionForUser(db: Database, userId: string): SessionRecord & { csrfToken: string } {
  const token = generateSessionToken();
  const csrfToken = generateSessionToken();
  const now = new Date();
  const session: SessionRecord = {
    token,
    userId,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_IDLE_TTL_MS).toISOString(),
    lastRenewedAt: now.toISOString(),
    csrfHash: hashCsrf(csrfToken),
  };
  db.createSession(session);
  return { ...session, csrfToken };
}

/**
 * Renovação deslizante: estende a expiração em uso (no máximo 1x por hora), sem passar do teto absoluto
 * de 30 dias desde a criação. Devolve a nova expiração quando renovou (para reemitir os cookies).
 */
export function renewSessionIfDue(db: Database, token: string, session: SessionRecord, nowMs = Date.now()): string | null {
  const last = new Date(session.lastRenewedAt || session.createdAt).getTime();
  if (nowMs - last < SESSION_RENEW_INTERVAL_MS) return null;
  const absolute = new Date(session.createdAt).getTime() + SESSION_ABSOLUTE_TTL_MS;
  const next = Math.min(nowMs + SESSION_IDLE_TTL_MS, absolute);
  if (next <= new Date(session.expiresAt).getTime()) return null;
  const expiresAt = new Date(next).toISOString();
  db.updateSession(token, { expiresAt, lastRenewedAt: new Date(nowMs).toISOString() });
  return expiresAt;
}

export function getSessionFromToken(db: Database, token: string): { user: UserRecord; session: SessionRecord } | null {
  if (!token) return null;
  const session = db.findSession(token);
  if (!session) return null;
  const user = db.findUserById(session.userId);
  if (!user) return null;
  return { user, session };
}

