// src/server/__tests__/referentialIntegrity.test.ts
// Validação de Integridade Referencial (Lote V.2A): songId <-> tabId, Contratos de Rota e 404s Limpos

import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { Database } from '../db';
import { dispatchApiRequest } from '../routes';
import { authHeaders, sessionForUser } from './helpers/sessionAuth';
import os from 'node:os';

// Porta 0: o sistema escolhe uma porta livre. Portas fixas colidiam entre arquivos que o Vitest roda em paralelo (EADDRINUSE na validação nativa do Windows, 2026-12-11).
let TEST_PORT = 0;
let BASE_URL = '';
const TEST_DB_PATH = path.join(os.tmpdir(), `ontabs-test-ref-integrity-${process.pid}-${Date.now()}.json`);

describe('Lote V.2A - Integridade Referencial songId <-> tabId e Resolução de Rotas', () => {
  let server: http.Server;
  let testDb: Database;
  // A política de publicação (Diretiva 005 §4) coloca obras sem direitos verificados em quarentena.
  // A integridade referencial é verificada como administrador, que enxerga conteúdo em quarentena.
  let ADMIN: Record<string, string> = {};
  let USER: Record<string, string> = {}; // Diretiva 011: as APIs do produto exigem conta

  beforeAll(async () => {
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
    testDb = new Database(TEST_DB_PATH);
    const now = new Date().toISOString();
    testDb.createUser({
      id: 'usr_ref_admin', email: 'ref.admin@example.com', name: 'Ref Admin', role: 'admin',
      passwordHash: 'x', salt: 'x', status: 'active', trialConsumed: true, subscriptionStatus: 'none',
      planCode: 'free', analysesThisMonth: 0, createdAt: now, updatedAt: now,
    } as never);
    ADMIN = { ...authHeaders(sessionForUser(testDb, 'usr_ref_admin')) };
    testDb.createUser({
      id: 'usr_ref_user', email: 'ref.user@example.com', name: 'Ref User', role: 'user',
      passwordHash: 'x', salt: 'x', status: 'active', trialConsumed: true, subscriptionStatus: 'none',
      planCode: 'free', analysesThisMonth: 0, createdAt: now, updatedAt: now,
    } as never);
    USER = { ...authHeaders(sessionForUser(testDb, 'usr_ref_user')) };

    server = http.createServer(async (req, res) => {
      await dispatchApiRequest(req, res, testDb);
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => { TEST_PORT = (server.address() as import('node:net').AddressInfo).port; BASE_URL = `http://127.0.0.1:${TEST_PORT}`; resolve(); });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
  });

  it('1. GET /api/songs/:id resolve música por song.id canônico', async () => {
    const res = await fetch(`${BASE_URL}/api/songs/song_demo_canon_rock`, { headers: ADMIN });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.song.id).toBe('song_demo_canon_rock');
    expect(body.song.tabId).toBe('tab_demo_canon_rock');
  });

  it('2. GET /api/songs/:id resolve música quando cliente passa tab.id associado', async () => {
    const res = await fetch(`${BASE_URL}/api/songs/tab_demo_canon_rock`, { headers: ADMIN });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.song.id).toBe('song_demo_canon_rock');
    expect(body.song.title).toBe('Canon Rock Theme');
  });

  it('3. GET /api/tabs/:id resolve tablatura por tab.id canônico', async () => {
    const res = await fetch(`${BASE_URL}/api/tabs/tab_demo_canon_rock`, { headers: ADMIN });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe('tab_demo_canon_rock');
    expect(body.songId).toBe('song_demo_canon_rock');
  });

  it('4. GET /api/tabs/:id resolve tablatura quando cliente passa song.id associado', async () => {
    const res = await fetch(`${BASE_URL}/api/tabs/song_demo_canon_rock`, { headers: ADMIN });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe('tab_demo_canon_rock');
    expect(body.songId).toBe('song_demo_canon_rock');
    expect(body.notes.length).toBeGreaterThan(0);
  });

  it('4b. Usuário recebe 451 com a política de publicação (música de sistema sem direitos verificados); anônimo, 401', async () => {
    for (const p of ['/api/songs/song_demo_canon_rock', '/api/tabs/tab_demo_canon_rock']) {
      expect((await fetch(`${BASE_URL}${p}`)).status).toBe(401);
      const res = await fetch(`${BASE_URL}${p}`, { headers: USER });
      expect(res.status).toBe(451);
      const body = await res.json();
      expect(body.publicationPolicy.publiclyListable).toBe(false);
      expect(body.publicationPolicy.reason).toMatch(/JerryC|direitos/);
    }
  });

  it('5. GET /api/songs/:id retorna 404 limpo e recuperável para song inexistente', async () => {
    const res = await fetch(`${BASE_URL}/api/songs/song_inexistente_99999`, { headers: USER });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('Música não encontrada.');
  });

  it('6. GET /api/tabs/:id retorna 404 limpo e recuperável para tab inexistente', async () => {
    const res = await fetch(`${BASE_URL}/api/tabs/tab_inexistente_99999`, { headers: USER });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('Tablatura não encontrada.');
  });

  it('7. Preserva contratos de direitos: /api/catalog retorna obras auditadas com direitos preservados', async () => {
    const res = await fetch(`${BASE_URL}/api/catalog`);
    expect(res.status).toBe(200);
    const body = await res.json();
    // Público: só obras com base documental (CC0, CC-BY, domínio público comprovado)
    expect(body.assets.length).toBeGreaterThanOrEqual(5);
    for (const a of body.assets) expect(a.publicationPolicy.publiclyListable).toBe(true);
    expect(body.assets.find((a: any) => a.id === 'asset_song_mpb_carinhoso')).toBeUndefined();
    // Admin vê tudo, com o motivo da quarentena; os registros originais estão preservados
    const all = await (await fetch(`${BASE_URL}/api/catalog?includeRestricted=1`, { headers: ADMIN })).json();
    expect(all.assets.length).toBeGreaterThanOrEqual(30);
    const carinhoso = all.assets.find((a: any) => a.id === 'asset_song_mpb_carinhoso');
    expect(carinhoso.licenseId).toBe('BR-PUBLIC-DOMAIN-LEI-9610');
    expect(carinhoso.publicationPolicy.status).toBe('QUARANTINED_RIGHTS_UNVERIFIED');
    // composição com letra: vale o autor falecido por último (João de Barro, †2006) → 2077
    expect(carinhoso.publicationPolicy.reason).toMatch(/2077/);
    // Verifica que Beethoven preserva direitos e proveniência sem virar música sem áudio por presunção
    const beethoven = body.assets.find((a: any) => a.id === 'asset_musopen_beethoven_sym5');
    expect(beethoven).toBeDefined();
    expect(beethoven.isPublicDomain).toBe(true);
    expect(beethoven.licenseId).toBe('CC0-1.0');
  });
});
