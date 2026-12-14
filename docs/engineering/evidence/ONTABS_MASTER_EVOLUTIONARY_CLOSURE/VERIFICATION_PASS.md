# Verificação separada — achados e tratamento

**Quem verificou:** um agente que não implementou as mudanças. Recebeu só o repositório e um roteiro e
trabalhou somente em leitura. É **automatizado; não é auditoria humana independente** (SEC-07 segue pendente).
**Quando:** 14/12, de 12:25 a 12:36, sobre o estado da cloud. Reprodução em `/tmp`, sem tocar no repositório.

Resultado: 17 achados (V-01 a V-17), corrigidos e verificados na nuvem Linux, salvo onde indicado.

| ID | Sev. | Achado | Tratamento | Teste |
|---|---|---|---|---|
| V-01 | Alto | O Play exibia ISRC "ISRC-BR-BMG-1964", ano 1964, álbum e link do Spotify **inventados** para qualquer tab. A demo trazia "CC-MUSOPEN-2005" | Metadado só quando vem de dado real. O botão "Gravação Original" só aparece com ISRC ou link reais. A demo virou "Treino de demonstração (padrão rítmico sintético)" | productClaims (ISRC e textos inventados) |
| V-02 | Alto | "Demonstração calibrada em estúdio" e "Obras Auditadas" convertiam **só o título**. Resultado: tab vazia que consumia a cota | Botões retirados; a demo abre o Play. O servidor recusa conversão sem áudio e sem notas (400 `NO_MUSICAL_CONTENT`) **antes** de consumir a cota | serverIntegration V-02 |
| V-03 | Alto | Apagar a música deixava o áudio no disco para sempre | Apagar a música apaga o áudio. Áudio órfão antigo **não** é apagado automaticamente: com banco de teste, a varredura apagaria áudio real. Lista somente leitura: `scripts/audit/orphanAudioReport.mts` | M-14 |
| V-04 | Alto | Cota mensal nunca zerava. O trial não tinha limite. Depois do trial, tudo ficava bloqueado, inclusive o Gratuito anunciado (5/mês) | Contagem por mês com reinício. Trial com a cota Pro (60/mês). Depois do trial, cai no Gratuito (5/mês) | accessStateMachine, adminAuthorization |
| V-05 | Médio | Conversão gravava a afinação de guitarra para baixo e ukulele | A afinação gravada é a do instrumento | M-15 |
| V-06 | Médio | Tab importada (MIDI, MusicXML ou texto) sem música não aparecia na Biblioteca e o Play dava "não encontrada". O visitante recebia 401 sem explicação. O seletor aceitava `.mxl` | Tab nova sem `songId` ganha uma música própria. O visitante recebe uma mensagem clara. `.mxl` saiu do seletor e explica por quê | M-18 |
| V-07 | Médio | O que se convertia como visitante sumia depois do cadastro ou login | Transferência para a conta no cadastro e no login (`X-Visitor-Id` do navegador; sem cabeçalho, o servidor gera um id novo e não há o que transferir) | M-16 |
| V-08 | Baixo | Textos falsos: "9 obras" (fixo); "Exportação MIDI e MusicXML" vendida como Premium (é livre); "stems de áudio real"; "Canon Rock — JerryC" para um arpejo de Dó; "gravação original sincronizada"; "Fidelidade Real" | Textos corrigidos; a contagem do catálogo vem da API | productClaims (+4 expressões) |
| V-09 | Baixo | O login revelava "Conta suspensa" antes de verificar a senha | A senha é verificada primeiro | M-17 |
| V-10 | Baixo | Range `bytes=-N` recebia 416. A métrica de setlists do admin contava só os do próprio admin | Corrigidos | revisão |
| V-11 | Baixo | O código de convite do arquivo de exemplo funcionaria se fosse copiado sem editar | O código de exemplo é recusado (o cadastro fecha) | M-13 (indireto) |
| V-12 | Médio | O teste chamava de "guitarra real" um WAV sintetizado e gravava no `data/ontabs-store.json` real | Descrição honesta e banco temporário | o próprio teste |
| V-13 | Médio | O ledger e o registro afirmavam coisas que o código desmentia (PRD-01/03, DAT-02, §5 contra §0-A, D007 §4) | Documentos corrigidos nesta rodada (ver abaixo) | — |
| V-14 | Médio | Com `-TestOnly`, túnel sem acesso remoto saía com 0. Além disso, o `return` dentro do `try` sempre saía com 0 (achado do executor ao corrigir). TLS 1.2 não estava garantido | Túnel sem 200 remoto → código 4. `return` retirado. TLS 1.2 ligado | RT-01 (estrutura); **Windows pendente** |
| V-15 | Médio | Detecção de órfãos contava qualquer cloudflared ou node da máquina | Só processos deste repositório ou da porta 3001 | **Windows pendente** |
| V-16 | Médio | O gate de entrega aceitava validação com `-SkipTunnel` ou antiga | Exige as 13 etapas, sem atalhos, e a **mesma impressão digital** do conteúdo do manifesto (`scripts/manifest_hash.ps1`) | **Windows pendente** |
| V-17 | Baixo | Item ausente no manifesto travava a entrega, mesmo sendo uma exclusão legítima | Ausente e rastreado = exclusão registrada (`git add -A`); ausente e não rastreado = erro | **Windows pendente** |

**Limites desta verificação:**
- `productClaims.test.ts` é uma **lista de proibições conhecidas**. Ela impede o retorno do que já foi achado, mas não prova que não exista outra promessa falsa.
- Os scripts PowerShell foram revisados só por leitura: nada foi executado no Windows.
