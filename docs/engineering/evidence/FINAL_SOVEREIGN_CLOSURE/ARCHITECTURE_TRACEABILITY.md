# Rastreabilidade: requisito → implementação → teste → evidência

Fonte completa, com as dimensões B/V/I/D: `../ONTABS_MASTER_EVOLUTIONARY_CLOSURE/REQUIREMENTS_REGISTRY.md`. Esta tabela liga cada requisito crítico ao código e à prova.

| Requisito | Implementação | Teste | Evidência |
|---|---|---|---|
| Duplo clique → app + túnel; túnel não derruba o local | `scripts/start_tunnel.ps1` (estágios `LOCAL_STARTUP`/`QUICK_TUNNEL_STARTUP`, Job Object, porta) | `redTeamDirective007` RT-01 (estrutura); validação nativa 08–11 | Passo 1 da homologação |
| Só o backend (build) é publicado | `start_tunnel.ps1` `--url http://127.0.0.1:$Port`; `routes.ts` `tryServeStatic` | RT-01, M-05 | `raw_cloud_linux/` |
| Autenticação, autorização, titularidade | `src/server/routes.ts` | bffAdversarial005, bffDirective006, adminAuthorization, M-16/17/18; WF-05 | `raw_cloud_linux/ops/*security.json` |
| Upload até 30 MB íntegro; sem abuso de memória | `routes.ts` (`maxBodyBytesFor`, `rejectOversizedBody`, concorrência), `conversionService.ts` | M-01/02/11; `scripts/audit/uploadLimitsE2E.ts` | `../ONTABS_MASTER_EVOLUTIONARY_CLOSURE/cloud_linux/round3_verification_fixes/upload/` |
| Exclusão apaga registros e arquivos | `routes.ts` (`deleteSongAudioFiles`, exclusão de conta), `db.ts` | M-14, bffDirective006 | — |
| Cota correta (sem consumo indevido; reinício mensal) | `accessStateMachine.ts`, `routes.ts` (`NO_MUSICAL_CONTENT`, `nextAnalysesCount`) | accessStateMachine, serverIntegration V-02 | — |
| Promessas = capacidades; síntese nunca como gravação | páginas, `PlayScreen`, `OfficialRecordingModal`, `ComparativeAudioDemonstrator` | productClaims, audioSourcePill; WF-03 | `raw_cloud_linux/ops/*claims.json` |
| Responsividade e acessibilidade | `global.css`, `utilities-subset.css` (gerado), `Navigation`, `TabViewerPage`, `SynchronizedTabPlayer` | WF-04 (30 combinações) | `raw_cloud_linux/ops/*a11y.json` |
| Backup e restauração | `scripts/ops/ontabs-ops.mts` WF-06/07 | `scripts/ops/__tests__` | `raw_cloud_linux/ops/*backup.json`, `*restore-verify.json` |
| Verificação não toca dados reais | `db.ts` `ONTABS_DB_PATH`, `routes.ts` `uploadsRootDir()`, `startIsolatedBackend` | md5 do banco antes e depois; upload na pasta isolada | FINAL_FINDINGS_REGISTER F-01 |
| Entrega íntegra | `manifest_hash.ps1`, `deliver_git.ps1`, `git_delivery_manifest.txt` | revisão; validação nativa | DELIVERY_MANIFEST.md |

**Contratos entre camadas reconciliados nesta fase:**
- **Frontend ↔ BFF:** regra de senha 8; `X-Visitor-Id` no login e no cadastro; mensagens 413/502/503.
- **BFF ↔ motores:** afinação por instrumento.
- **BFF ↔ persistência:** tab importada vira música; exclusão de mídia; contagem mensal.
