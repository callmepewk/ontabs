---
name: ontabs-test-orchestration
description: Escolher e rodar o menor conjunto de testes que confirma uma mudança no OnTabs, ampliando só quando necessário.
---

# OnTabs — orquestração de testes (custo mínimo, evidência suficiente)

## Política
1. **Mudança em `src/`:** rode `npx tsx scripts/ops/ontabs-ops.mts test-affected <arquivos>`. Ele usa `vitest related` e roda só os testes ligados aos arquivos.
2. **Mudança em `package.json`, `vite.config.ts`, `tsconfig` ou `vitest.config`:** o workflow roda a suíte inteira sozinho.
3. **Suíte completa (`npx vitest run`):** só antes de entregar, ou quando o teste direcionado falhar de um jeito que sugira efeito colateral.
4. **Estabilidade:** duas rodadas completas seguidas, só no gate final (validação nativa, etapas 04 e 05).
5. **Interface:** rode `a11y` e o E2E só quando mudar tela, CSS ou contrato com o frontend.
6. **Servidor e segurança:** rode `security` só quando mudar `src/server/`.

## Exemplo real
Mudança em `accessStateMachine.ts`: o `test-affected` rodou 124 testes em 9,4 s; a suíte completa tem 571 e leva ~110 s.

## Proibido
- Repetir a suíte inteira a cada edição mínima.
- Pular teste reprovado ou excluí-lo para ficar verde.
- Tratar contagem de testes como cobertura de arquitetura.

## Evidência
Resultado em `artifacts/ops/<data>_test-affected/result.json`: modo (RELATED/FULL), arquivos, resumo e segundos.
