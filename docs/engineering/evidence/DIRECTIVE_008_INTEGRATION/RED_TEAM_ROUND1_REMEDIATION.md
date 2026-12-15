# Red Team, rodada 1 (`64c8424`): RED_TEAM_REJECTED → correções do executor

O relatório do auditor está em `red_team_round1_64c8424/RED_TEAM_FINAL_REPORT.md`, com os scripts e a evidência bruta ao lado (`harness/`, `raw/`). As correções abaixo são do **executor**: a aprovação continua dependendo de reteste independente sobre o SHA novo. Cada teste novo **falha** no código de `64c8424` e passa no corrigido (13 falhas no código antigo, conferidas num worktree separado).

| Achado | Sev. | Correção | Teste (falha no código antigo) |
|---|---|---|---|
| RT-01: conteúdo do visitante entrava na conta sem limite de músicas nem cota de análises | P1 | `adoptVisitorContent()` traz só `min(vagas de músicas do plano, análises restantes no mês)`, das mais antigas para as mais novas, e soma as músicas trazidas às análises do mês. O que não cabe **continua do visitante** (nada é apagado). A resposta de login e cadastro informa `visitorContent: { songs, keptWithVisitor }`. | `sessionCookieCsrf.test.ts` RT-01 (conta Free com 4 músicas de visitante: entra 1, ficam 3 com o visitante, análises = 1; novo login não traz nada) |
| RT-02: depois do bloqueio, o código de convite certo ainda criava a conta | P2 (HD-10) | O bloqueio é consultado **antes** de comparar o código; só erros contam (10 por IP por hora); há também um teto **global** de 100 erros por hora (vários IPs), que fecha o convite até a janela virar. | RT-02 (12 erros → o código certo recebe 429 e a conta não é criada) |
| RT-03: `restore-verify` aprovava backup com banco ilegível | P2 | Banco ausente, JSON inválido ou sem `users`/`songs` → **FAIL**; e o código atual precisa abrir o mesmo número de usuários e músicas que está no arquivo (não um banco vazio de recuperação). | `ontabs-ops.test.ts` RT-03 |
| RT-04: variantes de caminho do Windows (`.map.`, `::$DATA`, codificadas) poderiam servir o mapa | P2 (suspeito) | Qualquer caminho que contenha `.map`, cru ou decodificado, recebe 404 antes de ler o disco. Caminho com caractere fora de `[A-Za-z0-9._-/]` ou segmento terminado em ponto/espaço nunca vira leitura de arquivo (cai no fallback do SPA). | `staticMapBypass.test.ts` (10 variantes → 404, sem o conteúdo do mapa; o arquivo normal continua servido). Prova no Windows: só na validação nativa. |
| RT-05: a limpeza do Vitest podia apagar arquivos de outro processo | P3 | Cada rodada usa **uma pasta temporária própria** (`TMPDIR`/`TEMP`/`TMP` apontam para ela antes de os workers subirem), e só essa pasta é removida no fim. A contagem de entradas `ontabs-*` no `/tmp` foi 245 antes e 245 depois de 3 rodadas completas. | conferido em `raw_rt_fix/` (3 rodadas) |
| RT-06: `OK_VIA_PUBLIC_DNS` prometia que outros aparelhos abririam normalmente | P3 | A mensagem passou a dizer só o que foi provado: o link responde pela internet via DNS público; outras redes podem levar minutos para conhecer o nome. O critério continua exigindo HTTPS 200 real pela Cloudflare. | `launcherDirective009.test.ts` |
| RT-07: manifesto com `../` gravava fora da pasta isolada | P3 | `isSafeRelative()`: caminho absoluto, unidade, `..`, `\` ou vazio → FAIL sem copiar nada. | RT-07 |
| RT-08: manifesto com data no futuro fazia o backup automático pular para sempre | P3 | Data inválida ou no futuro (> 5 min) não conta como backup recente nem entra na retenção. | RT-08 |
| RT-10: bootstrap aceitava segredo administrativo de 3 caracteres | P3 | Mínimo de 16 caracteres, como no caminho M2M (senão 503). | RT-10 |
| RT-09: banco corrompido na partida vira banco vazio (original salvo em `.corrupt.<ts>`) | P3 | **Backlog**: o original é preservado e o log registra; mudar para "não iniciar" afeta disponibilidade e não bloqueia o escopo obrigatório. | — |
| RT-11/12: sem prefixo `__Host-`; o primeiro cookie duplicado vence; origem `localhost:5173` aceita no modo túnel | P3 | **Backlog**: SameSite=Strict + token anti-CSRF continuam valendo (o próprio auditor classificou como baixo risco). | — |
| RT-13: redação da página de planos | P3 | **Backlog**: o auditor não a considerou materialmente falsa; nada pode ser comprado (402). | — |

## Regressão completa depois das correções (nuvem)

| Verificação | Resultado | Evidência |
|---|---|---|
| `tsc -b` / ESLint | 0 erros / 0 erros (219 avisos já existentes) | — |
| Vitest completo, 3 rodadas seguidas | 616 aprovados + 14 pulados, 0 falhas, nas 3 | `raw_rt_fix/vitest_run1..3.txt` |
| Build / E2E de navegador | PASS / PASS (0 CSP, console ou HTTP) | `raw_rt_fix/ops/ops_build.json`, `raw_rt_fix/e2e_closure.txt` |
| Segurança | 37/37 | `raw_rt_fix/ops/ops_security.json` |
| Acessibilidade | PASS | `raw_rt_fix/ops/ops_a11y.json` |
| Backup + restore-verify (cópia do banco: 57 usuários / 56 músicas / 87 tabs / 3 setlists, pastas com espaço, `ç` e `#`) | PASS / PASS | `raw_rt_fix/ops/ops_backup.json`, `ops_restore.json` |
