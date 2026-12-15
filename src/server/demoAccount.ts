// src/server/demoAccount.ts
// Diretiva 011 §3.1/§3.2 — conta de QA permanente: demo@ontabs.local / 1234.
//
// - Provisionada de forma idempotente a cada inicialização do servidor (sobrevive a reinícios, troca da URL do
//   Quick Tunnel e novas sessões). Senha guardada com o mesmo scrypt + sal das demais contas.
// - Credencial PÚBLICA por definição: sem privilégio administrativo, sem plano/conta alteráveis, sem verificação de
//   e-mail (que poderia promovê-la), com teto próprio de músicas e de análises, e login auditado.
// - Dados isolados e determinísticos: só registros com userId da conta demo; exercícios ORIGINAIS do OnTabs
//   (sem obra de terceiros). Repor os exemplos nunca toca em dados de outros usuários.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Database, UserRecord, SongRecord, TabRecord, SetlistRecord, TabNoteRecord } from './db';
import { hashPassword, verifyPassword } from './auth';

export const DEMO_EMAIL = 'demo@ontabs.local';
export const DEMO_PASSWORD = '1234';
export const DEMO_USER_ID = 'usr_demo_qa';
/** Teto da conta pública: evita que a credencial conhecida vire depósito de arquivos. */
export const DEMO_MAX_SONGS = 20;
export const DEMO_MAX_ANALYSES_PER_HOUR = 10;
// Red Team D011 F-03: a credencial pública não pode virar depósito — tetos também para tabs, repertórios e prática
export const DEMO_MAX_TABS = 40;
export const DEMO_MAX_SETLISTS = 10;
export const DEMO_MAX_PRACTICE = 500;
export const DEMO_MAX_NOTES_PER_TAB = 5000;
/** Red Team D011 R3-01: total de notas da conta demo (o banco é um JSON gravado inteiro a cada escrita) */
export const DEMO_MAX_TOTAL_NOTES = 20000;
/** Red Team D011 R4-01: teto de BYTES de tudo que a conta demo guarda no banco (todas as rotas de escrita) */
export const DEMO_MAX_BYTES = 6 * 1024 * 1024;
/**
 * Red Team D011 F-11: o cadastro recusa e-mails que SE PARECEM com o da demo (ponto final, caracteres invisíveis,
 * largura total, letras cirílicas/gregas iguais às latinas) — evita alguém se passar pela conta de demonstração.
 */
const CONFUSABLES: Record<string, string> = {
  'а': 'a', 'е': 'e', 'о': 'o', 'с': 'c', 'р': 'p', 'х': 'x', 'і': 'i', 'ј': 'j', 'ԁ': 'd', 'ӏ': 'l', 'ɩ': 'l', 'һ': 'h',
  'ѕ': 's', 'ԛ': 'q', 'ս': 'u', 'м': 'm', 'т': 't', 'ο': 'o', 'α': 'a', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ρ': 'p',
  'τ': 't', 'υ': 'u', 'χ': 'x', '0': 'o', '1': 'l', 'օ': 'o', 'ց': 'g', 'ɑ': 'a', 'ⅾ': 'd', 'ｍ': 'm',
};
export function looksLikeDemoEmail(email: unknown): boolean {
  if (typeof email !== 'string') return false;
  const skeleton = (v: string) => v.normalize('NFKC').toLowerCase()
    // eslint-disable-next-line no-control-regex -- remove caracteres de controle escondidos no e-mail
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u00AD\s\u0000-\u001F]/g, '').replace(/%00/g, '')
    .replace(/\.+$/, '')
    .split('').map((ch) => CONFUSABLES[ch] ?? ch).join('');
  return skeleton(email) === skeleton(DEMO_EMAIL);
}

/** IDs fixos dos exemplos: ninguém além da conta demo pode criá-los (evita "ocupar" o lugar de um exemplo apagado). */
export function isReservedDemoId(id: unknown): boolean {
  return typeof id === 'string' && /^(song|tab|setlist)_demo_/.test(id);
}

export function isDemoUser(user: Pick<UserRecord, 'id' | 'email'> & { isDemo?: boolean } | null | undefined): boolean {
  // Red Team D011 F-05: só a conta marcada como demo (nunca por e-mail: uma conta REAL com esse e-mail não é a demo)
  return Boolean(user && (user.isDemo === true || user.id === DEMO_USER_ID));
}

// ── Conteúdo musical de exemplo (exercícios originais) ──────────────────────────────────────────────────────────

type Shape = { name: string; frets: (number | 'x')[] }; // cordas 6→1 (E A D G B E)
const C: Shape = { name: 'C', frets: ['x', 3, 2, 0, 1, 0] };
const G: Shape = { name: 'G', frets: [3, 2, 0, 0, 0, 3] };
const AM: Shape = { name: 'Am', frets: ['x', 0, 2, 2, 1, 0] };
const F: Shape = { name: 'F', frets: [1, 3, 3, 2, 1, 1] };

/** Dedilhado p-i-m-a-m-i em colcheias: baixo do acorde + cordas 3, 2, 1, 2, 3. */
function arpeggioTab(shapes: Shape[], bpm: number): { notes: TabNoteRecord[]; chords: any[]; duration: number } {
  const eighth = 60 / bpm / 2;
  const notes: TabNoteRecord[] = [];
  const chords: any[] = [];
  let t = 0;
  for (const s of shapes) {
    chords.push({ name: s.name, timestamp: +t.toFixed(3), duration: +(eighth * 8).toFixed(3), frets: s.frets, baseFret: 1 });
    const bassIdx = s.frets.findIndex((f) => f !== 'x'); // corda mais grave tocada (0 = 6ª corda)
    const order = [6 - bassIdx, 3, 2, 1, 2, 3, 2, 1]; // números de corda (1 = mais aguda)
    for (const stringNumber of order) {
      const fret = s.frets[6 - stringNumber];
      notes.push({ timestamp: +t.toFixed(3), stringNumber, fret: fret === 'x' ? 0 : fret, duration: +eighth.toFixed(3) });
      t += eighth;
    }
  }
  return { notes, chords, duration: +t.toFixed(3) };
}

/** Riff na pentatônica de Mi menor (posição aberta), semicolcheias e colcheias. */
function riffTab(bpm: number): { notes: TabNoteRecord[]; duration: number } {
  const beat = 60 / bpm;
  // [corda, casa, duração em tempos]
  const phrase: [number, number, number][] = [
    [6, 0, 0.5], [6, 3, 0.5], [5, 0, 0.5], [5, 2, 0.5], [4, 0, 0.5], [4, 2, 0.5], [3, 0, 0.5], [3, 2, 0.5],
    [2, 0, 0.5], [2, 3, 0.5], [1, 0, 0.5], [1, 3, 1], [1, 0, 0.5], [2, 3, 0.5], [2, 0, 0.5], [3, 2, 1.5],
  ];
  const notes: TabNoteRecord[] = [];
  let t = 0;
  for (let rep = 0; rep < 2; rep++) {
    for (const [stringNumber, fret, beats] of phrase) {
      notes.push({ timestamp: +t.toFixed(3), stringNumber, fret, duration: +(beats * beat).toFixed(3) });
      t += beats * beat;
    }
  }
  return { notes, duration: +t.toFixed(3) };
}

/** Linha de baixo I–V–vi–IV em Dó (baixo de 4 cordas: corda 4 = Mi grave). */
function bassTab(bpm: number): { notes: TabNoteRecord[]; chords: any[]; duration: number } {
  const beat = 60 / bpm;
  // [acorde, corda, casa] — D011: o Lá de "Am" é a corda 3 solta (A1); antes estava na corda 4 solta (Mi)
  const roots: [string, number, number][] = [['C', 3, 3], ['G', 4, 3], ['Am', 3, 0], ['F', 4, 1]];
  const notes: TabNoteRecord[] = [];
  const chords: any[] = [];
  let t = 0;
  for (let rep = 0; rep < 2; rep++) {
    for (const [name, stringNumber, fret] of roots) {
      chords.push({ name, timestamp: +t.toFixed(3), duration: +(4 * beat).toFixed(3) });
      for (let b = 0; b < 4; b++) {
        notes.push({ timestamp: +t.toFixed(3), stringNumber, fret, duration: +(beat * 0.9).toFixed(3) });
        t += beat;
      }
    }
  }
  return { notes, chords, duration: +t.toFixed(3) };
}

interface DemoSample {
  songId: string; tabId: string; title: string; instrument: string; tuning: string[]; bpm: number; key: string;
  difficulty: string; build: () => { notes: TabNoteRecord[]; chords?: any[]; duration: number }; rhythm?: any;
}

const ARTIST = 'OnTabs (exercício original de demonstração)';
const GUITAR = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];
const BASS4 = ['E1', 'A1', 'D2', 'G2'];

export const DEMO_SAMPLES: DemoSample[] = [
  {
    songId: 'song_demo_progressao_c_g_am_f', tabId: 'tab_demo_progressao_c_g_am_f', title: 'Progressão C–G–Am–F (dedilhado)',
    instrument: 'guitar', tuning: GUITAR, bpm: 80, key: 'C', difficulty: 'easy',
    build: () => arpeggioTab([C, G, AM, F, C, G, AM, F], 80),
    rhythm: { name: 'Dedilhado p-i-m-a em colcheias', timeSignature: '4/4' },
  },
  {
    songId: 'song_demo_riff_pentatonica_em', tabId: 'tab_demo_riff_pentatonica_em', title: 'Riff na pentatônica de Mi menor',
    instrument: 'guitar', tuning: GUITAR, bpm: 96, key: 'Em', difficulty: 'medium', build: () => riffTab(96),
  },
  {
    songId: 'song_demo_baixo_i_v_vi_iv', tabId: 'tab_demo_baixo_i_v_vi_iv', title: 'Linha de baixo I–V–vi–IV',
    instrument: 'bass', tuning: BASS4, bpm: 90, key: 'C', difficulty: 'easy', build: () => bassTab(90),
  },
];

export interface DemoProvisionResult {
  status: 'CREATED' | 'RECONCILED' | 'CONFLICT_REAL_ACCOUNT';
  userId?: string;
  passwordReset: boolean;
  samplesCreated: string[];
  setlistCreated: boolean;
}

/**
 * Garante a conta demo e seus exemplos. Idempotente: pode rodar a cada inicialização.
 * Nunca altera uma conta real que por acaso use o mesmo e-mail (devolve CONFLICT_REAL_ACCOUNT e não mexe).
 */
export function ensureDemoAccount(db: Database, now: Date = new Date()): DemoProvisionResult {
  const iso = now.toISOString();
  let user = db.findUserByEmail(DEMO_EMAIL) as (UserRecord & { isDemo?: boolean }) | null;
  let status: DemoProvisionResult['status'] = 'RECONCILED';
  let passwordReset = false;

  if (user && !user.isDemo && user.id !== DEMO_USER_ID) {
    return { status: 'CONFLICT_REAL_ACCOUNT', userId: user.id, passwordReset: false, samplesCreated: [], setlistCreated: false };
  }

  const expected = {
    role: 'user' as const, status: 'active' as const, isDemo: true, name: 'Conta Demo (QA)',
    planCode: 'pro' as const, subscriptionStatus: 'active' as const, trialConsumed: true,
  };
  if (!user) {
    const { hash, salt } = hashPassword(DEMO_PASSWORD);
    user = {
      id: DEMO_USER_ID, email: DEMO_EMAIL, passwordHash: hash, salt,
      trialStartedAt: null, trialEndsAt: null, analysesThisMonth: 0,
      createdAt: iso, updatedAt: iso, ...expected,
    } as unknown as UserRecord & { isDemo: boolean };
    db.createUser(user);
    status = 'CREATED';
  } else {
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(expected)) if ((user as unknown as Record<string, unknown>)[k] !== v) patch[k] = v;
    // sem e-mail verificado: a verificação é o caminho que promove e-mails de ONTABS_ADMIN_EMAILS
    if ((user as { emailVerifiedAt?: string }).emailVerifiedAt) patch.emailVerifiedAt = undefined;
    if (!verifyPassword(DEMO_PASSWORD, user.passwordHash, user.salt)) {
      const { hash, salt } = hashPassword(DEMO_PASSWORD);
      patch.passwordHash = hash; patch.salt = salt; passwordReset = true;
    }
    if (Object.keys(patch).length) db.updateUser(user.id, { ...patch, updatedAt: iso } as Partial<UserRecord>);
  }
  const userId = user.id;

  const samplesCreated: string[] = [];
  for (const s of DEMO_SAMPLES) {
    const existingSong = db.getSong(s.songId);
    // Red Team D011 F-06: exemplo pela metade (música sem tab, ex.: inicialização interrompida) é completado
    if (existingSong && existingSong.userId === userId && db.getTab(s.tabId)) continue;
    if (existingSong && existingSong.userId !== userId) continue; // nunca toca em dados de outra conta
    const existingTab = db.getTab(s.tabId);
    if (existingTab && existingTab.userId !== userId) continue;
    const built = s.build();
    const song: SongRecord = {
      id: s.songId, userId, title: s.title, artist: ARTIST, durationSeconds: Math.ceil(built.duration), bpm: s.bpm,
      songKey: s.key, key: s.key, tuning: s.tuning, instrument: s.instrument, status: 'ready', tabId: s.tabId,
      difficulty: s.difficulty, createdAt: iso, updatedAt: iso,
    } as SongRecord;
    if (!existingSong) db.createSong(song);
    const tab: TabRecord = {
      id: s.tabId, songId: s.songId, userId, title: s.title, artist: ARTIST, instrument: s.instrument, tuning: s.tuning,
      bpm: s.bpm, durationSeconds: built.duration, difficulty: s.difficulty,
      sections: [{ id: 'sec_1', name: 'Exercício', startTime: 0, endTime: built.duration }],
      notes: built.notes, chords: built.chords ?? [], rhythm: s.rhythm, createdAt: iso, updatedAt: iso,
    };
    db.saveTab(tab);
    samplesCreated.push(s.songId);
  }

  let setlistCreated = false;
  const setlistId = 'setlist_demo_ensaio';
  if (!db.listSetlists(userId).some((l) => l.id === setlistId)) {
    const items = DEMO_SAMPLES.slice(0, 2).map((s) => ({
      id: `item_${s.songId}`, songId: s.songId, title: s.title, artist: ARTIST, targetInstrument: s.instrument,
      tuning: s.tuning.join(' '), bpm: s.bpm, targetBpm: s.bpm, key: s.key, stageNotes: 'Exemplo da conta demo',
    }));
    const list: SetlistRecord = { id: setlistId, userId, name: 'Ensaio de demonstração', description: 'Repertório de exemplo da conta demo', items, createdAt: iso, updatedAt: iso };
    db.createSetlist(list);
    setlistCreated = true;
  }

  if (samplesCreated.length && db.listPractice(userId).length === 0) {
    db.recordPractice({ id: `prac_demo_${crypto.randomBytes(4).toString('hex')}`, userId, songId: DEMO_SAMPLES[0].songId, score: 4200, accuracy: 82, maxCombo: 17, createdAt: iso });
  }

  return { status, userId, passwordReset, samplesCreated, setlistCreated };
}

export interface DemoResetResult {
  removed: Record<string, number>;
  removedUploads: string[];
  provision: DemoProvisionResult;
}

/**
 * Restaura a conta demo ao estado inicial. Remove SOMENTE registros do usuário demo (id fixo `usr_demo_qa`,
 * marcado isDemo) e os áudios enviados por ele; nenhuma outra conta é tocada. Depois reprovisiona.
 * Se o e-mail demo pertencer a uma conta real (CONFLICT_REAL_ACCOUNT), não remove nada.
 */
export function resetDemoAccount(db: Database, uploadsDir?: string, now: Date = new Date()): DemoResetResult {
  const existing = db.findUserByEmail(DEMO_EMAIL) as (UserRecord & { isDemo?: boolean }) | null;
  if (existing && !existing.isDemo && existing.id !== DEMO_USER_ID) {
    return { removed: {}, removedUploads: [], provision: { status: 'CONFLICT_REAL_ACCOUNT', userId: existing.id, passwordReset: false, samplesCreated: [], setlistCreated: false } };
  }
  const { songIds, counts } = db.deleteUserCascade(DEMO_USER_ID);
  const removedUploads: string[] = [];
  if (uploadsDir) {
    const audioDir = path.join(uploadsDir, 'audio');
    if (fs.existsSync(audioDir)) {
      for (const f of fs.readdirSync(audioDir)) {
        // só arquivos cujo nome é exatamente <songId>.<ext> de uma música da conta demo
        const base = f.replace(/\.[a-z0-9]+$/i, '');
        if (songIds.includes(base)) { fs.rmSync(path.join(audioDir, f), { force: true }); removedUploads.push(f); }
      }
    }
  }
  const provision = ensureDemoAccount(db, now);
  // Red Team D011 F-10: o reset fica na trilha de auditoria
  db.appendAudit({ action: 'DEMO_RESET', actorId: 'system:ops', targetId: DEMO_USER_ID, details: { removedSongs: counts.songs ?? 0, removedTabs: counts.tablatures ?? 0, removedUploads: removedUploads.length, status: provision.status }, ip: 'local' });
  return { removed: counts, removedUploads, provision };
}
