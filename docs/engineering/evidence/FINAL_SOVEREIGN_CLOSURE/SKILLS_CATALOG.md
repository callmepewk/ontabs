# Skills do OnTabs (`skills/`, versionadas no repositório)

**Para o Claude Code carregar automaticamente:** copie a pasta `skills\` para `.claude\skills\` (o Claude não grava em `.claude\` pela ponte com o seu PC, por proteção do ambiente).

| Skill | Procedimento recorrente | Apoia-se em |
|---|---|---|
| `ontabs-runtime-diagnostics` | o app não sobe, porta, túnel, logs do inicializador | WF-01, `summary.json` do inicializador |
| `ontabs-test-orchestration` | menor conjunto de testes que confirma uma mudança | WF-02, WF-04, WF-05 |
| `ontabs-architecture-closure` | achado → causa → correção na origem → regressão que reprova o código antigo → registro | `masterClosureRegressions.test.ts`, registro de achados |
| `ontabs-product-claims-audit` | promessa da tela tem implementação? | WF-03, `productClaims.test.ts` |
| `ontabs-security-audit` | passada adversarial isolada ou contra o túnel | WF-05 |
| `ontabs-data-recovery` | backup e restauração verificada | WF-06, WF-07 |
| `ontabs-release-integrity` | manifesto, impressão digital, gate de entrega | `manifest_hash.ps1`, `.bat` de validação e entrega |

`ontabs-repo-forensics` foi incorporada ao `doctor` (WF-01) e a `ontabs-release-integrity`. Uma skill separada repetiria os mesmos passos.

**Teste:** `scripts/ops/__tests__/skills.test.ts` exige frontmatter válido e que cada workflow ou arquivo citado **exista**. Renomear um script quebra o teste.
