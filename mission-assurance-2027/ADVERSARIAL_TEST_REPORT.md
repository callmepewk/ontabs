# OnTabs — Relatório da avaliação adversarial (Diretiva 007)

Data: 2026-12-11. **Tipo: avaliação adversarial AUTOMATIZADA**, feita pelo agente de implementação. **Não é auditoria humana independente** (§6 da diretiva).

**Ambiente:** container Linux em nuvem. Não houve execução no Windows nativo.

## 1. Escopo e situação por área

| Área | Situação | Evidência |
|---|---|---|
| Autenticação, autorização, escalada de privilégio | Achados A1–A14 e D-1 da 005/006 **reverificados**: as suítes `bffAdversarial005` (22) e `bffDirective006` (18) passam no código final | suíte completa, 536 aprovados |
| BFF e APIs, posse dos dados, sessões | idem; tokens em SHA-256, revogação, exclusão em cascata (006) | idem |
| Upload e processamento de arquivos | poliglota e estrutura de contêiner (006); a pré-checagem por amostra continua estrita contra marcação ativa | idem |
| Limite de taxa e abuso | **RT-05 novo** (túnel) | §2 |
| Exposição de serviços | **RT-01 novo** (inicializador) | §2 |
| Cabeçalhos e conteúdo | **RT-03 novo** | §2 |
| Cadeia de dependências | **RT-02, RT-04 novos** (`npm audit`) | `npm_audit_before.json`, `npm_audit_after.json` |
| Integridade de logs | trilha encadeada por hash (006); sem ancoragem externa | residual RT-06 |
| Persistência indevida | o OnTabs não cria tarefas, serviços nem chaves Run | leitura do código |
| Recuperação e contenção | exclusão de conta, revogação de sessões e rebaixamento (006); sem fila de processamento para retomar | registrado como evolutiva |

## 2. Achados novos desta rodada

| ID | Severidade | Cenário reproduzível | Evidência | Impacto | Correção | Teste de regressão | Estado |
|---|---|---|---|---|---|---|---|
| **RT-01** | **Alta** | Duplo clique em `INICIAR_ONTABS.bat` → o script abre túnel Cloudflare para o **servidor de desenvolvimento do Vite** (5173) e publica o link | leitura de `scripts/start_tunnel.ps1` (versão anterior) | app inteiro (contas, uploads) e servidor de dev, com vulnerabilidades conhecidas (RT-02), expostos à internet por padrão | **padrão = só nesta máquina**; modo público só com `-Public` (novo `INICIAR_ONTABS_PUBLICO.bat`, com confirmação S/N), que compila produção e tunela o **backend (3001)**, nunca o Vite | `redTeamDirective007` RT-01 (3 testes; **reprovam** no script anterior) | **Corrigido**. O comportamento real no Windows ainda não foi executado |
| **RT-02** | Crítica/Alta (só ferramental de dev) | `vitest` (UI server), `tinypool`, `vite`/`esbuild` (servidor de dev), `cross-spawn` | `npm audit`: 3 críticas e 5 altas no total | exploráveis se o servidor de dev ou a UI do vitest ficarem acessíveis | `npm audit fix` sem quebra (`cross-spawn`, `brace-expansion`, `js-yaml`…). Restam 2 críticas (vitest/tinypool) e 1 alta (vite), **dev only**: mitigadas por RT-01 (o servidor de dev nunca é publicado e escuta só em `localhost`) e pelo uso exclusivo de `vitest run` (sem `--ui`) | RT-01 | **Mitigado**. Atualizar para Vite 8 e Vitest 5 (major) = evolutiva |
| **RT-03** | Média | `GET /`, `/library`, `/assets/*.js` no backend → **sem** CSP, X-Frame-Options e nosniff (só a API os tinha) | `curl -I` antes/depois | clickjacking; ausência da barreira CSP contra XSS no modo público | cabeçalhos de segurança aplicados aos arquivos estáticos e ao fallback da SPA; **build verificado no Chrome sem nenhuma violação de CSP** | `redTeamDirective007` RT-03 (4 testes; reprovam no código anterior) | **Corrigido** |
| **RT-04** | Alta (produção) | `react-router` 6.30.4: ReDoS em `matchPath`; open redirect com barra invertida/tab | `npm audit --omit=dev` | travamento ou redirecionamento no navegador do usuário | migração para **react-router(-dom) 7.18.7**; produção com **0 vulnerabilidades**; 536 testes e 5 E2E verdes após a migração | `redTeamDirective007` RT-04 | **Corrigido**. Exige **Node 20+** (o inicializador e a validação nativa conferem) |
| **RT-05** | Média | Modo túnel: o cloudflared conecta de 127.0.0.1, então **todos** os visitantes da internet dividem o mesmo limite por IP (a cota anônima de 3 conversões/dia vira 3 para o mundo) | análise de `clientKey` + execução de `resolveClientAddress` | negação de serviço e cotas incorretas | o modo `-Public` sobe o backend com `ONTABS_TRUSTED_PROXIES=127.0.0.1,::1`, e cada visitante passa a ser identificado pelo `X-Forwarded-For` do proxy | `redTeamDirective007` RT-01/RT-05 | **Corrigido** (configuração) |
| **RT-06** | Média (residual) | Token de sessão em `localStorage` + CSP com `'unsafe-inline'` em scripts: um XSS, se existir, rouba a sessão | leitura de código | sequestro de sessão | não corrigido nesta rodada: exige cookie `HttpOnly` + CSRF ou CSP com nonce | — | **Aberto, aceito como residual (médio)** |
| **RT-07** | Baixa | A trilha de auditoria é encadeada por hash, mas não ancorada externamente; quem reescreve o arquivo inteiro recalcula a cadeia | 006 | adulteração indetectável por quem tem acesso ao disco | ancoragem externa (evolutiva) | — | Aberto (baixo) |

**Achados do AEGIS (AE-01 a AE-06)** estão em `AEGIS_SECURITY_BASELINE.md`. Eles pertencem ao ambiente de execução do seu computador, não ao produto OnTabs, e não foram corrigidos, porque a autorização era só de leitura.

## 3. Resultado

- **Produto OnTabs:** nenhum achado crítico ou alto em aberto. RT-01 e RT-04 corrigidos com teste; RT-02 mitigado (o que resta é ferramental de desenvolvimento não exposto); RT-06 e RT-07 são residuais médio e baixo.
- **Ressalva:** a avaliação é automatizada e feita por quem implementou. **Não substitui uma auditoria humana independente**, que segue BLOCKED (não há revisor disponível).
- **Ambiente do computador (AEGIS):** dois achados **altos** (AE-01, AE-02) abertos, sem relação com o código do OnTabs.
