# Manifesto de entrega

- **Lista do commit:** `scripts/git_delivery_manifest.txt`, gerada a partir do `git status` do seu PC, com as exclusões abaixo.
- **Impressão digital do conteúdo:** `scripts/manifest_hash.ps1`. A validação grava; a entrega confere.
- **Sem `git add .`, sem force-push, sem merge automático.**

## Exclusões deliberadas
- `*.tsbuildinfo`;
- `artifacts/` (inclui `artifacts/ops`);
- `backups/`;
- `ontabs.config.local`;
- `vercel.json` e `.github/` (decisão sua);
- `*_windows_security_baseline/`, `AEGIS_SECURITY_BASELINE.md` e `aegis_file_hashes.txt`: expõem a máquina e vulnerabilidades abertas de outro sistema.

## Regenerar a lista (Git Bash ou na ponte; depois disso, refazer a validação)
```
{ echo "# ..."; git status --porcelain -uall | cut -c4- | grep -vE '\.tsbuildinfo$|^artifacts/|^backups/|^vercel\.json$|^\.github/|_windows_security_baseline/|^mission-assurance-2027/AEGIS_SECURITY_BASELINE\.md$|aegis_file_hashes\.txt$|^ontabs\.config\.local$' | sort; } > scripts/git_delivery_manifest.txt
```

## Arquivos críticos (SHA-256, versão entregue em 14/12)
| Arquivo | SHA-256 |
|---|---|
| `src/server/routes.ts` | `63e4be97bf816e01c15ebd117a4328b3c6943000fedf574b43f354ae7765e85c` |
| `src/server/db.ts` | `b18930dc1962ffab8f7874a523be6248133e9932957ad0dc1be462e5838d4aa1` |
| `src/server/server.ts` | `f02df6f1a6db8fa828343af25423e878d4e185ea2b258d8d47a86a2c4f2512ba` |
| `src/server/accessStateMachine.ts` | `b6d2db48832e6afcb6fdfbd3bbef133916838a61f065f358debd3d378d7e91af` |
| `src/services/conversionService.ts` | `a68bf294758594e409fe40636d4a3de6ce5dc1a84df2f32eb1b01217b999e8c9` |
| `src/services/authService.ts` | `3603d8f2749506adbce201489f82ad161a88c6a9f0ea42c9ccd6e625b8eb8c22` |
| `src/features/play/audioEngine.ts` | `6dc34c81bb1c63e5d8b3462c50f7b611013c5558af7845b7030250d11d8da36d` |
| `src/features/play/PlayScreen.tsx` | `644ebd502325705932fb69a45b27c395e475f367d04ca9e6fe4c4faea7b63717` |
| `src/pages/PlayPage.tsx` | `e931af7d6d47b3765ed012d299abe0ba202a1226675be68d3bf7bc06ea028bdc` |
| `src/pages/ConverterPage.tsx` | `771358ecbaad4a59a747c4685dd9d2a1fb5292c22ebe325352410b71f064a55f` |
| `src/styles/global.css` | `a5c0a785a24ae296a27ab321b4bb9d3b554157f2848d671f058385532fcb0442` |
| `src/styles/utilities-subset.css` | `7e3c2fed4d955653e185f57a9318a3495ab798d8b57dab76b45704278f66b2e4` |
| `vite.config.ts` | `958f3731c22f59c4972c42aae2844032b22f6dc6ace06beae4f9014360e1eff5` |
| `package.json` | `617a404f487fcd236d857627d8d7bc7239d4115da798b7a3a0b7503ca8ccdad2` |
| `package-lock.json` | `aa27e37f6a7145aba552511d3a07721ced5f6360798f6b9d0ad28b9a46dccf2d` |
| `scripts/start_tunnel.ps1` | `84832bb658bffcd429624f67bfbbfc1f044f1f05d24893c4b628d6f4a26c7fed` |
| `scripts/validate_native_windows.ps1` | `df05db6ffc139618d060fa473e9279900a13c11361a0d928ab42df4c4a0a266e` |
| `scripts/deliver_git.ps1` | `64fedd8c94ae05886a2619e61e342ec7d055fe412c5c70bfc8f1308409ca5831` |
| `scripts/manifest_hash.ps1` | `4782e5e393b4f3a34cf0817537df1981cecf115c083e62f613e39f28944c34bd` |
| `scripts/ops/ontabs-ops.mts` | `3ee0fbcf1981a5853fabae46da3ab08cad5e816ac8f40cd1c985b7cb0fb75b07` |
| `scripts/security/adversarialPassMaster.mts` | `0e4ddf7e8f1af2f2ffaf70a0bf226a9a297dab64904d87f2ce96a94b164363c0` |
| `scripts/verifyDirective007ClosureE2E.ts` | `b553f3abb1757625216c473e66112da9ecbbfba81ad77a0ef2f23215a6576d3b` |
| `scripts/r005/evaluateRecordings.mts` | `981d7337395fc2ce55b265393a2c249f8b4e453829f3be17122253c652c58118` |
| `INICIAR_ONTABS_PUBLICO.bat` | `97397a5da5a5e880c71b0789c37453366208020efd9c44dd3e58e92de7128e9c` |
| `VALIDAR_ONTABS_WINDOWS.bat` | `9731b6bf6f007f69232e7365908d49fa7766ee407bd59d434f9d17521a63a049` |
| `ENTREGAR_ONTABS_GIT.bat` | `e9fb11d3bf3ad38f45fe7d2be6674b13edc9bc259c1fdae590f9ce802262e329` |

PNGs de evidência são recodificados na gravação no PC (mesma imagem, bytes diferentes). Por isso ficam fora da conferência byte a byte.
