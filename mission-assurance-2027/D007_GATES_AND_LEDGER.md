# Diretiva 007 — Ledger e avaliação dos gates de merge (rodada P0 + início do P1)

Data: 2026-12-11. Branch `recovery/core-remediation` @ `1350deb` (inalterado). **Nenhum commit, push ou merge.**

**Ambientes.**
- Testes, build e E2E: **container Linux em nuvem**.
- Windows nativo: **não executado**.
- Instrumento físico: **não executado**.

## 1. Controle de mudanças (§1)

| Verificação | Resultado |
|---|---|
| Repositório no seu PC | branch, HEAD e remoto iguais ao fim da 006; 103 entradas de status (34 rastreadas modificadas + não rastreadas), todas preservadas |
| Nuvem × seu PC antes da 007 | 247 arquivos com SHA-256 idênticos (agregado `fb8deeb02fe33f6a`). Linha de base em `evidence/2026-12-11_directive007/baseline_sha256_before_007.txt` |
| Arquivos alterados ou criados | ver `evidence/2026-12-11_directive007/file_change_manifest.md` |

## 2. Entregas desta rodada

| Entrega da 007 §15 | Documento | Estado |
|---|---|---|
| Inventário funcional por recurso (sua condição prévia) | `D007_FUNCTIONAL_INVENTORY.md` | **feito**: 14 recursos decompostos em subcapacidades e 20 jornadas classificadas |
| Modelo de domínio musical e contratos por instrumento | `D007_MUSICAL_DOMAIN_MODEL_AND_INSTRUMENT_CONTRACTS.md` | **proposta** a aprovar (nada foi migrado) |
| Arquitetura e inventário de automação | `D007_AUTOMATION_AND_AGENT_INVENTORY.md` | inventário feito; a camada de automação **não existe** ainda |
| Correções musicais (P1, 1ª rodada) | inventário §16 | 8 itens corrigidos com prova antes/depois |
| Relatório de precisão musical e desempenho | sondas sintéticas + benchmark | **parcial**: só sintético; dataset licenciado e R-005 BLOCKED |
| Auditoria de UX e matriz de telas | — | **não iniciada** (P3, por sua ordem); 3 achados já registrados |
| Catálogo e direitos | `CATALOG_DECISION_REPORT_HD.md` (006) | aguardando decisão sua |
| Segurança — adendo AEGIS | `scripts/security/collect_windows_security_baseline.ps1` | **BLOCKED**: acesso ao `Desktop\AEGIS` não concedido; o coletor somente leitura está pronto, mas a sintaxe não foi validada aqui (a instalação do PowerShell na nuvem foi negada pela política da sessão) |
| Validação nativa no Windows | — | **BLOCKED** (requer você) |
| Relatório comercial | — | não iniciado |

## 3. Testes (nuvem Linux)

| Verificação | Resultado |
|---|---|
| `tsc -b` | limpo |
| vitest | **516 aprovados, 1 pulado, 0 reprovados** (eram 477 no fim da 006) |
| `vite build` | OK |
| ESLint `src` | 0 erros (113 avisos já existentes) |
| E2E novo `verifyDirective007P1E2E` (Chrome) | exit 0: prática guiada em Drop D, acorde sem casas, levada desconhecida, 0 erros de página |
| E2E de regressão 006, 005 e MIDI | exit 0 |

## 4. Gates de merge (autorização condicional) — resultado

| Gate | Resultado | Evidência / motivo |
|---|---|---|
| Requisitos da 007 implementados ou classificados como N/A | **REPROVADO** | só o P0 e a 1ª rodada do P1; UX, catálogo, comercial, instrumentos não-cordas e automação pendentes |
| Jornadas essenciais ponta a ponta | **REPROVADO** | 2 de 20 completas no P0; a rodada P1 melhorou as jornadas 5, 10 e 13, sem completá-las |
| Integração frontend/BFF/processamento/persistência | PARCIAL | sem fila, retomada nem sincronização |
| Segurança, privacidade, direitos | PARCIAL | P0 da 006 verificado; AEGIS e baseline do Windows bloqueados; catálogo sem decisão |
| Arquitetura musical testada | PARCIAL | contratos propostos; precisão real sem ground truth |
| Unidade, integração, E2E, regressão | aprovado na nuvem | §3 |
| Red Team adversarial sem críticos ou altos abertos | **NÃO EXECUTADO** nesta rodada | o adversarial da 006 cobre o BFF; o Red Team da 007 (host e AEGIS) está bloqueado |
| Windows nativo | **NÃO EXECUTADO** | requer você |
| Build de produção reproduzível | aprovado na nuvem | sem `npm ci` limpo no Windows |
| Sem regressão nem perda de trabalho | aprovado | hashes conferidos; nada apagado |

**Decisão: merge NÃO realizado**, conforme a regra §5 da autorização. Nada foi enviado ao remoto e o projeto local não foi sobrescrito: só receberam gravação os arquivos listados no manifesto, com conferência de SHA-256 e da data de modificação.

## 5. Bloqueios e decisões humanas pendentes

1. **Acesso somente leitura a `Desktop\AEGIS`**: o pedido expirou sem resposta.
2. **Rodar o coletor** `scripts\security\collect_windows_security_baseline.ps1` no Windows (somente leitura; o Secure Boot, o TPM e o BitLocker pedem PowerShell de administrador).
3. **Windows nativo:** `npm ci`, `npx tsc -b`, `npx vitest run`, `npm run build`.
4. **R-005** com instrumento real.
5. **Catálogo** (HD-F1/F2/F3/NC).
6. **Aprovar o modelo de domínio** antes da migração.
7. **Piano, bateria e sopros:** construir suporte real ou retirar da interface (hoje são oferecidos sem suporte).
