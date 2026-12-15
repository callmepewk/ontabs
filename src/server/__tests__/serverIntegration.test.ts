// src/server/__tests__/serverIntegration.test.ts
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { Database } from '../db';
import { dispatchApiRequest } from '../routes';
import { authHeaders, sessionFromHeaders, sessionForUser } from './helpers/sessionAuth';
import os from 'node:os';

/** Admin criado direto no banco de teste (a rota de cadastro não concede papéis privilegiados). */
function adminHeaders(db: Database, id = 'usr_it_admin'): Record<string, string> {
  if (!db.findUserById(id)) {
    const now = new Date().toISOString();
    db.createUser({
      id, email: `${id}@example.com`, name: 'IT Admin', role: 'admin', passwordHash: 'x', salt: 'x', status: 'active',
      trialConsumed: true, subscriptionStatus: 'none', planCode: 'free', analysesThisMonth: 0, createdAt: now, updatedAt: now,
    } as never);
  }
  return { ...authHeaders(sessionForUser(db, id)) };
}

// Porta 0: o sistema escolhe uma porta livre. Portas fixas colidiam entre arquivos que o Vitest roda em paralelo (EADDRINUSE na validação nativa do Windows, 2026-12-11).
let TEST_PORT = 0;
let BASE_URL = '';
const TEST_DB_PATH = path.join(os.tmpdir(), `ontabs-test-ontabs-store-${process.pid}-${Date.now()}.json`);

describe('Ontabs Independent Server - End-to-End API Integration', () => {
  let USER: Record<string, string> = {};
  let server: http.Server;
  let testDb: Database;

  beforeAll(async () => {
    // Estes testes cobrem namespaces de visitante, não a cota anônima por IP (testada em bffAdversarial005)
    process.env.ONTABS_ANON_CONVERT_PER_DAY = '10000';
    // Garante limpeza de banco de teste
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
    testDb = new Database(TEST_DB_PATH);

    server = http.createServer(async (req, res) => {
      await dispatchApiRequest(req, res, testDb);
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => { TEST_PORT = (server.address() as import('node:net').AddressInfo).port; BASE_URL = `http://127.0.0.1:${TEST_PORT}`; resolve(); });
    });
    // Diretiva 011: as APIs do produto exigem conta; testes que não são sobre identidade usam esta sessão
    const reg = await fetch(`${BASE_URL}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `integ_${Date.now()}@ontabs.app`, password: 'password123' }) });
    USER = { ...authHeaders(sessionFromHeaders(reg.headers)) };
  });

  afterAll(async () => {
    delete process.env.ONTABS_ANON_CONVERT_PER_DAY;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
  });

  it('GET /api/health retorna 200 e status saudável', async () => {
    const res = await fetch(`${BASE_URL}/api/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('healthy');
    expect(body.service).toBe('ontabs-independent-runtime');
  });

  // Depende do build (dist/). Num checkout limpo sem build é pulado; o E2E da validação cobre o SPA sobre o dist real.
  it.skipIf(!fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html')))('GET / serve a aplicação frontend SPA (HTML) na raiz (requer build)', async () => {
    const res = await fetch(`${BASE_URL}/`);
    expect(res.status).toBe(200);
    const contentType = res.headers.get('content-type') || '';
    expect(contentType).toContain('text/html');
    const text = await res.text();
    expect(text).toContain('<!doctype html>');
  });

  it('Diretiva 011 (Red Team F-09): visitante anônimo NÃO tem uso gratuito — o status pede login', async () => {
    const visitorId = `vis_${Date.now()}`;
    const res = await fetch(`${BASE_URL}/api/entitlement/status`, {
      headers: { 'X-Visitor-Id': visitorId },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.accessState).toBe('LOGIN_REQUIRED');
    expect(body.isAuthorized).toBe(false);
  });

  it('Diretiva 011: sem conta não há conversão — nem a "única gratuita" do antigo modo visitante (401)', async () => {
    const send = (visitorId: string) => fetch(`${BASE_URL}/api/music/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': visitorId },
      body: JSON.stringify({ title: 'Sem conta', instrument: 'guitar', notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }),
    });
    expect((await send(`vis_free_test_${Date.now()}`)).status).toBe(401);
    expect((await send('system')).status).toBe(401);
    expect(testDb['data'].visitorUsage.length).toBe(0); // nada foi consumido nem criado
  });

  it('Cadastro de usuário ativa trial de 7 dias e emite token de sessão', async () => {
    const email = `pedro_${Date.now()}@ontabs.app`;
    const res = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'securePassword123!',
        name: 'Pedro CTO',
      }),
    });

    expect(res.status).toBe(201);
    const session = sessionFromHeaders(res.headers);
    const body = await res.json();
    expect(body.user.email).toBe(email);
    expect(body.user.planCode).toBe('pro'); // Trial no plano Pro
    // RT-06: a sessão vem só como cookie HttpOnly; o corpo não carrega mais o segredo
    expect(body.token).toBeUndefined();
    expect(session).not.toBeNull();
    expect(res.headers.getSetCookie().find((c) => c.startsWith('ontabs_session='))).toMatch(/HttpOnly/);
    expect(body.user.trialEndsAt).toBeDefined();

    // Testa GET /api/auth/me com token
    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { ...authHeaders(session) },
    });
    expect(meRes.status).toBe(200);
    const meBody = await meRes.json();
    expect(meBody.accessState).toBe('TRIAL_ACTIVE');
    expect(meBody.user.email).toBe(email);
  });

  it('Usuário em trial ativo consegue executar conversões de música', async () => {
    // Login
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `trial_user_${Date.now()}@ontabs.app`,
        password: 'password123',
        name: 'Usuário Trial',
      }),
    });
    const token = sessionFromHeaders(regRes.headers);

    const res = await fetch(`${BASE_URL}/api/music/convert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
      },
      body: JSON.stringify({
        title: 'Música Trial Oficial',
        artist: 'Ontabs User',
        instrument: 'bass',
        durationSeconds: 30,
        bpm: 100,
        notes: [
          { timestamp: 0.0, midi: 28, duration: 1.0 }, // E1
          { timestamp: 1.0, midi: 33, duration: 1.0 }, // A1
        ],
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.song.title).toBe('Música Trial Oficial');
    expect(body.tab.instrument).toBe('bass');
    expect(body.confidence).toBeDefined();
    expect(body.confidence.provenance).toBe('AUDIO_SPECTRAL_AUTOCORRELATION');
    expect(body.confidence.notesDetected).toBe(2);
    expect(typeof body.confidence.score).toBe('number');
  });

  it('V-02: conversão sem áudio e sem notas é recusada (400) e NÃO consome análise', async () => {
    const send = (body: object) => fetch(`${BASE_URL}/api/music/convert`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...USER }, body: JSON.stringify(body),
    });
    const empty = await send({ title: 'Áudio Silencioso', artist: 'Sem Notas', instrument: 'guitar', durationSeconds: 10, bpm: 120, notes: [] });
    expect(empty.status).toBe(400);
    expect((await empty.json()).reasonCode).toBe('NO_MUSICAL_CONTENT');
    // a cota gratuita continua disponível
    const real = await send({ title: 'Agora com nota', instrument: 'guitar', durationSeconds: 10, bpm: 120, notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] });
    expect(real.status).toBe(200);
  });

  it('GET /api/songs suporta paginação e filtros reais', async () => {
    // Músicas de sistema em quarentena não são listadas para o público: usa uma música do próprio usuário
    const regRes0 = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `pager_${Date.now()}@ontabs.app`, password: 'password123' }),
    });
    const reg = { token: sessionFromHeaders(regRes0.headers) };
    await fetch(`${BASE_URL}/api/music/convert`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders(reg.token) },
      body: JSON.stringify({ title: 'Música para paginação', notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }),
    });
    const res = await fetch(`${BASE_URL}/api/songs?page=1&pageSize=5`, { headers: { ...authHeaders(reg.token) } });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items).toBeInstanceOf(Array);
    expect(body.total).toBeGreaterThanOrEqual(1);
    expect(body.page).toBe(1);
    expect(body.pageSize).toBe(5);
    expect(body.totalPages).toBeGreaterThanOrEqual(1);
  });

  it('Isolamento de segurança: usuário comum não pode excluir música de outro usuário', async () => {
    // Registra usuário A e cria uma música
    const resUserA = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `user_a_${Date.now()}@ontabs.app`, password: 'password123' }),
    });
    const tokenA = sessionFromHeaders(resUserA.headers);

    const createRes = await fetch(`${BASE_URL}/api/music/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(tokenA) },
      body: JSON.stringify({ title: 'Música Privada do Usuário A', notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }),
    });
    const songAId = (await createRes.json()).song.id;

    // Registra usuário B
    const resUserB = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `user_b_${Date.now()}@ontabs.app`, password: 'password123' }),
    });
    const tokenB = sessionFromHeaders(resUserB.headers);

    // Usuário B tenta deletar música do Usuário A
    const deleteRes = await fetch(`${BASE_URL}/api/songs/${songAId}`, {
      method: 'DELETE',
      headers: { ...authHeaders(tokenB) },
    });

    expect(deleteRes.status).toBe(403);
    const errBody = await deleteRes.json();
    expect(errBody.error).toContain('não autorizada');

    // Confirma que a música ainda existe para o proprietário legítimo (Usuário A)
    const getRes = await fetch(`${BASE_URL}/api/songs/${songAId}`, {
      headers: { ...authHeaders(tokenA) },
    });
    expect(getRes.status).toBe(200);

    // Proteção IDOR: Usuário B ou anônimo não podem ler a música privada do Usuário A (HTTP 403)
    const getBRes = await fetch(`${BASE_URL}/api/songs/${songAId}`, {
      headers: { ...authHeaders(tokenB) },
    });
    expect(getBRes.status).toBe(403);

    const getAnonRes = await fetch(`${BASE_URL}/api/songs/${songAId}`);
    expect(getAnonRes.status).toBe(401); // Diretiva 011: anônimo nem chega à autorização do recurso
  });

  it('POST /api/connectors/resolve valida links externos e bloqueia SSRF', async () => {
    // Caso válido YouTube
    const ytRes = await fetch(`${BASE_URL}/api/connectors/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...USER },
      body: JSON.stringify({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }),
    });
    expect(ytRes.status).toBe(200);
    const ytBody = await ytRes.json();
    expect(ytBody.provider).toBe('youtube');
    expect(ytBody.id).toBe('dQw4w9WgXcQ');

    // Tentativa de SSRF
    const ssrfRes = await fetch(`${BASE_URL}/api/connectors/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...USER },
      body: JSON.stringify({ url: 'http://169.254.169.254/latest/meta-data' }),
    });
    expect(ssrfRes.status).toBe(400);
    const ssrfBody = await ssrfRes.json();
    expect(ssrfBody.error).toMatch(/endereços locais ou de rede privada/i);
  });

  it('POST /api/plans/select rejeita ativação de plano pago sem gateway real (402)', async () => {
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `billing_test_${Date.now()}@ontabs.app`, password: 'password123' }),
    });
    const token = sessionFromHeaders(regRes.headers);

    // Tenta selecionar plano pro sem gateway de pagamento
    const selectProRes = await fetch(`${BASE_URL}/api/plans/select`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
      },
      body: JSON.stringify({ planCode: 'pro' }),
    });

    expect(selectProRes.status).toBe(402);
    const body = await selectProRes.json();
    expect(body.code).toBe('PAYMENT_GATEWAY_NOT_CONFIGURED');

    // Selecionar plano free é permitido (200)
    const selectFreeRes = await fetch(`${BASE_URL}/api/plans/select`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
      },
      body: JSON.stringify({ planCode: 'free' }),
    });

    expect(selectFreeRes.status).toBe(200);
    const freeBody = await selectFreeRes.json();
    expect(freeBody.user.planCode).toBe('free');
  });

  it('GET /api/catalog retorna catálogo soberano verificado com ativos expandidos e metadados de direitos', async () => {
    const res = await fetch(`${BASE_URL}/api/catalog`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.version).toBe('1.0.0');
    // Público: só obras com base documental de direitos (política da Diretiva 005 §4)
    expect(data.totalAssets).toBeGreaterThanOrEqual(5);
    expect(data.assets.every((a: any) => a.publicationPolicy?.publiclyListable === true)).toBe(true);
    expect(data.collectionsCount).toBeDefined();

    // Filtro por coleção (admin, incluindo restritos: os registros originais seguem íntegros)
    const resDemo = await fetch(`${BASE_URL}/api/catalog?collection=public_demo&includeRestricted=1`, { headers: adminHeaders(testDb) });
    expect(resDemo.status).toBe(200);
    const demoData = await resDemo.json();
    expect(demoData.totalAssets).toBeGreaterThanOrEqual(5);
    expect(demoData.assets.every((a: any) => a.targetCollection === 'public_demo')).toBe(true);
  });

  it('POST /api/media/validate aceita MP3 autêntico com ID3 e rejeita arquivo mascarado com erro descritivo', async () => {
    // 1. Buffer MP3 autêntico com ID3v2
    const mp3Buf = Buffer.concat([
      Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x20]),
      Buffer.alloc(0x20),
      // Diretiva 006 (A14): o validador agora exige quadros MPEG reais após a tag ID3
      Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(413),
      Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(413),
    ]);

    const validRes = await fetch(`${BASE_URL}/api/media/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...USER },
      body: JSON.stringify({
        filename: 'solo_guitarra.mp3',
        dataBase64: mp3Buf.toString('base64'),
      }),
    });

    expect(validRes.status).toBe(200);
    const validData = await validRes.json();
    expect(validData.isValid).toBe(true);
    expect(validData.detectedFormat).toBe('mp3');
    expect(validData.reasonCode).toBe('ACCEPTED_SAFE');
    expect(validData.sanitizedFilename).toBe('solo_guitarra.mp3');

    // 2. Arquivo falso/mascarado (texto renomeado para .mp3)
    const spoofBuf = Buffer.from('ESTE E UM ARQUIVO DE TEXTO E NAO UM MP3');
    const spoofRes = await fetch(`${BASE_URL}/api/media/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...USER },
      body: JSON.stringify({
        filename: 'falso_audio.mp3',
        dataBase64: spoofBuf.toString('base64'),
      }),
    });

    expect(spoofRes.status).toBe(400);
    const spoofData = await spoofRes.json();
    expect(spoofData.isValid).toBe(false);
    expect(spoofData.reasonCode).toBe('SIGNATURE_MISMATCH');
    expect(spoofData.error).toContain('Assinatura binária do arquivo não corresponde');
  });

  it('GET /api/tabs/:id protege contra IDOR em tablaturas privadas e permite acesso a tablaturas do sistema', async () => {
    // 1. Tablatura de sistema SEM direitos verificados: indisponível ao público (451), visível ao admin
    expect((await fetch(`${BASE_URL}/api/tabs/tab_demo_canon_rock`)).status).toBe(401);
    expect((await fetch(`${BASE_URL}/api/tabs/tab_demo_canon_rock`, { headers: USER })).status).toBe(451);
    const demoTabRes = await fetch(`${BASE_URL}/api/tabs/tab_demo_canon_rock`, { headers: adminHeaders(testDb) });
    expect(demoTabRes.status).toBe(200);
    const demoTab = await demoTabRes.json();
    expect(demoTab.id).toBe('tab_demo_canon_rock');
    expect(demoTab.userId).toBe('system');

    // 2. Cria usuário e tablatura privada
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `tab_owner_${Date.now()}@ontabs.app`, password: 'password123' }),
    });
    const token = sessionFromHeaders(regRes.headers);

    const convRes = await fetch(`${BASE_URL}/api/music/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
      body: JSON.stringify({ title: 'Tablatura Secreta de Guitarra', notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }),
    });
    const { tab } = await convRes.json();
    expect(tab.id).toBeDefined();

    // Proprietário lê com sucesso
    const ownerRes = await fetch(`${BASE_URL}/api/tabs/${tab.id}`, {
      headers: { ...authHeaders(token) },
    });
    expect(ownerRes.status).toBe(200);
    expect((await ownerRes.json()).id).toBe(tab.id);

    // Visitante anônimo tem acesso negado (403)
    const anonRes = await fetch(`${BASE_URL}/api/tabs/${tab.id}`);
    expect(anonRes.status).toBe(401);
    expect((await anonRes.json()).error).toContain('Faça login');

    // Outro usuário registrado tem acesso negado (403)
    const otherUserRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `tab_intruder_${Date.now()}@ontabs.app`, password: 'password123' }),
    });
    const intruderToken = sessionFromHeaders(otherUserRes.headers);

    const intruderRes = await fetch(`${BASE_URL}/api/tabs/${tab.id}`, {
      headers: { ...authHeaders(intruderToken) },
    });
    expect(intruderRes.status).toBe(403);
  });

  it('POST /api/music/convert suporta idempotência estrita via Idempotency-Key sem duplicar registros ou cotas', async () => {
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `idemp_user_${Date.now()}@ontabs.app`, password: 'password123' }),
    });
    const token = sessionFromHeaders(regRes.headers);
    const { user } = await regRes.json();

    const idempotencyKey = `idemp_key_${Date.now()}_abc`;
    const payload = {
      title: 'Solo Épico Idempotente',
      artist: 'Guitar Master',
      instrument: 'guitar',
      durationSeconds: 30,
      bpm: 128,
      notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }],
    };

    // 1. Primeira execução: processa e cria registros
    const initialSongsCount = testDb.listSongs({}).total;
    const res1 = await fetch(`${BASE_URL}/api/music/convert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    expect(res1.status).toBe(200);
    const data1 = await res1.json();
    expect(data1.success).toBe(true);
    expect(data1.song.title).toBe('Solo Épico Idempotente');
    const songId = data1.song.id;
    const tabId = data1.tab.id;

    // Verifica que 1 música foi adicionada
    expect(testDb.listSongs({}).total).toBe(initialSongsCount + 1);
    const userAfterFirst = testDb.findUserById(user.id);
    const analysesAfterFirst = userAfterFirst?.analysesThisMonth || 0;
    expect(analysesAfterFirst).toBe(1);

    // 2. Segunda execução idêntica com a MESMA chave de idempotência
    const res2 = await fetch(`${BASE_URL}/api/music/convert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    expect(res2.status).toBe(200);
    expect(res2.headers.get('idempotent-replayed')).toBe('true');
    expect(res2.headers.get('x-cache-lookup')).toBe('HIT');
    const data2 = await res2.json();

    // Confirma que retorna exatamente a mesma música e tablatura
    expect(data2.song.id).toBe(songId);
    expect(data2.tab.id).toBe(tabId);
    expect(data2.job.resultTabId).toBe(tabId);

    // Confirma que NÃO criou registro duplicado no banco
    expect(testDb.listSongs({}).total).toBe(initialSongsCount + 1);

    // Confirma que NÃO incrementou contagem de análises novamente
    const userAfterSecond = testDb.findUserById(user.id);
    expect(userAfterSecond?.analysesThisMonth).toBe(analysesAfterFirst);
  });

  it('POST /api/music/convert rejeita reuso de Idempotency-Key com payload divergente (HTTP 409 Conflict)', async () => {
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `idemp_conflict_${Date.now()}@ontabs.app`, password: 'password123' }),
    });
    const token = sessionFromHeaders(regRes.headers);

    const idempotencyKey = `conflict_key_${Date.now()}`;
    const payload1 = {
      title: 'Versão Original',
      bpm: 100,
      notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }],
    };
    const payload2 = {
      title: 'Versão Modificada com Mesmo Key',
      bpm: 160,
      notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }],
    };

    // Primeira requisição com payload 1
    const res1 = await fetch(`${BASE_URL}/api/music/convert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload1),
    });
    expect(res1.status).toBe(200);

    // Segunda requisição com mesma chave mas payload 2 (divergente)
    const res2 = await fetch(`${BASE_URL}/api/music/convert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(token),
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload2),
    });

    expect(res2.status).toBe(409);
    const data2 = await res2.json();
    expect(data2.error).toContain('Conflito de idempotência');
    expect(data2.idempotencyKey).toBe(idempotencyKey);
  });

  describe('Gate J.4B.4 (revisto na Diretiva 011): identidade vem só da sessão', () => {
    // Antes este bloco testava os "namespaces" de visitante (X-Visitor-Id). Sem modo visitante, o que importa é:
    // nenhum valor de X-Visitor-Id cria ou lê recurso, e o corpo nunca forja dono nem papel.
    it('1–3, 9. Qualquer X-Visitor-Id (aleatório, system, reservado, vazio, malformado, longo) sem sessão recebe 401', async () => {
      for (const v of [`vis_${Date.now()}`, 'system', 'admin', 'owner', 'root', 'public', '', '../../etc/passwd<script>', 'x'.repeat(5000)]) {
        const r = await fetch(`${BASE_URL}/api/music/convert`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': v },
          body: JSON.stringify({ title: 'spoof', notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }),
        });
        expect(r.status).toBe(401);
        expect((await fetch(`${BASE_URL}/api/songs`, { headers: { 'X-Visitor-Id': v } })).status).toBe(401);
      }
      expect(testDb['data'].songs.filter((x: { userId: string }) => !x.userId.startsWith('usr_') && !x.userId.startsWith('system')).length).toBe(0);
    });

    it('4–5, 10. userId/role no corpo não forjam titularidade; reenvio por outra conta não muda o dono', async () => {
      const reg = async (tag: string) => sessionFromHeaders((await fetch(`${BASE_URL}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${tag}_${Date.now()}@ontabs.app`, password: 'password123' }) })).headers);
      const a = await reg('own_a');
      const b = await reg('own_b');
      const conv = await fetch(`${BASE_URL}/api/music/convert`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders(a) },
        body: JSON.stringify({ title: 'Minha', userId: 'system', role: 'admin', notes: [{ timestamp: 0.5, midi: 60, duration: 0.5 }] }),
      });
      expect(conv.status).toBe(200);
      const { song, tab } = await conv.json();
      expect(song.userId).toMatch(/^usr_/);
      expect(song.userId).not.toBe('system');
      const hijack = await fetch(`${BASE_URL}/api/tabs`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders(b) }, body: JSON.stringify({ ...tab, title: 'pwned', userId: song.userId }) });
      expect(hijack.status).toBe(403);
      expect((await fetch(`${BASE_URL}/api/songs/${song.id}`, { headers: authHeaders(b) })).status).toBe(403);
      expect(testDb.getSong(song.id)!.userId).toBe(song.userId);
    });

    it('6–7. Catálogo de sistema segue a política de publicação para usuários logados (451 sem direitos)', async () => {
      expect((await fetch(`${BASE_URL}/api/songs/song_demo_canon_rock`, { headers: USER })).status).toBe(451);
      expect((await fetch(`${BASE_URL}/api/tabs/tab_demo_canon_rock`, { headers: USER })).status).toBe(451);
    });
  });
});
