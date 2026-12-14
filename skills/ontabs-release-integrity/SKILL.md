---
name: ontabs-release-integrity
description: Preparar e conferir a entrega Git do OnTabs: manifesto explícito, impressão digital do conteúdo validado e gate (validação nativa completa) antes de commit e push.
---

# OnTabs — integridade da entrega

## Peças
- **`scripts/git_delivery_manifest.txt`:** lista explícita do que vai no commit. **Nunca `git add .`**
  Ficam fora de propósito:
  - `*.tsbuildinfo` e `artifacts/`;
  - `vercel.json` e `.github/`;
  - baseline de segurança do Windows e detalhes do AEGIS;
  - `ontabs.config.local`.
- **`scripts/manifest_hash.ps1`:** impressão digital SHA-256 do conteúdo dos arquivos do manifesto.
- **`VALIDAR_ONTABS_WINDOWS.bat`:**
  - roda 15 etapas: `npm ci`, `tsc`, lint, vitest ×2, build, E2E, 3 ciclos do inicializador com túnel, porta ocupada, órfãos, Job Object, backup + restauração verificada e passada adversarial isolada;
  - grava a impressão digital, as opções usadas e o HEAD.
- **`ENTREGAR_ONTABS_GIT.bat`:** recusa se faltar etapa, se a validação usou atalho (`-SkipTunnel`/`-SkipE2E`) ou se o conteúdo mudou depois da validação. Depois confirma, faz o commit e o push **sem force** e grava o recibo. **Não faz merge.**

## Regenerar o manifesto (depois de criar ou remover arquivos)
Dentro do repositório: `git status --porcelain -uall`, sem as exclusões acima, gravado em `scripts/git_delivery_manifest.txt`. O comando exato está em `DELIVERY_MANIFEST.md`. Depois disso, a validação precisa ser refeita, porque a impressão digital muda.

## Human Gate
Exigem autorização explícita do CTO:
- commit e push (o `.bat` pede confirmação);
- merge em `main`;
- mudança de branch remota.

## Exemplo real
O verificador separado achou que o gate aceitava uma validação antiga ou com atalhos (V-16) e travava em exclusões legítimas (V-17). Os dois foram corrigidos.
