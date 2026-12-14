---
name: ontabs-architecture-closure
description: Fechar um achado (defeito ou promessa falsa) do OnTabs de ponta a ponta: causa, correção na camada de origem, teste que reprova o código antigo, evidência e registro.
---

# OnTabs — fechamento de achado (requisito → implementação → teste → evidência)

## Procedimento
1. **Reproduza** antes de corrigir, com um teste ou um script em `/tmp`. Anote a evidência original.
2. **Classifique:**

   | Classe | Exemplos |
   |---|---|
   | P0 | segurança, perda ou corrupção de dados |
   | P1 | função central quebrada |
   | P2 | inconsistência |
   | P3 | backlog: não reabre a missão |
3. **Ache a camada de origem.** Corrigir upload, por exemplo, envolve frontend, limite do BFF, validador, armazenamento, mensagens e concorrência.
4. **Corrija** na origem, com a menor mudança segura.
5. **Escreva a regressão** em `src/server/__tests__/masterClosureRegressions.test.ts` (M-xx) ou no teste da área. **Rode-a contra o código antigo**: ela precisa reprovar. Guarde a saída como evidência.
6. **Rode** `test-affected`.
7. **Registre** em `FINAL_FINDINGS_REGISTER.md`: ID, impacto, evidência, arquivos, correção, teste, resultado e estado. Use `OPEN`, `FIXED` ou `VERIFIED`. VERIFIED só com teste executado, nunca por declaração.

## Exemplos reais
- **V-02:** botões que "convertiam" só o título geravam tab vazia e consumiam cota. Correção: 400 `NO_MUSICAL_CONTENT` antes da cota, e os botões saíram. Teste: serverIntegration "V-02".
- **V-03:** áudio não apagado com a música. Correção: apagar junto. A varredura de órfãos foi **descartada** porque apagaria áudio real com banco de teste. Teste: M-14.

## Limites
Nunca apague dados reais para "limpar". Nunca marque VERIFIED com base na palavra de um agente.
