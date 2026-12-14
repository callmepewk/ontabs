---
name: ontabs-data-recovery
description: Fazer backup de data/ e uploads/ do OnTabs e provar que ele restaura (hashes e banco abrindo), sem tocar nos dados reais.
---

# OnTabs — backup e restauração verificada

## Comandos
1. Simulação, que mostra o que seria copiado sem gravar nada: `npx tsx scripts/ops/ontabs-ops.mts backup --dry-run`
2. Backup: `npx tsx scripts/ops/ontabs-ops.mts backup [--dest D:\Backups\OnTabs]`
   - Grava `ontabs-backup-<data>/` com `backup-manifest.json` (SHA-256 por arquivo).
   - Fixtures de teste (`data/test-*.json`) ficam fora.
   - O padrão `backups/` fica dentro da pasta do projeto, que está no OneDrive. **Prefira outro disco.**
3. Verificação: `npx tsx scripts/ops/ontabs-ops.mts restore-verify [--dest D] [--from <pasta>]`
   - Restaura numa pasta temporária isolada, confere cada hash e abre o banco restaurado com o código atual, contando usuários, músicas, tabs e setlists.
   - A pasta temporária é apagada ao fim.

## Restaurar de verdade (ação humana)
1. Pare o OnTabs.
2. Renomeie `data/` e `uploads/` atuais (não apague).
3. Copie as duas pastas do backup verificado.
4. Inicie e confira.

O workflow **não** faz isso sozinho, de propósito: substituir dados reais é decisão humana.

## Evidência real (nuvem, 14/12)
19 arquivos (138 MB) restaurados com 0 divergências; o banco abriu com 57 usuários e 56 músicas. Um backup com um byte alterado é reprovado (`scripts/ops/__tests__`).

## Limites
Não há agendamento automático (HD-09: decisão do CTO). Áudio órfão antigo: `scripts/audit/orphanAudioReport.mts` só lista.
