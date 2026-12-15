// src/server/db.ts
// Motor de Persistência Independente do Ontabs
// Transacional, atômico e durável em disco (data/ontabs-store.json) com isolamento multiusuário.

import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { UserAccessRecord } from './accessStateMachine';

export interface UserRecord extends UserAccessRecord {
  /** Diretiva 006: privilégios dependentes (admin/owner) só após verificação de e-mail. */
  emailVerifiedAt?: string;
  /** Diretiva 011: conta de QA pública (demo@ontabs.local). Nunca recebe privilégio; ver demoAccount.ts. */
  isDemo?: boolean;
  passwordHash: string;
  salt: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionRecord {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  /** RT-06: hash do token anti-CSRF da sessão; sessão sem ele (anterior ao cookie HttpOnly) não vale mais. */
  csrfHash?: string;
  lastRenewedAt?: string;
}

export interface VisitorUsageRecord {
  visitorId: string;
  consumedAt: string;
}

export interface SongRecord {
  id: string;
  userId: string;
  title: string;
  artist: string;
  album?: string;
  releaseYear?: number;
  isrc?: string;
  durationSeconds: number;
  bpm: number;
  songKey: string;
  key?: string;
  tuning: string[];
  instrument: string;
  status: 'pending' | 'processing' | 'ready' | 'error';
  audioUrl?: string;
  coverUrl?: string;
  tabId?: string;
  officialReferenceUrl?: string;
  officialPlaybackUrl?: string;
  canonicalArrangementId?: string;
  difficulty?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TabNoteRecord {
  timestamp: number;
  stringNumber: number;
  fret: number;
  duration?: number;
  finger?: number;
}

export interface TabRecord {
  id: string;
  songId: string;
  userId: string;
  title: string;
  artist: string;
  instrument: string;
  tuning: string[];
  bpm: number;
  durationSeconds: number;
  difficulty: string;
  sections: { id: string; name: string; startTime: number; endTime: number }[];
  notes: TabNoteRecord[];
  chords?: any[];
  /** D011: como a tab convertida foi obtida (limites da transcrição) */
  analysis?: { method: string; polyphonicSegments: number; chordsFromAudio: number; bpmEstimated: boolean; keyEstimated: boolean };
  rhythm?: any;
  createdAt: string;
  updatedAt: string;
}

export interface PracticeRecord {
  id: string;
  userId: string;
  songId: string;
  score: number;
  accuracy: number;
  maxCombo: number;
  createdAt: string;
}

export interface SetlistRecord {
  id: string;
  userId: string;
  name: string;
  description?: string;
  items: {
    id: string;
    songId: string;
    title: string;
    artist: string;
    targetInstrument: string;
    tuning: string;
    bpm: number;
    targetBpm: number;
    key: string;
    stageNotes?: string;
    cueInSeconds?: number;
  }[];
  createdAt: string;
  updatedAt: string;
}

/** Entrada da trilha de auditoria: append-only, encadeada por hash (adulteração é detectável). */
export interface AuditRecord {
  seq: number;
  at: string;
  action: 'ROLE_CHANGE' | 'ADMIN_BOOTSTRAP' | 'ACCOUNT_DELETED' | 'EMAIL_VERIFIED' | 'OWNER_GRANTED_BY_ENV' | 'SESSIONS_REVOKED' | 'ACCOUNT_SUSPENDED' | 'DEMO_LOGIN' | 'DEMO_RESET';
  actorId: string;
  targetId: string;
  details: Record<string, string | number | boolean | null>;
  ip: string;
  prevHash: string;
  hash: string;
}

export interface EmailVerificationRecord {
  userId: string;
  tokenHash: string;
  expiresAt: string;
}

export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60_000;
export const IDEMPOTENCY_MAX_PER_USER = 50;

export interface IdempotencyRecord {
  key: string;
  userId: string;
  payloadHash: string;
  responseData: any;
  createdAt: string;
}

export interface DatabaseSchema {
  version: number;
  users: UserRecord[];
  sessions: SessionRecord[];
  visitorUsage: VisitorUsageRecord[];
  songs: SongRecord[];
  tablatures: TabRecord[];
  practiceSessions: PracticeRecord[];
  setlists?: SetlistRecord[];
  idempotencyRecords?: IdempotencyRecord[];
  auditLog?: AuditRecord[];
  emailVerifications?: EmailVerificationRecord[];
}

/** Tokens de sessão e de verificação são guardados como SHA-256 (um vazamento do arquivo não vaza sessões). */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// ONTABS_DB_PATH: usado pelos workflows de verificação e pela validação nativa para rodar contra um banco
// TEMPORÁRIO (antes, os testes de ponta a ponta criavam contas e músicas no banco real do usuário).
// Diretiva 008 (§6, efeitos colaterais dos testes): dentro do Vitest, sem ONTABS_DB_PATH, o banco padrão é um arquivo
// temporário — nenhum teste abre o data/ontabs-store.json real (antes, num checkout limpo um teste o criava).
const DEFAULT_DB_PATH = process.env.ONTABS_DB_PATH
  ? path.resolve(process.env.ONTABS_DB_PATH)
  : process.env.VITEST
    ? path.join(os.tmpdir(), `ontabs-vitest-${process.pid}-store.json`)
    : path.resolve(process.cwd(), 'data', 'ontabs-store.json');

export class Database {
  private filePath: string;
  private data: DatabaseSchema;

  constructor(filePath = DEFAULT_DB_PATH) {
    this.filePath = filePath;
    this.data = {
      version: 1,
      users: [],
      sessions: [],
      visitorUsage: [],
      songs: [],
      tablatures: [],
      practiceSessions: [],
      idempotencyRecords: [],
    };
    this.init();
  }

  private init(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        this.data = JSON.parse(raw);
        if (!this.data.idempotencyRecords) {
          this.data.idempotencyRecords = [];
        }
        if (this.data.sessions && !Array.isArray(this.data.sessions)) {
          this.data.sessions = Object.values(this.data.sessions);
        } else if (!this.data.sessions) {
          this.data.sessions = [];
        }
      } catch (err) {
        console.error('Erro ao ler banco de dados. Salvando backup .corrupt antes de restaurar.', err);
        try {
          fs.copyFileSync(this.filePath, `${this.filePath}.corrupt.${Date.now()}`);
        } catch {
          // Best-effort backup
        }
        this.save();
      }
    } else {
      this.seedDefaultData();
      this.save();
    }
  }

  private seedDefaultData(): void {
    const now = new Date().toISOString();
    // Músicas de demonstração de alta fidelidade
    const demoSong: SongRecord = {
      id: 'song_demo_canon_rock',
      userId: 'system',
      title: 'Canon Rock Theme',
      artist: 'JerryC / Pachelbel',
      durationSeconds: 120,
      bpm: 130,
      songKey: 'D',
      tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      instrument: 'guitar',
      status: 'ready',
      tabId: 'tab_demo_canon_rock',
      createdAt: now,
      updatedAt: now,
    };

    const demoTab: TabRecord = {
      id: 'tab_demo_canon_rock',
      songId: 'song_demo_canon_rock',
      userId: 'system',
      title: 'Canon Rock - Lead Guitar',
      artist: 'JerryC',
      durationSeconds: 120,
      instrument: 'guitar',
      tuning: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      bpm: 130,
      difficulty: 'medium',
      sections: [
        { id: 'sec_intro', name: 'Intro', startTime: 0, endTime: 15 },
        { id: 'sec_verse', name: 'Tema Principal', startTime: 15, endTime: 45 },
      ],
      notes: [
        { timestamp: 0.5, stringNumber: 3, fret: 7, duration: 0.5 }, // D4
        { timestamp: 1.0, stringNumber: 2, fret: 7, duration: 0.5 }, // F#4
        { timestamp: 1.5, stringNumber: 1, fret: 5, duration: 0.5 }, // A4
        { timestamp: 2.0, stringNumber: 1, fret: 7, duration: 0.5 }, // B4
        { timestamp: 2.5, stringNumber: 1, fret: 9, duration: 0.5 }, // C#5
        { timestamp: 3.0, stringNumber: 1, fret: 10, duration: 1.0 }, // D5
      ],
      createdAt: now,
      updatedAt: now,
    };

    this.data.songs.push(demoSong);
    this.data.tablatures.push(demoTab);
  }

  private writeQueue: Promise<void> = Promise.resolve();

  public save(): void {
    const randomSuffix = Math.random().toString(36).substring(2, 8);
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.${randomSuffix}.tmp`;
    const payload = JSON.stringify(this.data, null, 2);
    try {
      fs.writeFileSync(tmpPath, payload, 'utf8');
      let retries = 5;
      while (retries > 0) {
        try {
          fs.renameSync(tmpPath, this.filePath);
          return;
        } catch (renameErr: any) {
          if ((renameErr.code === 'EPERM' || renameErr.code === 'EBUSY') && retries > 1) {
            retries--;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15);
          } else {
            throw renameErr;
          }
        }
      }
    } catch (err) {
      if (fs.existsSync(tmpPath)) {
        try { fs.unlinkSync(tmpPath); } catch { /* ignore cleanup error */ }
      }
      throw err;
    }
  }

  public async saveAsync(): Promise<void> {
    const saveOperation = async () => {
      const randomSuffix = Math.random().toString(36).substring(2, 8);
      const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.${randomSuffix}.tmp`;
      const payload = JSON.stringify(this.data, null, 2);
      try {
        await fs.promises.writeFile(tmpPath, payload, 'utf8');
        let retries = 5;
        while (retries > 0) {
          try {
            await fs.promises.rename(tmpPath, this.filePath);
            return;
          } catch (renameErr: any) {
            if ((renameErr.code === 'EPERM' || renameErr.code === 'EBUSY') && retries > 1) {
              retries--;
              await new Promise((resolve) => setTimeout(resolve, 20));
            } else {
              throw renameErr;
            }
          }
        }
      } catch (err) {
        if (fs.existsSync(tmpPath)) {
          try { await fs.promises.unlink(tmpPath); } catch { /* ignore cleanup error */ }
        }
        throw err;
      }
    };

    this.writeQueue = this.writeQueue.then(saveOperation, saveOperation);
    return this.writeQueue;
  }

  // --- Usuários & Sessões ---
  public countUsersWithRole(role: string): number {
    return this.data.users.filter((u) => u.role === role).length;
  }

  public hasAnyUserWithRole(role: string): boolean {
    return (this.data.users ?? []).some((u) => u.role === role);
  }

  public findUserByEmail(email: string): UserRecord | null {
    return this.data.users.find((u) => u.email.toLowerCase() === email.toLowerCase()) || null;
  }

  public findUserById(id: string): UserRecord | null {
    return this.data.users.find((u) => u.id === id) || null;
  }

  public countUsers(): number {
    return this.data.users.length;
  }

  public createUser(user: UserRecord): UserRecord {
    this.data.users.push(user);
    this.save();
    return user;
  }

  public updateUser(id: string, updates: Partial<UserRecord>): UserRecord | null {
    const index = this.data.users.findIndex((u) => u.id === id);
    if (index === -1) return null;
    this.data.users[index] = {
      ...this.data.users[index],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.save();
    return this.data.users[index];
  }

  public createSession(session: SessionRecord): void {
    if (!Array.isArray(this.data.sessions)) {
      this.data.sessions = this.data.sessions ? Object.values(this.data.sessions) : [];
    }
    this.data.sessions.push({ ...session, token: hashToken(session.token) });
    this.save();
  }

  public findSession(token: string): SessionRecord | null {
    if (!Array.isArray(this.data.sessions)) {
      this.data.sessions = this.data.sessions ? Object.values(this.data.sessions) : [];
    }
    const h = hashToken(token);
    // RT-06: só sessões gravadas por hash E com token anti-CSRF (criadas depois da migração para cookie
    // HttpOnly). Antes aceitava também token em texto puro e sessões antigas emitidas para o localStorage.
    const sess = this.data.sessions.find((s) => s.token === h);
    if (!sess || !sess.csrfHash) return null;
    if (new Date(sess.expiresAt).getTime() < Date.now()) {
      this.deleteSession(token);
      return null;
    }
    return sess;
  }

  public updateSession(token: string, patch: Partial<Pick<SessionRecord, 'expiresAt' | 'lastRenewedAt'>>): void {
    const h = hashToken(token);
    const sess = this.data.sessions.find((s) => s.token === h);
    if (!sess) return;
    Object.assign(sess, patch);
    this.save();
  }

  /** D011: teto da conta demo pública (tabs, inclusive as sem música) */
  /** Red Team D011 R4-01: bytes que uma conta ocupa no banco (músicas, tabs, repertórios, prática, idempotência). */
  public footprintBytes(userId: string): number {
    const mine = <T extends { userId?: string }>(arr: T[] | undefined) => (arr ?? []).filter((x) => x.userId === userId);
    return Buffer.byteLength(JSON.stringify([
      mine(this.data.songs), mine(this.data.tablatures), mine(this.data.setlists),
      mine(this.data.practiceSessions), mine(this.data.idempotencyRecords),
    ]));
  }

  public countNotesByUser(userId: string): number {
    return this.data.tablatures.reduce((n, t) => n + (t.userId === userId && Array.isArray(t.notes) ? t.notes.length : 0), 0);
  }

  public countTabsByUser(userId: string): number {
    return this.data.tablatures.filter((t) => t.userId === userId).length;
  }

  public countSongsByUser(userId: string): number {
    return this.data.songs.reduce((n, s) => n + (s.userId === userId ? 1 : 0), 0);
  }

  public deleteSession(token: string): void {
    if (!Array.isArray(this.data.sessions)) {
      this.data.sessions = this.data.sessions ? Object.values(this.data.sessions) : [];
    }
    const h = hashToken(token);
    this.data.sessions = this.data.sessions.filter((s) => s.token !== token && s.token !== h);
    this.save();
  }

  // --- Uso Gratuito do Visitante ---
  public hasVisitorConsumedFreeUse(visitorId: string): boolean {
    return this.data.visitorUsage.some((v) => v.visitorId === visitorId);
  }

  public markVisitorFreeUseConsumed(visitorId: string): void {
    if (!this.hasVisitorConsumedFreeUse(visitorId)) {
      this.data.visitorUsage.push({
        visitorId,
        consumedAt: new Date().toISOString(),
      });
      this.save();
    }
  }

  // --- Músicas ---
  public listSongs(options: {
    userId?: string;
    search?: string;
    instrument?: string;
    page?: number;
    pageSize?: number;
    /** Predicado de visibilidade aplicado ANTES da paginação (política de publicação). */
    visible?: (s: SongRecord) => boolean;
  }): { items: SongRecord[]; total: number; page: number; pageSize: number; totalPages: number } {
    let items = [...this.data.songs];
    if (options.visible) items = items.filter(options.visible);

    // Se especificado userId, inclui músicas públicas do sistema e do usuário
    if (options.userId) {
      items = items.filter((s) => s.userId === 'system' || s.userId === options.userId);
    }

    if (options.search) {
      const q = options.search.toLowerCase();
      items = items.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.artist.toLowerCase().includes(q) ||
          (s.songKey && s.songKey.toLowerCase() === q) ||
          (s.songKey && s.songKey.toLowerCase().includes(q))
      );
    }

    if (options.instrument) {
      items = items.filter((s) => s.instrument === options.instrument);
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const total = items.length;
    const page = Math.max(1, options.page || 1);
    const pageSize = Math.max(1, options.pageSize || 10);
    const totalPages = Math.ceil(total / pageSize) || 1;
    const paginated = items
      .slice((page - 1) * pageSize, page * pageSize)
      .map((s) => ({ ...s, key: s.songKey || s.key }));

    return {
      items: paginated,
      total,
      page,
      pageSize,
      totalPages,
    };
  }

  public getSong(id: string): SongRecord | null {
    const s = this.data.songs.find((item) => item.id === id);
    if (!s) return null;
    return { ...s, key: s.songKey || s.key };
  }

  public createSong(song: SongRecord): SongRecord {
    this.data.songs.push(song);
    this.save();
    return song;
  }

  /**
   * V-07 (verificação separada): músicas e tabs criadas como visitante passam para a conta no cadastro/login.
   * Antes ficavam com o dono "vis_*": sumiam da biblioteca, davam 403 e escapavam da exclusão de conta.
   */
  /**
   * V-07 + RT-01 (Red Team D008): move para a conta no máximo `maxSongs` músicas do visitante (as mais antigas
   * primeiro) e as tablaturas delas. O que passar do limite continua do visitante — nada é apagado.
   */
  public reassignVisitorContent(visitorId: string, userId: string, maxSongs = Number.POSITIVE_INFINITY): { songs: number; tablatures: number; keptWithVisitor: number } {
    if (!visitorId.startsWith('vis_') || !userId || visitorId === userId) return { songs: 0, tablatures: 0, keptWithVisitor: 0 };
    const candidates = this.data.songs
      .filter((s) => s.userId === visitorId)
      .sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')));
    const moving = candidates.slice(0, Math.max(0, Math.floor(maxSongs)));
    const movedIds = new Set(moving.map((s) => s.id));
    for (const s of moving) s.userId = userId;
    let tablatures = 0;
    for (const t of this.data.tablatures) if (t.userId === visitorId && t.songId && movedIds.has(t.songId)) { t.userId = userId; tablatures++; }
    if (moving.length || tablatures) this.save();
    return { songs: moving.length, tablatures, keptWithVisitor: candidates.length - moving.length };
  }

  public countAllSetlists(): number {
    return (this.data.setlists ?? []).length;
  }

  public deleteSong(id: string, userId: string): boolean {
    const prevLen = this.data.songs.length;
    this.data.songs = this.data.songs.filter((s) => !(s.id === id && (s.userId === userId || userId === 'admin')));
    const deleted = this.data.songs.length < prevLen;
    if (deleted) {
      this.data.tablatures = this.data.tablatures.filter((t) => t.songId !== id);
      this.save();
    }
    return deleted;
  }

  // --- Tablaturas ---
  public getTab(id: string): TabRecord | null {
    return this.data.tablatures.find((t) => t.id === id) || null;
  }

  public getTabBySongId(songId: string): TabRecord | null {
    return this.data.tablatures.find((t) => t.songId === songId) || null;
  }

  public saveTab(tab: TabRecord): TabRecord {
    const idx = this.data.tablatures.findIndex((t) => t.id === tab.id);
    if (idx >= 0) {
      this.data.tablatures[idx] = { ...tab, updatedAt: new Date().toISOString() };
    } else {
      this.data.tablatures.push(tab);
    }
    this.save();
    return tab;
  }

  // --- Prática & Scores ---
  public recordPractice(practice: PracticeRecord): PracticeRecord {
    this.data.practiceSessions.push(practice);
    this.save();
    return practice;
  }

  public listPractice(userId: string): PracticeRecord[] {
    return this.data.practiceSessions.filter((p) => p.userId === userId);
  }

  // --- Setlists & Ensaio de Banda ---
  public listSetlists(userId: string): SetlistRecord[] {
    const list = this.data.setlists || [];
    return list.filter((s) => s.userId === userId || s.userId === 'system');
  }

  public getSetlist(id: string): SetlistRecord | null {
    const list = this.data.setlists || [];
    return list.find((s) => s.id === id) || null;
  }

  public createSetlist(setlist: SetlistRecord): SetlistRecord {
    if (!this.data.setlists) this.data.setlists = [];
    this.data.setlists.push(setlist);
    this.save();
    return setlist;
  }

  public updateSetlist(id: string, updates: Partial<SetlistRecord>, userId: string): SetlistRecord | null {
    if (!this.data.setlists) return null;
    const idx = this.data.setlists.findIndex((s) => s.id === id && (s.userId === userId || userId === 'admin'));
    if (idx === -1) return null;
    this.data.setlists[idx] = {
      ...this.data.setlists[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.save();
    return this.data.setlists[idx];
  }

  public deleteSetlist(id: string, userId: string): boolean {
    if (!this.data.setlists) return false;
    const prev = this.data.setlists.length;
    this.data.setlists = this.data.setlists.filter((s) => !(s.id === id && (s.userId === userId || userId === 'admin')));
    const deleted = this.data.setlists.length < prev;
    if (deleted) this.save();
    return deleted;
  }

  // --- Idempotência de Operações ---
  public getIdempotencyRecord(key: string, userId: string): IdempotencyRecord | null {
    if (!this.data.idempotencyRecords) return null;
    return this.data.idempotencyRecords.find((r) => r.key === key && r.userId === userId) || null;
  }

  public saveIdempotencyRecord(record: IdempotencyRecord): void {
    if (!this.data.idempotencyRecords) {
      this.data.idempotencyRecords = [];
    }
    const idx = this.data.idempotencyRecords.findIndex((r) => r.key === record.key && r.userId === record.userId);
    if (idx >= 0) {
      this.data.idempotencyRecords[idx] = record;
    } else {
      this.data.idempotencyRecords.push(record);
    }
    // Red Team D011 R4-02: registros de idempotência guardavam a resposta inteira para sempre. Agora valem 24 h e
    // cada conta guarda no máximo os 50 mais recentes (repetir a mesma requisição depois disso refaz a operação)
    const cutoff = Date.now() - IDEMPOTENCY_TTL_MS;
    const perUser = new Map<string, number>();
    this.data.idempotencyRecords = this.data.idempotencyRecords
      .filter((r) => { const t = Date.parse(r.createdAt); return !Number.isFinite(t) || t >= cutoff; })
      .reverse()
      .filter((r) => { const n = (perUser.get(r.userId) ?? 0) + 1; perUser.set(r.userId, n); return n <= IDEMPOTENCY_MAX_PER_USER; })
      .reverse();
    this.save();
  }

  // ── Trilha de auditoria (Diretiva 006 §3/§4) ─────────────────────────────
  public appendAudit(entry: Omit<AuditRecord, 'seq' | 'at' | 'prevHash' | 'hash'>): AuditRecord {
    if (!this.data.auditLog) this.data.auditLog = [];
    const prev = this.data.auditLog[this.data.auditLog.length - 1];
    const base = { seq: (prev?.seq ?? 0) + 1, at: new Date().toISOString(), ...entry, prevHash: prev?.hash ?? 'GENESIS' };
    const hash = crypto.createHash('sha256').update(JSON.stringify(base)).digest('hex');
    const rec: AuditRecord = { ...base, hash };
    this.data.auditLog.push(rec);
    this.save();
    return rec;
  }

  public listAudit(limit = 200): AuditRecord[] {
    return (this.data.auditLog ?? []).slice(-limit);
  }

  /** Recalcula a cadeia; retorna o seq da primeira entrada adulterada ou null se íntegra. */
  public verifyAuditChain(): number | null {
    let prevHash = 'GENESIS';
    for (const r of this.data.auditLog ?? []) {
      const { hash, ...base } = r;
      if (base.prevHash !== prevHash) return r.seq;
      const calc = crypto.createHash('sha256').update(JSON.stringify(base)).digest('hex');
      if (calc !== hash) return r.seq;
      prevHash = hash;
    }
    return null;
  }

  // ── Sessões ───────────────────────────────────────────────────────────────
  public revokeSessionsForUser(userId: string): number {
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((s) => s.userId !== userId);
    const n = before - this.data.sessions.length;
    if (n) this.save();
    return n;
  }

  // ── Verificação de e-mail ─────────────────────────────────────────────────
  public createEmailVerification(userId: string, ttlMs = 24 * 60 * 60 * 1000): string {
    if (!this.data.emailVerifications) this.data.emailVerifications = [];
    const token = crypto.randomBytes(32).toString('hex');
    this.data.emailVerifications = this.data.emailVerifications.filter((v) => v.userId !== userId);
    this.data.emailVerifications.push({ userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlMs).toISOString() });
    this.save();
    return token;
  }

  /** Consome o token (uso único). Retorna o userId ou null se inválido/expirado. */
  public consumeEmailVerification(token: string): string | null {
    const h = hashToken(token);
    const list = this.data.emailVerifications ?? [];
    const rec = list.find((v) => v.tokenHash === h);
    if (!rec) return null;
    this.data.emailVerifications = list.filter((v) => v !== rec);
    this.save();
    if (new Date(rec.expiresAt).getTime() < Date.now()) return null;
    return rec.userId;
  }

  // ── LGPD: exportação e exclusão ───────────────────────────────────────────
  public exportUserData(userId: string): Record<string, unknown> {
    const u = this.findUserById(userId);
    if (!u) return {};
    const { passwordHash: _p, salt: _s, ...profile } = u as UserRecord & Record<string, unknown>;
    void _p; void _s;
    return {
      profile,
      songs: this.data.songs.filter((s) => s.userId === userId),
      tablatures: this.data.tablatures.filter((t) => t.userId === userId),
      setlists: (this.data.setlists ?? []).filter((s) => s.userId === userId),
      practiceSessions: this.data.practiceSessions.filter((p) => p.userId === userId),
      activeSessions: this.data.sessions.filter((s) => s.userId === userId).map((s) => ({ createdAt: s.createdAt, expiresAt: s.expiresAt })),
    };
  }

  /**
   * Exclui a conta e TODOS os registros pessoais associados. Retorna os ids das músicas apagadas
   * (para a camada de rotas apagar os arquivos de mídia correspondentes) e as contagens.
   * A trilha de auditoria NÃO é apagada (registro de operação sensível); ela guarda só ids, sem e-mail.
   */
  public deleteUserCascade(userId: string): { songIds: string[]; counts: Record<string, number> } {
    const songIds = this.data.songs.filter((s) => s.userId === userId).map((s) => s.id);
    const count = <T>(arr: T[] | undefined, pred: (x: T) => boolean) => (arr ?? []).filter(pred).length;
    const counts = {
      users: count(this.data.users, (u) => u.id === userId),
      sessions: count(this.data.sessions, (s) => s.userId === userId),
      songs: songIds.length,
      tablatures: count(this.data.tablatures, (t) => t.userId === userId || songIds.includes(t.songId)),
      setlists: count(this.data.setlists, (s) => s.userId === userId),
      practiceSessions: count(this.data.practiceSessions, (p) => p.userId === userId),
      idempotencyRecords: count(this.data.idempotencyRecords, (r) => r.userId === userId),
      emailVerifications: count(this.data.emailVerifications, (v) => v.userId === userId),
    };
    this.data.users = this.data.users.filter((u) => u.id !== userId);
    this.data.sessions = this.data.sessions.filter((s) => s.userId !== userId);
    this.data.songs = this.data.songs.filter((s) => s.userId !== userId);
    this.data.tablatures = this.data.tablatures.filter((t) => t.userId !== userId && !songIds.includes(t.songId));
    if (this.data.setlists) this.data.setlists = this.data.setlists.filter((s) => s.userId !== userId);
    this.data.practiceSessions = this.data.practiceSessions.filter((p) => p.userId !== userId);
    if (this.data.idempotencyRecords) this.data.idempotencyRecords = this.data.idempotencyRecords.filter((r) => r.userId !== userId);
    if (this.data.emailVerifications) this.data.emailVerifications = this.data.emailVerifications.filter((v) => v.userId !== userId);
    this.save();
    return { songIds, counts };
  }
}

export const db = new Database();
