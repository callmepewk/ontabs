# Diretiva 007 — manifesto de arquivos (SHA-256)

Antes = SHA-256 truncado (16 hex) da linha de base de 247 arquivos (seu PC = nuvem). Depois = SHA-256 completo.

## Modificados (15)

| Arquivo | Antes | Depois |
|---|---|---|
| `src/components/ActiveListenerWidget.tsx` | `49d406bebd2b6e7e` | `eeb6bd1092ba28b28611cbbc5ef0b0258301bbec0e4f9c89686e2a4ba62808fa` |
| `src/components/ChordDiagramWidget.tsx` | `293550f9d266deff` | `8d7ed6e532f40ec70bd13bec6fae78746d703db42a2338f69f4e72d19b9883d2` |
| `src/components/StrummingPatternWidget.tsx` | `ed22218a493983a8` | `68dc1a20cdefc3df598b44ecca794b4347b6f885cab9f81507bf006a88edc59b` |
| `src/engine/__tests__/audioAnalysisIntegration.test.ts` | `8c5b1465d0962710` | `3ef698dbf1e616a6b7c2af45d1d81fb690a2d1eedf7f1fb5794961958ca5bea8` |
| `src/engine/__tests__/instrumentArrangementAndCompliance.test.ts` | `5d56568eaf1d7230` | `9d7d4930a3ff5a7ff29f522364ec24c7f1b3ad11a14e4f5224da7189e7164d2f` |
| `src/engine/__tests__/strummingAndAntithesis.test.ts` | `6cf3b285c2e4666c` | `1843e16efe66a5b9c89ab64c64efcd1849dba7483e0005e1d2fa605a12cfaf32` |
| `src/engine/__tests__/strummingDerivation.test.ts` | `2dc5ff494117c705` | `1ff022b007fff29a6b9cb2a6b3c33f943188632c94caa70ec55273196e427a51` |
| `src/engine/activeListener.ts` | `cf8643d6899eb5fc` | `7294008cbc81f463682f47562455d33b962f0be78ae5a72e559369370e4c3497` |
| `src/engine/audioAnalysis.ts` | `2d9c32f4982a2cb9` | `daac66d509cbdb8a83a988c29cdddc4b3856849a225dbb4ddea517256ff89f40` |
| `src/engine/fretOptimization.ts` | `3df5373147ff97d8` | `14b29a3b01ce4464da6e5f237ee01d611a1efe11f06c32a48ea403afba4fefb3` |
| `src/engine/instrumentArrangementEngine.ts` | `55f4b39a2c30a531` | `dfe4456eb85e9291eece9098a63961a8fd34680f5cc89b2af3bfe58235b9f01f` |
| `src/engine/strummingPattern.ts` | `a0bbce0a188d5533` | `4cada9d45fc37db7f189eee8c0d3601826af2aa2bd167b84010dd12ba2e411c9` |
| `src/engine/tabExport.ts` | `46db912414d5cb6a` | `bde562cc289c2bcdd264442a44864b36ab22da086bbeef97e39f2eb2ef18706a` |
| `src/features/play/PlayScreen.tsx` | `31f9b5ff4ad00a57` | `7c47c7950cb16013d345b45d18ec836c03f11b25673a63db8060f70402b36e68` |
| `src/features/play/audioEngine.ts` | `cd61e3665e4949b2` | `7b6f74db6db24998cc64d4b250933cf697750bd425db1f9167feec6efb88b235` |

## Novos (8)

| Arquivo | SHA-256 |
|---|---|
| `mission-assurance-2027/D007_AUTOMATION_AND_AGENT_INVENTORY.md` | `9b45f93ed898a6675b2afa3d420f984d1b098438cdbb30fdc787c9b3ade02d76` |
| `mission-assurance-2027/D007_FUNCTIONAL_INVENTORY.md` | `67721747bd68c3f1afb5cf75f59ddf9ba65eddc967222db22be7ee306404c1de` |
| `mission-assurance-2027/D007_GATES_AND_LEDGER.md` | `b0680b7527ac3e9174ef297f79ab1e1ca603fd59449a3990e5d9724d7aa06af6` |
| `mission-assurance-2027/D007_MUSICAL_DOMAIN_MODEL_AND_INSTRUMENT_CONTRACTS.md` | `a4e8711d5c062d5e1929de1579a6157e5293bd13e347b38b49cdb4f96767a318` |
| `scripts/inventory/probeFunctionalInventory.mts` | `99684c1d0a1c1e1a0bca22c011b440550f62c280f6783773e2d6e9a7a29d0774` |
| `scripts/security/collect_windows_security_baseline.ps1` | `b9c0ba1cb424f3543d35288774a0cf1d2faee78241909628b1d308708d43ca78` |
| `scripts/verifyDirective007P1E2E.ts` | `c1953e2d8416a58b4f606467b76955b0be08aeacd1ee7abdcf66384d6d15cfe4` |
| `src/engine/__tests__/directive007MusicalCorrectness.test.ts` | `66ac740a882f9035324030ccef901ec77ef588ac341e129efac5eab5c70466be` |

## Evidências

| Arquivo | SHA-256 |
|---|---|
| `baseline_sha256_before_007.txt` | `fb8deeb02fe33f6a10f123b1f27cd63a875e66329d7355e3986c3bc68cc8f3f9` |
| `functional_probes_synthetic.json` | `01f9c71d63235be4fcc43a6b97bb3b02d8ef0c872c772a36c2e43d4665445926` |
| `functional_probes_synthetic_AFTER_P1.json` | `c59a32a18894d69bc96fb7481f0e31684af730e84cb6c9e82760d6a595944997` |
| `p1_tests_against_NEW_code.txt` | `c69e8b58974929596ad32e6fc825e737a7432498e6f103d6feffd0b3301db435` |
| `p1_tests_against_OLD_code.txt` | `44514607316648d42d74fa1bb2c90caa4a32c4c2ac9f07d4fa79452bd3d8a769` |
| `vitest_full_suite_cloud_linux.txt` | `4fd3562417ee0dd9ed890359bfec9ffdf6e44e289251957013c7353e68bfb441` |
| `e2e/01_pratica_guiada_drop_d.png` | `5c2c00aa06cdb5ce8e75665cdcd459b740cc9481f15ba76582345e819b3261d1` |
| `e2e/directive007_p1_e2e_report.json` | `abe857230adeec4f20adb4fdfdf28584fee565810c69ed4878d2406f22a35bc8` |

Apagados: 0. (`scripts/start_tunnel.ps1` não entra: é o arquivo da 005, inalterado; só ficou fora da linha de base por extensão.) Nenhum commit, push ou merge.
