# Registro final de achados — OnTabs

Estados: `OPEN` · `INVESTIGATING` · `FIXED` · `VERIFIED` · `DEFERRED` · `BLOCKED` · `NOT_APPLICABLE`.

Regras:
- **VERIFIED** exige um teste **executado** contra o código corrigido, e o ambiente vai entre colchetes.
- **FIXED** é correção aplicada cuja prova depende do Windows real.
- Nenhum achado foi removido. Errata da D007: `mission-assurance-2027/D007_CLOSURE_LEDGER.md`.

## Verificação separada (14/12) — V-01 a V-17

| ID | P | Achado | Correção | Teste | Estado |
|---|---|---|---|---|---|
| V-01 | P1 | Play inventava ISRC, ano, álbum e link | Metadado só quando real; botão só com referência | productClaims | VERIFIED [CLOUD_LINUX] |
| V-02 | P1 | Conversão só do título: tab vazia que consumia a cota | Servidor responde 400 antes da cota; botões retirados | serverIntegration V-02 | VERIFIED [CLOUD_LINUX] |
| V-03 | P0 | Áudio não apagado com a música | Apagado junto; varredura de órfãos rejeitada (apagaria áudio real) | M-14 | VERIFIED [CLOUD_LINUX] |
| V-04 | P1 | Cota mensal sem reinício; trial sem limite; tudo bloqueado depois do trial | Reinício mensal; trial = Pro; depois do trial, Gratuito (5/mês) | accessStateMachine | VERIFIED [CLOUD_LINUX] |
| V-05 | P2 | Afinação de guitarra gravada para baixo e ukulele | Afinação do instrumento | M-15 | VERIFIED [CLOUD_LINUX] |
| V-06 | P1 | Tab importada fora da biblioteca e do Play | Ganha música própria; aviso ao visitante; `.mxl` explicado | M-18 | VERIFIED [CLOUD_LINUX] |
| V-07 | P1 | Conteúdo do visitante perdido no login | Transferido no cadastro e no login | M-16 | VERIFIED [CLOUD_LINUX] |
| V-08 | P2 | Textos falsos ("9 obras", Premium MIDI, "stems reais", "Canon Rock — JerryC") | Corrigidos | productClaims | VERIFIED [CLOUD_LINUX] |
| V-09 | P2 | Login revelava conta suspensa | Senha verificada antes | M-17 | VERIFIED [CLOUD_LINUX] |
| V-10 | P3 | Range `bytes=-N`; métrica de setlists | Corrigidos | revisão | FIXED |
| V-11 | P2 | Código de convite de exemplo funcionaria | Exemplo recusado | M-13 | VERIFIED [CLOUD_LINUX] |
| V-12 | P2 | Teste chamava síntese de "real" e gravava no banco real | Nome honesto; banco temporário | o próprio teste | VERIFIED [CLOUD_LINUX] |
| V-13 | P2 | Documentos contradiziam o código | Corrigidos, com errata | — | FIXED |
| V-14 | P1 | Teste do túnel saía com 0 sem acesso remoto; `return` sempre dava 0; TLS 1.2 | Código 4; TLS 1.2 ligado | RT-01 (estrutura) | FIXED — prova: homologação Windows |
| V-15 | P2 | Detecção de órfãos contava processos alheios | Filtro pelo repositório e pela porta | — | FIXED — prova: homologação Windows |
| V-16 | P1 | Gate aceitava validação antiga ou com atalhos | 15 etapas + impressão digital do conteúdo | — | FIXED — prova: homologação Windows |
| V-17 | P3 | Exclusão legítima travava a entrega | `git add -A` só se rastreado | — | FIXED — prova: homologação Windows |

## Achados desta missão final

| ID | P | Achado | Correção | Teste | Estado |
|---|---|---|---|---|---|
| F-01 | P0 | Verificações automáticas (E2E, passada adversarial) escreviam no **banco e nos uploads reais** | `ONTABS_DB_PATH` / `ONTABS_UPLOADS_DIR`; backend de verificação sempre em pasta temporária | md5 do banco real igual antes e depois; upload do E2E caiu na pasta isolada | VERIFIED [CLOUD_LINUX] |
| F-02 | P1 | `cloudflared` ausente ou túnel falhando derrubava o app local inteiro | Estágios separados (`LOCAL_STARTUP` / `QUICK_TUNNEL_STARTUP`); app segue local | — | FIXED — prova: homologação Windows |
| F-03 | P1 | Túnel caindo no meio da sessão encerrava o OnTabs | Avisa e mantém o app local | — | FIXED — prova: homologação Windows |
| F-04 | P2 | Porta 3001 ocupada por OnTabs antigo exigia ação manual | Encerra só o OnTabs deste repositório; recusa outros | — | FIXED — prova: homologação Windows |
| F-05 | P2 | Nenhum backup nem restauração provada | WF-06/WF-07: manifesto SHA-256 + restauração isolada + banco aberto | ops tests (detecta 1 byte corrompido) | VERIFIED [CLOUD_LINUX] |
| F-06 | P3 | Testes da automação poluíam `artifacts/ops` | `ONTABS_OPS_OUT` | ops tests | VERIFIED [CLOUD_LINUX] |

## Achados anteriores (M, RT, AE)

| Grupo | Itens | Estado |
|---|---|---|
| M-00 a M-13 (Diretiva Mestre) | portas efêmeras, 413 sem RST, teto por rota, UTF-8, CSP, mapas, selo de áudio, contagem de notas, 500, porta/Job Object, BOM, uploads simultâneos, cadastro | VERIFIED [CLOUD_LINUX]; M-09 e M-10: FIXED (Windows) |
| RT-01, RT-03, RT-04, RT-05 (D007) | túnel → backend, cabeçalhos, react-router, proxy confiável | VERIFIED [CLOUD_LINUX]; RT-05 com Cloudflare real: BLOCKED (túnel externo) |
| RT-02 | vulnerabilidades só de desenvolvimento (vitest/vite) | DEFERRED: não expostas em produção; atualização major (Vite 8/Vitest 5) é P3 |
| RT-06 | token de sessão em `localStorage` | DEFERRED, PENDING_HUMAN_GATE: ver SECURITY_AND_DATA_RECOVERY_REPORT §2 |
| RT-07 | trilha de auditoria sem âncora externa | DEFERRED (P3) |
| AE-01 a AE-06 | AEGIS (outro sistema) | NOT_APPLICABLE ao OnTabs; continuam abertos no AEGIS; nada foi alterado nele |
