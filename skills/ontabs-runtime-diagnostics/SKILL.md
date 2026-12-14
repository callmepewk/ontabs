---
name: ontabs-runtime-diagnostics
description: Diagnosticar o OnTabs rodando ou que não sobe (porta 3001, backend, build, túnel, launcher). Use antes de investigar qualquer falha de inicialização.
---

# OnTabs — diagnóstico de execução

## Quando usar
O OnTabs não abre, o duplo clique falha, a porta 3001 está ocupada, o link do túnel não responde ou o build parece velho.

## Caminho feliz (nesta ordem; pare quando achar a causa)
1. `npx tsx scripts/ops/ontabs-ops.mts doctor`. Saída em `details.problems`, que mostra:
   - versão do Node;
   - dependências;
   - build ATUAL / DESATUALIZADO / AUSENTE;
   - dono da porta 3001;
   - Git;
   - modo de cadastro;
   - manifesto.
2. Log da última inicialização: `%TEMP%\ontabs-startup\<data>\summary.json`. Cada estágio tem um campo `status`:

   | Estágio | Valores |
   |---|---|
   | `LOCAL_STARTUP` | OK, NOT_STARTED |
   | `QUICK_TUNNEL_STARTUP` | OK, FAILED, FAILED_CLOUDFLARED_MISSING, LOST_DURING_SESSION, SKIPPED_LOCAL_ONLY |
   | `TUNNEL_REMOTE_HEALTH` | OK, NOT_CONFIRMED_<status> |
3. Erros do backend: `backend.err.log`, na mesma pasta.

## Regras do inicializador (não regredir)
- O duplo clique sempre tenta o Quick Tunnel. **Falha do túnel não derruba o app local.**
- Porta 3001 com um OnTabs antigo deste repositório: o inicializador encerra **só ele**. Com outro programa: recusa com o nome e o PID.
- O túnel aponta para o backend (build de produção), nunca para o Vite.
- Os processos filhos ficam num Job Object: fechar a janela não deixa órfãos.

## Limites
Não mata processos fora do OnTabs. Não altera serviço, firewall ou configuração do Windows. Não publica nada.

## Exemplos reais
- 11/12: o EADDRINUSE na suíte nativa era colisão de portas fixas entre arquivos de teste. Correção: porta 0.
- O 413 virava RST no Windows. Correção: drenar o corpo antes de responder.
