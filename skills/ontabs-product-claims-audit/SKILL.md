---
name: ontabs-product-claims-audit
description: Conferir se o que as telas do OnTabs prometem existe de fato (recursos, limites de plano, origem do áudio, metadados) e impedir que promessas falsas voltem.
---

# OnTabs — auditoria de promessas do produto

## Quando usar
Ao mudar textos de tela, planos, demos ou metadados exibidos, e antes de qualquer entrega.

## Passos
1. `npx tsx scripts/ops/ontabs-ops.mts claims` roda `src/pages/__tests__/productClaims.test.ts`:
   - lista de expressões proibidas, cada uma com o motivo;
   - verificação de código morto (componente que ninguém importa não chega ao usuário).
2. Para **cada** promessa nova, ache no código o que a sustenta:
   - **Limite anunciado:** onde o servidor o aplica (`accessStateMachine.ts`, `routes.ts`).
   - **Áudio "original" ou "gravação":** `audioSourceKind` precisa ser `RECORDING`.
   - **Metadado fonográfico (ISRC, álbum, ano):** só se vier do registro da música, nunca de valor padrão.
3. Achou promessa falsa: corrija o texto **ou** implemente. Depois acrescente a expressão à lista, com o motivo.

## Limite desta ferramenta
A lista só impede que achados **conhecidos** voltem; não prova que não existam outros. Revisão humana: SEC-07.

## Exemplos reais
Todos corrigidos:
- "Inteligência de Duas Guitarras" no plano Pro;
- demonstrador sintetizado apresentado como Getz/Gilberto 1964, com ISRC;
- "ISRC-BR-BMG-1964" como valor padrão no Play;
- "Canon Rock — JerryC" para um arpejo de Dó;
- "calibração de latência" inexistente.

Pendente por decisão do CTO (HD-07): limite de músicas salvas por plano, anunciado e não aplicado.
