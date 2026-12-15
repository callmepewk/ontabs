# D011 — Rastreabilidade da implementação

**Base:** `bf10366` (candidato da D008–D010, preservado). **Branch:** `product/d011-reality-recovery`.
**Commits:** `c466164` (implementação), `f400ea1` (rodada 1 do Red Team), `ceeb1f2` (rodada 2), `424cd6a` (rodada 3), `53e2410` (rodada 4), e o commit final com estes documentos/evidências (SHA no `FINAL_PRODUCT_ACCEPTANCE.md`). Nenhum `git add .`; nenhum push, merge ou deploy.

## 1. Requisito → arquivos

| Requisito D011 | Arquivos | Testes | Evidência |
|---|---|---|---|
| Autenticação de verdade (servidor + front) | `src/server/routes.ts` (`isProtectedPagePath`, `isProtectedApiPath`, 302/401, status anônimo), `src/components/RequireAuth.tsx`, `src/App.tsx`, `src/pages/LoginPage.tsx`, `src/pages/RegisterPage.tsx`, `src/pages/NotFoundPage.tsx` | `directive011AuthDemo` A-01..A-03, RT-F04, RT-F09; `routeCoverageList.test.ts`; 7 testes antigos migrados de "visitante" para "sessão" | AUTH-01/02/05, rotas 34/34 |
| Sair da conta | `src/components/Navigation.tsx` (`LogoutButton`, barra relê a sessão), `src/pages/SettingsPage.tsx` | — | AUTH-05 |
| Conta demo permanente e isolada | `src/server/demoAccount.ts`, `src/server/server.ts`, `src/server/db.ts` (`isDemo`, `countTabsByUser`, auditoria `DEMO_LOGIN`/`DEMO_RESET`), `src/server/routes.ts` (restrições, tetos, IDs reservados, e-mails sósias) | D-01..D-08, RT-F03/05/06/07/08/11 | AUTH-03/04, NAV-01, `restart_persistence.json` |
| Braço do instrumento (no lugar do "teclado") | `src/components/Fretboard.tsx`, `src/features/play/PlayScreen.tsx`, `src/features/play/types.ts`, `src/features/play/components/LearnModeTabs.tsx`, `src/pages/TabViewerPage.tsx`, `src/pages/PlayPage.tsx` | `fretboard.test.tsx` | TAB-01, PLAY-01, PLAYPAGE-01 |
| Modo jogo com teclas corretas | `src/features/play/gamepadManager.ts` (`laneKeys`), `inputManager.ts`, `components/Highway.tsx`, `src/pages/SettingsPage.tsx` | `fretboard.test.tsx` | — |
| Conversão por ataque, baixo, polifonia, silêncio | `src/engine/noteSegmentation.ts`, `src/services/conversionService.ts`, `src/server/routes.ts` (`audioChords`, `polyphonicSegments`, 422, `analysis`), `src/server/db.ts`, `src/types/domain.ts`, `src/pages/ConverterPage.tsx`, `src/pages/TabViewerPage.tsx` | `noteSegmentation.test.ts` (24), D-08, RT-F08 | CONV-01..04 |
| Acordes: identificar, editar, tocar, persistir | `src/engine/chordsFromNotes.ts`, `src/components/SynchronizedTabPlayer.tsx`, `src/server/routes.ts` (acordes na conversão), `src/engine/universalMusicEngine.ts` | `chordsFromNotes.test.ts` (8) | CONV-01, EDIT-01, PERSIST-01 |
| Playback: afinação real, velocidade sem salto, loop útil, volume real, erro de salvar visível, alternador funcional | `src/components/SynchronizedTabPlayer.tsx` | `SynchronizedTabPlayer.test.tsx` | PLAY-01..05, EXPORT-01 |
| Remover dados fabricados | `src/services/conversionService.ts`, `src/services/musicService.ts`, `src/engine/universalMusicEngine.ts`, `src/pages/PlayPage.tsx`, `src/features/play/components/HUD.tsx`, `src/features/play/components/SynchronizedLyricsWidget.tsx`, `src/pages/ConverterPage.tsx`, `src/pages/HomePage.tsx` | — | capturas `play_*`, `05_page_play.png` |
| Automação e QA | `scripts/ops/ontabs-ops.mts` (WF-10 `demo`, WF-11 `e2e`, WF-12 `full-qa`), `scripts/e2e/d011ProductJourney.mjs`, `scripts/e2e/d011RouteCoverage.mjs` | `scripts/ops/__tests__` | `ontabs-ops e2e` PASS |
| QA no Windows e pelo túnel, sem tocar nos dados reais | `scripts/validate_native_windows.ps1` (07b, 07c, 08 com jornada pelo túnel, 14, banco temporário), `scripts/start_tunnel.ps1` (jornada pela URL pública em `-TestOnly` quando pedida) | `launcherDirective011.test.ts` | pendente: execução no Windows |

## 2. Arquivos alterados (`git diff --name-status bf10366..53e2410`, sem a pasta de evidências — mesma lista de `f400ea1`; `ceeb1f2`/`424cd6a`/`53e2410` só mudaram arquivos já listados)

Novos (A): `scripts/e2e/d011ProductJourney.mjs`, `scripts/e2e/d011RouteCoverage.mjs`, `src/components/Fretboard.tsx`, `src/components/RequireAuth.tsx`, `src/components/__tests__/fretboard.test.tsx`, `src/components/__tests__/routeCoverageList.test.ts`, `src/engine/__tests__/chordsFromNotes.test.ts`, `src/engine/__tests__/noteSegmentation.test.ts`, `src/engine/chordsFromNotes.ts`, `src/engine/noteSegmentation.ts`, `src/pages/NotFoundPage.tsx`, `src/server/__tests__/directive011AuthDemo.test.ts`, `src/server/__tests__/launcherDirective011.test.ts`, `src/server/demoAccount.ts`.

Modificados (M): `scripts/ops/ontabs-ops.mts`, `scripts/start_tunnel.ps1`, `scripts/validate_native_windows.ps1`, `src/App.tsx`, `src/components/Navigation.tsx`, `src/components/SynchronizedTabPlayer.tsx`, `src/engine/universalMusicEngine.ts`, `src/features/play/PlayScreen.tsx`, `src/features/play/components/HUD.tsx`, `src/features/play/components/Highway.tsx`, `src/features/play/components/LearnModeTabs.tsx`, `src/features/play/components/SynchronizedLyricsWidget.tsx`, `src/features/play/gamepadManager.ts`, `src/features/play/inputManager.ts`, `src/features/play/types.ts`, `src/pages/ConverterPage.tsx`, `src/pages/HomePage.tsx`, `src/pages/LoginPage.tsx`, `src/pages/PlayPage.tsx`, `src/pages/RegisterPage.tsx`, `src/pages/SettingsPage.tsx`, `src/pages/TabViewerPage.tsx`, `src/server/__tests__/bffAdversarial005.test.ts`, `src/server/__tests__/bffDirective006.test.ts`, `src/server/__tests__/masterClosureRegressions.test.ts`, `src/server/__tests__/referentialIntegrity.test.ts`, `src/server/__tests__/securityHardening.test.ts`, `src/server/__tests__/serverIntegration.test.ts`, `src/server/__tests__/sessionCookieCsrf.test.ts`, `src/server/db.ts`, `src/server/routes.ts`, `src/server/server.ts`, `src/services/conversionService.ts`, `src/services/musicService.ts`, `src/types/domain.ts`.

Não commitados de propósito: `tsconfig.*.tsbuildinfo` (gerados pelo build), `data/`, `uploads/`, `artifacts/`.

## 3. Testes antigos alterados (e por quê)

O modo "visitante" (usar o app sem conta, com dados por `X-Visitor-Id`) foi encerrado pela D011. Testes que esperavam 200 para visitante passaram a esperar **401** e a usar sessão de usuário onde testavam outra coisa (IDOR, integridade, CSRF). Nenhuma asserção de segurança foi afrouxada; o Red Team registrou que o antigo caso "idempotência e cotas do visitante" saiu sem equivalente — ele testava um modo que não existe mais.
