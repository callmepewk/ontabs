# RED TEAM — Relatório Final Independente (Diretiva 008, gate de merge)

## 1. Identidade do auditor
- Auditor: subagente Claude independente (tipo general-purpose), contexto separado do executor. Não escreveu o código auditado.
- Os casos adversariais abaixo foram escritos por este auditor (scripts em `/home/claude/redteam_out/harness/`). A suíte do desenvolvedor foi rodada só como sinal de regressão, e aparece separada (seção 6).

## 2. Escopo recebido
As 14 propriedades do brief original. Atenção extra, a pedido do coordenador, às mudanças de `64c8424` em relação a `c31e5a7`:
- (a) `restore-verify` com `pathToFileURL` e `ONTABS_DB_PATH`;
- (b) bancos de teste em `os.tmpdir()`, `uploadsRootDir()` sob Vitest e `vitestGlobalSetup`;
- (c) saúde remota do `start_tunnel.ps1`: `Registered tunnel connection`, categorias de falha, fallback DNS `1.1.1.1` + `curl --resolve` e `OK_VIA_PUBLIC_DNS`.

## 3. Commit auditado e ambiente
- Commit: **`64c84244e007bf88e5661a9d6c61197e5dcc0768`**. Pai `c31e5a7`, avô `1350deb`, main `1948239`.
  - HEAD conferido no início: `raw/00_head_start.txt`.
  - HEAD conferido no fim: `raw/99_git_end.txt`.
- Ambiente: Linux na nuvem, Node 22, Chrome não usado.
  - Todos os backends rodaram de uma cópia `git archive HEAD` em `/home/claude/redteam_out/work` (node_modules por symlink).
  - Os dados foram sempre temporários: `ONTABS_DB_PATH` e `ONTABS_UPLOADS_DIR` em `mkdtemp`.
  - O `npm run build` também foi feito na cópia (`raw/01_build.txt`), para não criar `dist/` no repositório.
- Não há Windows nem PowerShell: os scripts `.ps1` foram revisados só estaticamente.

## 4. Procedimentos executados (evidência bruta)
| # | Procedimento | Script | Evidência |
|---|---|---|---|
| P-A | Sessão/cookies, CSRF (cabeçalho, Origin, text/plain, form, override, PATCH, cabeçalho duplicado), login CSRF, rotação, fixação, força bruta, logout, IDOR (song/tab/audio/setlist), escalada (admin, papel, bootstrap, M2M, plano), estáticos (maps, data, uploads, dotfiles, traversal), upload (HTML disfarçado, poliglota, traversal no nome, 413), vazamento de tokens em resposta/DB/log, exclusão de conta | `harness/a_session_authz.mjs` | `raw/A_session_authz.txt`, `raw/A_session_authz.json`, `raw/A_server.log` |
| P-B | Limite de músicas HD-07, cota de análises, reatribuição visitante→conta, corrida no limite, corrida do visitante, idempotência, expiração/renovação/teto de 30 dias, sessões legadas, cadastros paralelos | `harness/b_quota_session_time.mjs` | `raw/B_quota_session_time.txt`, `raw/B_quota_session_time.json`, `raw/B_server.log` |
| P-C | Túnel: convite forçado, fechado sem código, placeholder, código curto, `open` ignorado, força bruta de convite, XFF (hop mais à direita), XFP confiável e não confiável, Origin/Host no túnel, eco do código, bootstrap com segredo curto | `harness/c_tunnel.mjs`, `harness/c2_origin_host.mjs` | `raw/C_tunnel.txt`, `raw/C_tunnel.json`, `raw/C2_origin_host.json` |
| P-D | ops `backup`/`restore-verify` com `--root`/`--dest` temporários: íntegro, adulterado, banco corrompido, retenção com pastas alheias, parcial e sem manifesto, manifesto com data futura, traversal no manifesto, sentinelas | `harness/d_backup.sh` | `raw/D_backup/log.txt`, `raw/D_backup/opsout/` |
| P-E | Exclusão de música com cascata e arquivo, uploads grandes concorrentes (503), corpo de 43 MB, banco corrompido na partida | `harness/e_integrity.mjs` | `raw/E_integrity.txt`, `raw/E_integrity.json` |
| P-F | Mapa de código no Windows: simulação de `path.win32` + inventário do mapa | comando registrado | `raw/F_windows_map_bypass_sim.txt` |
| P-G | Proteção de dados reais: suíte completa na cópia com sentinelas em `data/ontabs-store.json` e `uploads/`, varredura de arquivos modificados, `/tmp` antes e depois | — | `raw/14_vitest_run.txt`, `raw/14_sentinel_before.txt`, `raw/14_sentinel_after.txt`, `raw/14_files_modified_in_worktree.txt` (vazio), `raw/14_tmp_before.txt`, `raw/14_tmp_after.txt` |
| P-H | `globalSetup` apagando o que não é da rodada: pasta alheia criada durante a rodada e pasta pré-existente tocada | — | `raw/14d_gs.txt`, `raw/14d_gs_vitest.txt` (as tentativas 14b/14c foram rápidas demais para a janela: `raw/14b_*`, `raw/14c_*`) |
| P-I | Revisão estática | — | Ver seção 7 |

Arquivos da revisão estática (P-I): `start_tunnel.ps1`, `deliver_git.ps1`, `validate_native_windows.ps1`, `manifest_hash.ps1`, `ontabs-ops.mts`, `routes.ts`, `db.ts`, `auth.ts`, `sessionCookies.ts`, `sessionClient.ts` e os textos de UI em `src/pages`, `src/components` e `src/features`.

## 5. Achados
| ID | Prop. | Sev. | Descrição | Reprodução | Evidência | Impacto em requisito obrigatório |
|---|---|---|---|---|---|---|
| RT-01 | 7 | **P1** | **Fluxo visitante→conta fura o limite de músicas do plano (HD-07) e a cota mensal.** `reassignVisitorContent` (no login e no cadastro) move para a conta as músicas criadas como visitante, sem checar `maxSongs`. Um usuário Free (limite 1) ficou com 4 músicas. O ganho é de +3 por dia por IP (teto anônimo), sem limite somando IPs e dias. As análises do visitante não entram em `analysesThisMonth`. É o fluxo normal da SPA, que envia `X-Visitor-Id` no login e no cadastro. | Usuário Free com 1 música → 3 conversões sem cookie com `X-Visitor-Id` diferentes → login com cada um → `/api/songs` total = 4 | `raw/B_quota_session_time.json` (Q03: `songsAfterLogin: 4`, `limit: 1`) | **SIM** (HD-07) |
| RT-02 | 8 | **P2** | **Limite de tentativas de convite não freia força bruta.** O balde só é consultado depois de um código errado e só troca 403 por 429. Um código certo depois do limite ainda cria a conta (201). Com o código escolhido pelo usuário (mínimo de 8 caracteres), a adivinhação online por IP fica sem limite. O limite de cadastros por hora só vale depois do convite. | 12 códigos errados do mesmo IP (`...403×10, 429, 429`) → código certo → **201** | `raw/C_tunnel.json` (V02) | **SIM**, parcial: é o controle anti-adivinhação do HD-10 |
| RT-03 | 13 | **P2** | **`restore-verify` aprova backup com banco inutilizável.** Se o `ontabs-store.json` do backup não é JSON válido (e o manifesto bate), `Database.init` engole o erro, grava um banco vazio no sandbox e o workflow sai com PASS, exit 0 e `users: 0`. Isso contradiz o objetivo declarado ("o banco restaurado precisa abrir"). O backup diário com `--keep 7` pode descartar os backups bons enquanto os novos aparecem como "verificados". | `raw/D_backup/log.txt` passo 4 | `raw/D_backup/log.txt` | **SIM** (backup corrompido deveria ser rejeitado) |
| RT-04 | 5 | P2 *(suspeito, NÃO verificado no Windows)* | **Bloqueio de source maps é um teste de sufixo** (`pathname.endsWith('.map')`). No Windows, o SO de produção, a normalização Win32 remove pontos finais e aceita `::$DATA`. Assim `/assets/index-*.js.map.` e `/assets/index-*.js.map::$DATA` passam pelo teste e abrem o `.map`. O mapa tem `sourcesContent` com 79 fontes do app. | Simulação com `path.win32` | `raw/F_windows_map_bypass_sim.txt` | Possível: o controle "maps não servidos" seria contornável. Precisa de prova no Windows |
| RT-05 | 14/12 | P3 | **`vitestGlobalSetup` apaga o que não foi criado pela rodada,** contra o que diz a D009. Apagou uma pasta `ontabs-test-*` criada por outro processo durante a rodada e uma pasta pré-existente de 3 dias, só porque o mtime mudou. A rodada também deixa cerca de 14 entradas temporárias por execução: `ontabs-ops-*`, `ontabs-conv-*`, `ontabs D009 …`. O efeito se limita a `os.tmpdir()`. | Rodada completa + criação de pastas em t+8s | `raw/14d_gs.txt`, `raw/14_tmp_after.txt` | Não (nenhum dado real fica em tmp) |
| RT-06 | 8/12 | P3 | **`OK_VIA_PUBLIC_DNS` conta como sucesso no `-TestOnly` e, portanto, no gate do `deliver_git` (08_launcher_cycle*).** O teste é real: HTTPS pela borda da Cloudflare, com validação TLS, recebe 200. Então ele não mascara falha do túnel ou do backend. Mas também não prova que os resolvedores normais da rede do usuário resolvem o nome. Por isso a frase "Em outros aparelhos abre normalmente" pode ser falsa (filtro de DNS na LAN ou no provedor). O teste confere só o código HTTP, não o corpo. | Estático | Seção 7 | Não. Recomendação: registrar como aviso, não como OK pleno |
| RT-07 | 13 | P3 | `restore-verify` confia nos caminhos do manifesto: `"../x"` grava fora do sandbox (arquivo criado na raiz do tmp). Exige uma pasta de backup maliciosa. | `raw/D_backup/log.txt` passo 7 (`escape_exit=0`) | idem | Não |
| RT-08 | 13 | P3 | Manifesto com `createdAt` futuro (2999) faz `--skip-if-recent-hours` pular para sempre (`SKIPPED_RECENT`, exit 0). O launcher então mostra "Backup automático em dia". Estático, sem teste: no Windows, uma divergência de caixa entre `isMain` e `argv[1]` faria o ops sair com 0 sem fazer nada, e o launcher só olha o código de saída. | passo 6 | `raw/D_backup/log.txt` | Não |
| RT-09 | 6/10 | P3 | Banco corrompido na partida: o servidor troca o banco ativo por um banco **vazio** e segue atendendo (falha aberta). Os bytes originais ficam só em `.corrupt.<ts>`, com uma linha de log. Somado ao RT-03, aumenta o risco de perder o último backup bom. | `raw/E_integrity.json` (G02) | idem | Não por si |
| RT-10 | 3/9 | P3 | `/api/admin/bootstrap` aceita `ONTABS_ADMIN_SECRET` de qualquer tamanho (3 caracteres demonstrado), enquanto o M2M exige 16 ou mais. Pelo túnel, é alcançável da internet (10 por hora por IP). | `raw/C_tunnel.json` (X08) | idem | Não (é configuração do operador) |
| RT-11 | 4 | P3 | Cookies sem o prefixo `__Host-`. Com cookie duplicado vence o primeiro: quem conseguir plantar um cookie que fique à frente controla a identidade (vítima logada como o atacante). Não verifiquei se `trycloudflare.com` está na PSL (sem acesso externo). | `raw/A_session_authz.json` (C15) | idem | Não |
| RT-12 | 4 | P3 | A origem padrão `http://localhost:5173` é aceita como `Origin` mesmo com o túnel. O risco é baixo: SameSite=Strict e o token CSRF continuam exigidos. | `raw/C2_origin_host.json` | idem | Não |
| RT-13 | 11 | P3 | Texto do PlansPage: "Cobrança segura online (Stripe/Pix) pronta para homologação", sem gateway configurado. O card Premium promete "Suporte técnico prioritário". Nada é comprável (`/api/plans/select` devolve 402 com explicação), então não é promessa materialmente falsa a pagante. | Estático (`PlansPage.tsx:210`, `HomePage.tsx`) | — | Não |

## 6. Suíte do desenvolvedor (só sinal de regressão, separada)
`npx vitest run` na cópia:
- 599 aprovados, 14 pulados, exit 0 (`raw/14_vitest_run.txt`);
- de novo em `raw/14d_gs_vitest.txt`, com o mesmo resultado.

## 7. Notas da revisão estática
- **`start_tunnel.ps1`**
  - O código de convite nunca é impresso: o script mostra só os nomes das chaves. O `summary.json` não contém o ambiente.
  - Define `ONTABS_PUBLIC_TUNNEL=1` e `ONTABS_TRUSTED_PROXIES=127.0.0.1,::1`.
  - O backend escuta só em 127.0.0.1.
  - O Job Object com KILL_ON_JOB_CLOSE e o `taskkill /T` encerram apenas os processos próprios.
  - A morte do túnel é relatada.
  - `OK_VIA_PUBLIC_DNS`: ver RT-06.
  - Leve: `Get-PortOwner` encerra qualquer `node.exe` cuja linha de comando contenha o caminho do repositório e `server.ts`. Pode ser outro checkout cujo caminho tenha este como prefixo (P3, não listado).
- **`deliver_git.ps1`**
  - Sem `git add .`: adiciona só os itens do manifesto. Conferi que nenhuma entrada é diretório nem glob.
  - Recusa arquivos já no índice que estejam fora do manifesto.
  - Exige confirmação e push sem force; não faz merge.
  - Exige validação nativa completa com hash do conteúdo.
  - Não apaga dados.
- **`validate_native_windows.ps1`**
  - Roda o E2E com banco e uploads temporários.
  - O passo 12 copia (só leitura) os dados reais para `%TEMP%` e apaga no fim. Se o passo for interrompido, fica uma cópia de áudio privado em `%TEMP%` (observação).
  - O passo 12 depende do `restore-verify`, afetado pelo RT-03.
- **`manifest_hash.ps1`**: correto para o propósito.
- **`ontabs-ops.mts`**
  - `restore-verify` define `ONTABS_DB_PATH` antes do `import()`: confirmado, as sentinelas ficaram intactas (`raw/D_backup/log.txt`, passo 8).
  - A retenção preservou `mydocs/`, a pasta sem manifesto e o `.partial` (passo 5).
  - Backup adulterado é reprovado (passo 3).
  - `test-*` fica fora do backup (passo 2b).
- **Scripts legados que gravam `data/ontabs-store.json`**: `scripts/patch*.ts`, `populateRichMusicLibrary.ts`, `buildCompleteItsOurLove227s.ts`. São ferramentas manuais, sem ligação com `npm test`, ops ou o launcher.

## 8. Resultado por propriedade
| # | Propriedade | Resultado | Base |
|---|---|---|---|
| 1 | Autenticação/autorização | **HELD** | S01–S08, L01–L06, O01 |
| 2 | Isolamento multiusuário | **HELD** | I01–I14 |
| 3 | IDOR/escalada (papéis, admin, M2M) | **HELD** (P3 RT-10) | P01–P09, I07–I08 |
| 4 | Sessão e CSRF | **HELD** (P3 RT-11, RT-12) | C01–C14, L01–L05, T01–T04, E03–E04 |
| 5 | Upload/download/arquivos | **HELD no Linux**; Windows **NOT_TESTED** (RT-04 suspeito: sem Windows/NTFS disponível) | F01–F02, U01–U04, I04/I05/I10 |
| 6 | Integridade e exclusão | **HELD** (P3 RT-09) | D01, D02, G01, G02 |
| 7 | Cotas e regras comerciais | **VIOLATED** (RT-01, P1) | Q03. Mantidas: Q01, Q02, Q04–Q08 |
| 8 | Segurança do Quick Tunnel | **VIOLATED**, parcial (RT-02, P2) | Convite forçado e fechado sem código: N01–N06. Proxy: X01–X07. Estático: RT-06 |
| 9 | Segredos, configuração e logs | **HELD** (P3 RT-10) | E01–E04, X05, estático do launcher |
| 10 | Concorrência/persistência | **HELD** | Q05, Q08, H01, H03, H04 |
| 11 | Promessas comerciais | **HELD** (varredura por amostragem de palavras-chave; P3 RT-13) | Seção 5 |
| 12 | Scripts de workflow/entrega | **HELD** (P3 RT-06) | Seção 7 |
| 13 | Recuperação de backup | **VIOLATED** (RT-03, P2; P3 RT-07, RT-08) | `raw/D_backup/log.txt` |
| 14 | Proteção de dados reais nos testes | **HELD** (P3 RT-05) | Sentinelas OK, nenhum arquivo da árvore modificado, DB/uploads em tmp sob Vitest |

## 9. Bloqueadores
- **RT-01 (P1)**: bypass do HD-07 pelo fluxo visitante→conta.
- **RT-02 (P2)**: compromete o requisito de convite do túnel (HD-10).
- **RT-03 (P2)**: `restore-verify` aprova backup inutilizável.

**Correções sugeridas:**
- RT-01: na reatribuição, respeitar `maxSongs`: não mover o excedente ou deixá-lo pendente, e contabilizar as análises.
- RT-02: checar o balde antes de comparar o código e contar toda tentativa.
- RT-03: falhar se o JSON do banco restaurado não fizer parse. Abrir com um parser estrito, sem o caminho `.corrupt` que zera o banco.

VERDICT: RED_TEAM_REJECTED

## 10. Declaração de não modificação
Não alterei nenhum arquivo em `/home/claude/redteam`, `/home/claude/cand` ou `/home/claude/local/ontabs`. Não fiz commit nem push e não usei ferramentas remotas, de dispositivo ou de navegador. Não abri o `data/ontabs-store.json` real nem o `uploads/` do repositório.
- O build, a suíte e os backends rodaram numa cópia (`git archive`) em `/home/claude/redteam_out/work`.
- Removi do `/tmp` os diretórios temporários que criei (`rt-ontabs-*`, `rt-ops-*` e as sentinelas).
- As sobras deixadas pela própria suíte do desenvolvedor (RT-05) ficaram em `/tmp` como evidência.

Saída final (`raw/99_git_end.txt`):
```
HEAD:
64c84244e007bf88e5661a9d6c61197e5dcc0768
status --porcelain:
(end)
```
O `git status --porcelain` saiu vazio: nenhuma modificação, nem ruído de tsbuildinfo.
