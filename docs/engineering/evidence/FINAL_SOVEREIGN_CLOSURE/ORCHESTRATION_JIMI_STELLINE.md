# Recepção de cenários (CTO, com apoio opcional de JIMI ou Stelline)

JIMI e Stelline são pastas somente leitura neste ambiente. **Nenhuma execução foi atribuída a eles.** O CTO decide.

## Modelo de entrada (copiar e preencher)

```
CENÁRIO:        <o que acontece, em linguagem de usuário>
ORIGEM:         CTO | JIMI | Stelline (sugestão)
ESPERADO:       <comportamento correto observável>
```

## O que o executor faz com cada cenário

1. Reescreve como requisito verificável (`REQ-xx`: dado / quando / então).
2. Identifica a camada afetada: interface, BFF, motor, dados, segurança, operação.
3. Procura implementação existente:

   ```
   grep + ontabs-ops doctor/claims
   ```
4. Escolhe a menor rota de investigação (skill `ontabs-test-orchestration`).
5. Corrige o que estiver autorizado (skill `ontabs-architecture-closure`).
6. Produz teste e evidência.
7. Atualiza `FINAL_FINDINGS_REGISTER.md`.

Os agentes de apoio podem propor casos-limite e refutar hipóteses. **Não** alteram o escopo, não aprovam achados próprios e não certificam.
