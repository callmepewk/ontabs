# Diretiva 006 — manifesto de arquivos (SHA-256)

Antes = SHA-256 truncado (16 hex) da linha de base de 234 arquivos no seu PC (= nuvem). Depois = SHA-256 completo da versão entregue.

## Modificados (10)

| Arquivo | Antes (16 hex) | Depois |
|---|---|---|
| `src/engine/__tests__/exportFidelity.test.ts` | `8e27fb49f541e2d2` | `c82170b8983ccd2ff5f7c6b9d22f9879ff561fbbcbbcf2510773229d3eb1ee91` |
| `src/engine/tabExport.ts` | `5701aacfc4dc0760` | `46db912414d5cb6a52156d00089ce5ea7b66aec22b6fad4a0b6d775b887e338a` |
| `src/pages/ConverterPage.tsx` | `20549a81d4a6dc71` | `96e8bc06bc948b5cfafbe56d606c31ab2adfeaea1bfc1dfcb03833b88664a834` |
| `src/server/__tests__/bffAdversarial005.test.ts` | `c2a09b8206f1d322` | `2d87bae975f9d884feb50e244d03f4ea938425f0eb51b16a6f3a6d58d5c88169` |
| `src/server/__tests__/mediaValidator.test.ts` | `fc528bff0489fd6e` | `83986354297045a863868d3426f62b17db32e73d5d498f967e3bde8585b630ab` |
| `src/server/__tests__/serverIntegration.test.ts` | `51617fdc5558c00e` | `21081ea3d781cfa1c8bc812c13a8c420955a659f2f6acbaa4f155b2f0de2c5fc` |
| `src/server/db.ts` | `70447f448e616c08` | `b0ab237270c7c53de121d57f86324e4d9e8e2fd4855347a20073a25f612f6b96` |
| `src/server/mediaValidator.ts` | `410083d1bef0d608` | `e0b93443d4c6e199ccf2c26d33a9807b00605b4bd3bc51924e0d454acbd40081` |
| `src/server/requestGuards.ts` | `c0e42095f92c80f2` | `b7baf53ff1dca3d58ae6b819d3f4ac6649da211a746c2effb978d147859dd954` |
| `src/server/routes.ts` | `dbfb95b2b8f92cea` | `273b0b92c96b21b2f8470c34e10fa23edaa9bf0786955715dbd4ca34f659debd` |

## Novos (código e documentos)

| Arquivo | SHA-256 |
|---|---|
| `src/server/__tests__/bffDirective006.test.ts` | `82b709b77dbf86a7c5e786facfcf7e110c1541e92d85f97befa801eb12303d81` |
| `src/engine/musicXmlCodec.ts` | `bfd9ea95c5142e6956dc77ee4780dc547a2a38f591f34003d60267a034329717` |
| `src/engine/__tests__/musicXmlRoundTrip.test.ts` | `933d5a5bcb84038b4264ff3f0891cbc0c34a013b6733803944a08551da4569d0` |
| `scripts/verifyDirective006E2E.ts` | `b431e8ea3599fc14be9be296ffac621827a83e4409e469c81d028cdcc5437443` |
| `scripts/spikes/gp7_alphatab_spike.mts` | `4bab3a51bfdce505a0e2630d9c07f9f84878a959841c04946b8c602b2ff7114c` |
| `scripts/benchmarks/engineRuntimeBenchmark.mts` | `262df23b334837176139d6d0aed10a4939a31fdd97f510ee8c7e9952f42f8d78` |
| `mission-assurance-2027/DIRECTIVE_006_EXECUTION_LEDGER.md` | `a1ad9a4a72bbf764532eb608c4e4cf455835ed5a0961f411c698241ca0cb538e` |
| `mission-assurance-2027/FORMAT_LOSS_MATRIX.md` | `9151e0879d60f59d408c0d6a7386aa64b91ffd8c20b9cc0fee103fe4f7770ef3` |
| `mission-assurance-2027/CATALOG_DECISION_REPORT_HD.md` | `ae7ec66771069f2d89a32a6a37862d18707279752e26f7b0d668c6b50bac3c29` |
| `mission-assurance-2027/LOCAL_FIRST_OPERATION_MAP.md` | `9c1a1d64235c210f970de077eae1b4199511e43d602fa7633fe75b6ccc4551a4` |
| `mission-assurance-2027/R005_PHYSICAL_VALIDATION_PROTOCOL.md` | `90fae3d309ba058a608d93d45bc61857ff2f023d80c63286e6059dddf518001a` |
| `docs/engineering/DATA_LIFECYCLE_AND_RETENTION.md` | `f2df022ab6d61f0e6a8e6d8dc6c18088c31aa81f6f9007185d3b32b2459a14de` |

## Evidências (pasta `docs/engineering/evidence/2026-12-11_directive006`)

| Arquivo | SHA-256 |
|---|---|
| `adversarial_A7_A9_A11_against_PRE005_code_HEAD_1350deb.txt` | `80ae66f530cfc9695595f838c154da1df68e492424ff2a5fc899c1f2de6db63f` |
| `adversarial_against_NEW_code.txt` | `23dcdf765eff9d39da947d207aaba45a273f20938ad2e7bd70ed2a628b667e29` |
| `adversarial_against_OLD_code.txt` | `0cbb2a3ea90c4e91f1d86d7c7f5e19d6f96357fa79376c65ab237d27a721d43c` |
| `baseline_sha256_before_006.txt` | `c6f29f0b730057e71218c2384506687da913992f4da8327447cba9bed0ae061c` |
| `bffAdversarial005_PRE005_failure_reasons.txt` | `ad54b4ae0859a84cdcf4c8b0ee68773bfb8cc0a5f0e83504b776b5f68562008c` |
| `bffAdversarial005_against_CURRENT.txt` | `e958df665c54c99cfd5af67a11c0e5faeb0a2a8d9b6123960078057532e30a0e` |
| `bffAdversarial005_against_PRE005_HEAD_1350deb.txt` | `cf5527e9fc04d6386af418c3c592b84ad6e9da2faccab2f33634a25273696f19` |
| `engine_runtime_benchmark.json` | `3014b2c27177a54690733bee2671056601e34359b43fb14a0d7a917d98675ef7` |
| `gp7_alphatab_spike.txt` | `c88a211a1418004301f46b74c946660ac8c64ec1318f4b9fbffd235b99b9dbcf` |
| `musicxml_export_fixture.musicxml` | `1b61ec829d74f17759e06fd5615b2b514a354c7436cec2e1b5111226cfcc4e3e` |
| `musicxml_w3c_examples_import.txt` | `911907127dc89bc91e445d8c1fd391267c2522205d8c4d29e725e3ab36a75721` |
| `musicxml_xsd_validation.txt` | `a3e5ec72210f79bf0405be4d3559d83391edf180bc86ca7b9f809c60004af13e` |
| `vitest_full_suite_cloud_linux.txt` | `eb11241433b0d432f92e07862951f859621e8e2ed3861c6915806eaa387201d1` |
| `e2e/01_tab_importada_musicxml.png` | `2671c777e7d5262bf0eebbed148ec5ef6fac12c5e6b25f4e3828e5fc1f527751` |
| `e2e/02_poliglota_rejeitado.png` | `3807da86fbd162447ff30e9587e9a4d38e8dc2707adba64114a72f56c636e246` |
| `e2e/03_mp3_real_com_capa.png` | `6b03fde90eb3c6db44f3e6b55add08ece59ebb706c3af8a7446efcc3d6a5d54e` |
| `e2e/directive006_e2e_report.json` | `3321515aa9358c1bf319636a55f823bdff52376453518666f9f52eb6cdf657d2` |
| `e2e/fixture_frase_dropd.musicxml` | `b3e104a594436e0c619b6e8a3e9d765ee5abc0e16e54d9ae2297d32d959bb5b4` |
| `e2e/fixture_poliglota.mp3` | `4ac758393219c184496362ba9e7ccc5ce5583722830fa2452a0e9d34d2a1caf5` |

Nenhum arquivo foi apagado. `data/ontabs-store.json` (estado de execução, ignorado pelo git) não é entregue.
