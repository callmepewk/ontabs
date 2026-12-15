# D011 — Autenticação e conta demo

## 1. Modelo de autenticação (agora)

| Camada | Regra | Código |
|---|---|---|
| Páginas (servidor) | GET/HEAD sem sessão em `/converter`, `/play`, `/library`, `/setlists`, `/settings`, `/configuracoes`, `/tab`, `/app` (e subcaminhos) → **302** `/login?next=<caminho>` antes de servir o SPA | `isProtectedPagePath()` em `src/server/routes.ts` |
| APIs (servidor) | Sem sessão em `/api/songs`, `/api/tabs`, `/api/setlists`, `/api/practice`, `/api/media`, `/api/music`, `/api/connectors`, `/api/account`, `/api/entitlement/consume-free` → **401** `AUTH_REQUIRED` | `isProtectedApiPath()` |
| Front | `RequireAuth` em todas as rotas do app (mensagem "Verificando sua sessão…" e redirecionamento) | `src/components/RequireAuth.tsx` |
| Redirecionamento pós-login | `safeNextPath()` só aceita caminho interno (`/x`), recusa `//host`, `/\host`, esquemas | `RequireAuth.tsx`, `fretboard.test.tsx` |
| Sessão | Inalterada (RT-06): cookie HttpOnly `ontabs_session`, CSRF por cabeçalho + cookie legível, checagem de Origin, expiração deslizante 7 d com teto de 30 d | `sessionCookies.ts` |
| Logout | Botão "Sair da conta" → `POST /api/auth/logout` (encerra a sessão no servidor) | `Navigation.tsx` |
| Públicas | `/`, `/login`, `/register`, `/planos`, `/api/health`, `/api/auth/*`, `/api/plans`, catálogo público | — |

Regra de projeto: um front que esconde a página **não** é proteção. A asserção de E2E (AUTH-02) consulta as APIs diretamente sem sessão e exige 401.

## 2. Conta demo permanente

| Item | Valor/comportamento |
|---|---|
| Credenciais | `demo@ontabs.local` / `1234` — **públicas por definição** (aparecem na tela de login) |
| Provisionamento | `ensureDemoAccount()` roda a **cada inicialização** do servidor (`server.ts`), antes de abrir a porta. Idempotente: `CREATED` na primeira vez, `RECONCILED` depois. Desligável com `ONTABS_DEMO_ACCOUNT=0`. Não depende de hostname (funciona igual em `localhost` e na URL do túnel, qualquer que seja). |
| Senha | Hash pelo mesmo `hashPassword` das contas reais; se a senha guardada não confere com `1234`, é re-hasheada. Nunca texto puro (`demo check` verifica que não existe campo `password`). |
| Reconciliação | Força `role: user`, `isDemo: true`, plano Pro ativo, status ativo; remove `emailVerifiedAt` (a verificação de e-mail é o caminho que promove e-mails de administrador). **Não sobrescreve** edições do usuário demo nos exemplos (provado: edição sobreviveu ao reinício, `restart_persistence.json`). |
| Conta real com o mesmo e-mail | Se existir um usuário com esse e-mail que **não** é a demo: `CONFLICT_REAL_ACCOUNT` — nada é alterado, e essa conta **não** recebe as restrições da demo (só `isDemo`/id fixo contam). |
| Cadastro | `POST /api/auth/register` com o e-mail demo **ou um sósia dele** (ponto final, caracteres invisíveis, largura total, letras cirílicas/gregas) → 409 `EMAIL_RESERVED`. |
| Privilégios | Nunca admin: troca de papel e bootstrap não elevam a demo; endpoints `/api/admin/*` → 403. |
| Bloqueios (403 `DEMO_RESTRICTED`) | excluir conta, trocar plano, pedir/confirmar verificação de e-mail, "sair de todos os aparelhos" (a conta é compartilhada) |
| Limites | 20 músicas (mesmo com o plano Pro de 200); 40 tablaturas; 5000 notas por tablatura e 20 000 no total da conta (na conversão e ao salvar); **6 MB no total de tudo que a conta guarda no banco** (músicas, tabs — inclusive exemplos sobrescritos —, repertórios, prática, idempotência); 10 repertórios; 500 registros de prática; 10 conversões/hora; login demo 30/hora; validação de mídia 30/hora (agora para todos). IDs `song_demo_*`/`tab_demo_*`/`setlist_demo_*` reservados. Tab com música inexistente → 404 (para todos) |
| Auditoria | Cada login demo grava `DEMO_LOGIN` no log de auditoria encadeado |
| Isolamento | É uma conta comum para fins de autorização: só enxerga os próprios dados (mesmas regras anti-IDOR das contas reais) |
| Dados de exemplo (originais, sem direitos de terceiros) | "Progressão C–G–Am–F (dedilhado)" guitarra 80 BPM com acordes; "Riff na pentatônica de Mi menor" guitarra 96 BPM; "Linha de baixo I–V–vi–IV" baixo 4 cordas 90 BPM; repertório "Ensaio de demonstração"; 1 registro de prática |
| Reset | `npx tsx scripts/ops/ontabs-ops.mts demo reset --yes [--port N]` — recusa com o OnTabs respondendo na 3001 (ou na porta indicada), mesmo com `--db`; grava `DEMO_RESET` na auditoria; copia o banco com SHA-256 antes; remove **só** registros do usuário `usr_demo_qa` e áudios cujo nome é exatamente `<songId da demo>.<ext>`; reprovisiona. Provado em cópia dos dados reais: usuários/músicas/tabs/repertórios de outras contas idênticos antes e depois (57/56/87/3). |
| Verificação | `npx tsx scripts/ops/ontabs-ops.mts demo check` (só leitura) |

## 3. Testes e evidências

- `src/server/__tests__/directive011AuthDemo.test.ts` (22) — A-01 (302 nas páginas), A-02 (matriz 401), A-03 (logout bloqueia de novo), D-01..D-08 (provisionamento idempotente, reconciliação, conflito com conta real, e-mail reservado, restrições, auditoria, teto de 20, reset isolado, acordes na conversão) RT-F03..F11, RT-R3-01, RT-R4-01 e RT-R4-02 (achados do Red Team).
- E2E: AUTH-01..05 em `journey_cloud/journey.json`; cobertura de rotas visitante × demo em `routes_cloud/route_coverage.json`.
- Passada adversarial HTTP existente: 37/37 (backend isolado).
