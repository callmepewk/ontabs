// src/server/requestGuards.ts
// Contratos de entrada e regras de autorização do BFF (Diretiva 005 §10).
// Funções puras: validam e normalizam o que o cliente envia, para que nenhum campo
// controlado pelo servidor (dono, papel, proveniência, timestamps) venha do cliente.

export type Role = 'user' | 'admin' | 'owner';

export const LIMITS = {
  maxNotesPerTab: 50_000,
  maxStringField: 300,
  maxSetlistItems: 500,
  maxSections: 2_000,
  minBpm: 20,
  maxBpm: 400,
  maxDurationSeconds: 3 * 60 * 60,
} as const;

export class ValidationError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

const INSTRUMENTS = new Set(['guitar', 'acoustic_guitar', 'electric_guitar', 'nylon_guitar', 'bass', 'ukulele', 'drums', 'saxophone', 'keyboard', 'vocals', 'lead_guitar', 'rhythm_guitar']);

export function boundedString(v: unknown, field: string, fallback?: string): string {
  if (v === undefined || v === null || v === '') {
    if (fallback !== undefined) return fallback;
    throw new ValidationError(`Campo "${field}" é obrigatório.`);
  }
  if (typeof v !== 'string') throw new ValidationError(`Campo "${field}" deve ser texto.`);
  const s = v.trim();
  if (s.length > LIMITS.maxStringField) throw new ValidationError(`Campo "${field}" excede ${LIMITS.maxStringField} caracteres.`);
  return s;
}

export function boundedNumber(v: unknown, field: string, min: number, max: number, fallback?: number): number {
  if ((v === undefined || v === null || v === '') && fallback !== undefined) return fallback;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new ValidationError(`Campo "${field}" deve ser um número entre ${min} e ${max}.`);
  return n;
}

export function validInstrument(v: unknown, fallback = 'guitar'): string {
  if (v === undefined || v === null || v === '') return fallback;
  if (typeof v !== 'string' || !INSTRUMENTS.has(v)) throw new ValidationError('Instrumento não suportado.');
  return v;
}

/** Notas enviadas para conversão: array limitado de objetos com timestamp/midi numéricos. */
export function validateConvertNotes(v: unknown): { timestamp: number; midi: number; duration?: number; clarity?: number }[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new ValidationError('"notes" deve ser uma lista.');
  if (v.length > LIMITS.maxNotesPerTab) throw new ValidationError(`Máximo de ${LIMITS.maxNotesPerTab} notas por conversão.`);
  return v.map((n, i) => {
    if (!n || typeof n !== 'object') throw new ValidationError(`Nota ${i} inválida.`);
    const o = n as Record<string, unknown>;
    const timestamp = boundedNumber(o.timestamp, `notes[${i}].timestamp`, 0, LIMITS.maxDurationSeconds);
    const midi = boundedNumber(o.midi, `notes[${i}].midi`, 0, 127);
    const out: { timestamp: number; midi: number; duration?: number; clarity?: number } = { timestamp, midi: Math.round(midi) };
    if (o.duration !== undefined) out.duration = boundedNumber(o.duration, `notes[${i}].duration`, 0, LIMITS.maxDurationSeconds);
    if (o.clarity !== undefined) out.clarity = boundedNumber(o.clarity, `notes[${i}].clarity`, 0, 1);
    return out;
  });
}

/**
 * Corpo de POST /api/tabs. Remove campos que só o servidor pode definir e valida o formato.
 * `userId`, `createdAt`, `updatedAt`, `provenance` e `verificationStatus` nunca vêm do cliente.
 */
export function sanitizeTabPayload(body: unknown): Record<string, unknown> & { id: string; notes: unknown[]; songId?: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ValidationError('Dados da tablatura incompletos.');
  const b = { ...(body as Record<string, unknown>) };
  const id = boundedString(b.id, 'id');
  if (!/^[A-Za-z0-9_.:-]{3,128}$/.test(id)) throw new ValidationError('Identificador de tablatura inválido.');
  if (!Array.isArray(b.notes)) throw new ValidationError('"notes" deve ser uma lista.');
  if (b.notes.length > LIMITS.maxNotesPerTab) throw new ValidationError(`Máximo de ${LIMITS.maxNotesPerTab} notas por tablatura.`);
  if (b.sections !== undefined && (!Array.isArray(b.sections) || b.sections.length > LIMITS.maxSections)) {
    throw new ValidationError('"sections" inválido.');
  }
  for (const f of ['userId', 'createdAt', 'updatedAt', 'provenance', 'verificationStatus', 'publicationStatus']) delete b[f];
  // A12 (auditoria): só campos do contrato Tab são persistidos; o resto é descartado
  for (const k of Object.keys(b)) if (!TAB_FIELDS.has(k)) delete b[k];
  if (b.instrument !== undefined) b.instrument = validInstrument(b.instrument);
  if (b.tuning !== undefined) {
    if (!Array.isArray(b.tuning) || b.tuning.length > 8 || b.tuning.some((t) => typeof t !== 'string' || t.length > 8)) {
      throw new ValidationError('"tuning" deve ser uma lista de até 8 nomes de nota.');
    }
  }
  b.notes = (b.notes as unknown[]).map((n, i) => validateTabNote(n, i));
  if (b.sections !== undefined && JSON.stringify(b.sections).length > 256 * 1024) throw new ValidationError('"sections" grande demais.');
  for (const k of ['chords', 'lyrics', 'rhythm', 'measures']) {
    if (b[k] !== undefined && JSON.stringify(b[k]).length > 1024 * 1024) throw new ValidationError(`"${k}" grande demais.`);
  }
  b.title = boundedString(b.title, 'title', 'Sem título');
  b.artist = boundedString(b.artist, 'artist', 'Desconhecido');
  if (b.bpm !== undefined) b.bpm = boundedNumber(b.bpm, 'bpm', LIMITS.minBpm, LIMITS.maxBpm);
  if (b.durationSeconds !== undefined) b.durationSeconds = boundedNumber(b.durationSeconds, 'durationSeconds', 0, LIMITS.maxDurationSeconds);
  if (b.songId !== undefined && b.songId !== null && b.songId !== '') b.songId = boundedString(b.songId, 'songId');
  else delete b.songId;
  return b as Record<string, unknown> & { id: string; notes: unknown[]; songId?: string };
}

const TAB_FIELDS = new Set([
  'id', 'songId', 'title', 'artist', 'instrument', 'tuning', 'key', 'bpm', 'durationSeconds', 'difficulty',
  'sections', 'notes', 'chords', 'lyrics', 'rhythm', 'measures', 'source', 'capo', 'timeSignature',
]);
const NOTE_TECHNIQUES = new Set(['normal', 'hammer', 'pull', 'slide', 'bend', 'palm_mute', 'vibrato', 'harmonic']);

function validateTabNote(n: unknown, i: number): Record<string, unknown> {
  if (!n || typeof n !== 'object' || Array.isArray(n)) throw new ValidationError(`Nota ${i} inválida.`);
  const o = n as Record<string, unknown>;
  const out: Record<string, unknown> = { timestamp: boundedNumber(o.timestamp, `notes[${i}].timestamp`, 0, LIMITS.maxDurationSeconds) };
  const int = (v: unknown, f: string, min: number, max: number) => {
    const x = boundedNumber(v, f, min, max);
    if (!Number.isInteger(x)) throw new ValidationError(`Campo "${f}" deve ser inteiro.`);
    return x;
  };
  if (o.stringNumber !== undefined) out.stringNumber = int(o.stringNumber, `notes[${i}].stringNumber`, 1, 8);
  if (o.fret !== undefined) out.fret = int(o.fret, `notes[${i}].fret`, 0, 36);
  if (o.strings !== undefined) {
    if (!Array.isArray(o.strings) || o.strings.length > 8) throw new ValidationError(`notes[${i}].strings inválido.`);
    out.strings = o.strings.map((v, k) => int(v, `notes[${i}].strings[${k}]`, -1, 36));
  }
  if (o.duration !== undefined) out.duration = boundedNumber(o.duration, `notes[${i}].duration`, 0, LIMITS.maxDurationSeconds);
  if (o.sustainMs !== undefined) out.sustainMs = boundedNumber(o.sustainMs, `notes[${i}].sustainMs`, 0, LIMITS.maxDurationSeconds * 1000);
  if (o.velocity !== undefined) out.velocity = boundedNumber(o.velocity, `notes[${i}].velocity`, 0, 127);
  if (o.bendValue !== undefined) out.bendValue = boundedNumber(o.bendValue, `notes[${i}].bendValue`, -3, 3);
  if (o.isRest !== undefined) out.isRest = o.isRest === true;
  if (o.technique !== undefined) {
    if (typeof o.technique !== 'string' || !NOTE_TECHNIQUES.has(o.technique)) throw new ValidationError(`notes[${i}].technique inválida.`);
    out.technique = o.technique;
  }
  return out;
}

/** Corpo de PUT /api/setlists/:id — só campos editáveis pelo dono. */
export function sanitizeSetlistUpdate(body: unknown): { name?: string; description?: string; items?: unknown[] } {
  if (!body || typeof body !== 'object') throw new ValidationError('Dados do setlist inválidos.');
  const b = body as Record<string, unknown>;
  const out: { name?: string; description?: string; items?: unknown[] } = {};
  if (b.name !== undefined) out.name = boundedString(b.name, 'name');
  if (b.description !== undefined) out.description = boundedString(b.description, 'description', '');
  if (b.items !== undefined) {
    if (!Array.isArray(b.items) || b.items.length > LIMITS.maxSetlistItems) throw new ValidationError('"items" inválido.');
    if (JSON.stringify(b.items).length > 256 * 1024) throw new ValidationError('"items" grande demais.');
    out.items = b.items;
  }
  return out;
}

/** Registro de prática: valores medidos pelo cliente, sem padrões inventados (antes: acurácia 100% por padrão). */
export function sanitizePractice(body: unknown): { songId: string; score: number; accuracy: number; maxCombo: number } {
  const b = (body ?? {}) as Record<string, unknown>;
  return {
    songId: boundedString(b.songId, 'songId'),
    score: boundedNumber(b.score, 'score', 0, 1e9),
    accuracy: boundedNumber(b.accuracy, 'accuracy', 0, 100),
    maxCombo: boundedNumber(b.maxCombo, 'maxCombo', 0, 1e7, 0),
  };
}

/**
 * Quem pode atribuir qual papel.
 * - Ninguém altera o próprio papel por esta rota.
 * - Só `owner` concede ou retira `admin`/`owner`, ou altera outro `owner`.
 * - `admin` só pode alterar usuários comuns, e apenas para `user`.
 */
export function canAssignRole(actor: { id: string; role?: string }, target: { id: string; role?: string }, newRole: Role): boolean {
  if (actor.id === target.id) return false;
  if (actor.role === 'owner') return true;
  if (actor.role === 'admin') return (target.role ?? 'user') === 'user' && newRole === 'user';
  return false;
}

export type RoleChangeDecision =
  | { allowed: true; requiresStepUp: boolean; noop: boolean }
  | { allowed: false; reason: 'SELF_CHANGE' | 'INSUFFICIENT_ROLE' | 'LAST_OWNER' | 'EMAIL_NOT_VERIFIED' | 'STEP_UP_REQUIRED' };

/**
 * Regra de alteração de papéis (Diretiva 006 §P0):
 *  - ninguém altera o próprio papel;
 *  - admin só pode manter usuários comuns como `user` (não promove, não rebaixa admin/owner);
 *  - somente owner concede `admin`/`owner` ou altera um owner;
 *  - conceder `admin` ou `owner` exige e-mail do alvo verificado;
 *  - conceder `owner` ou rebaixar um owner exige reautenticação do ator (senha atual — step-up);
 *  - o último owner nunca pode ser removido.
 */
export function evaluateRoleChange(
  actor: { id: string; role?: string },
  target: { id: string; role?: string; emailVerifiedAt?: string },
  newRole: Role,
  ctx: { ownerCount: number; stepUpVerified: boolean }
): RoleChangeDecision {
  if (actor.id === target.id) return { allowed: false, reason: 'SELF_CHANGE' };
  if (!canAssignRole(actor, target, newRole)) return { allowed: false, reason: 'INSUFFICIENT_ROLE' };
  const current = target.role ?? 'user';
  if (current === newRole) return { allowed: true, requiresStepUp: false, noop: true };
  if (current === 'owner' && ctx.ownerCount <= 1) return { allowed: false, reason: 'LAST_OWNER' };
  if ((newRole === 'admin' || newRole === 'owner') && !target.emailVerifiedAt) return { allowed: false, reason: 'EMAIL_NOT_VERIFIED' };
  const requiresStepUp = newRole === 'owner' || current === 'owner';
  if (requiresStepUp && !ctx.stepUpVerified) return { allowed: false, reason: 'STEP_UP_REQUIRED' };
  return { allowed: true, requiresStepUp, noop: false };
}

/**
 * Endereço do cliente para limites de taxa e auditoria. O `X-Forwarded-For` só é considerado quando a
 * conexão vem de um proxy listado explicitamente em ONTABS_TRUSTED_PROXIES (IPs separados por vírgula).
 * Nesse caso usa o endereço mais à direita da cadeia que NÃO é um proxy confiável.
 */
export function resolveClientAddress(
  socketAddress: string | undefined,
  forwardedFor: string | string[] | undefined,
  env: NodeJS.ProcessEnv = process.env
): string {
  const norm = (a: string) => a.trim().replace(/^::ffff:/, '');
  const remote = norm(String(socketAddress || 'unknown'));
  const trusted = new Set((env.ONTABS_TRUSTED_PROXIES || '').split(',').map(norm).filter(Boolean));
  if (!trusted.has(remote) || !forwardedFor) return remote;
  const chain = (Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor)
    .split(',').map(norm).filter(Boolean);
  for (let i = chain.length - 1; i >= 0; i--) {
    if (!trusted.has(chain[i])) return /^[0-9a-fA-F:.]{2,45}$/.test(chain[i]) ? chain[i] : remote;
  }
  return remote;
}

/** Lista de e-mails que viram `owner` no cadastro: SOMENTE via ambiente; sem padrão embutido. */
export function initialOwnerEmails(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const raw = env.ONTABS_ADMIN_EMAILS;
  if (!raw || !raw.trim()) return new Set();
  return new Set(raw.toLowerCase().split(',').map((e) => e.trim()).filter(Boolean));
}

const EXT_BY_FORMAT: Record<string, string> = { mp3: '.mp3', wav: '.wav', ogg: '.ogg', m4a: '.m4a', mp4: '.m4a' };
/** Extensão de armazenamento derivada do formato DETECTADO (magic bytes), nunca do nome enviado. */
export function storageExtensionFor(detectedFormat: string): string | null {
  return EXT_BY_FORMAT[detectedFormat] ?? null;
}
