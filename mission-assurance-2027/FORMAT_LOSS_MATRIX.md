# Matriz de formatos e perdas de conversão — Diretiva 006 §5

Data: 2026-12-11. Escopo: o que cada formato **realmente** preserva no OnTabs hoje. A regra da diretiva vale: um formato só conta como suportado se houver teste semântico de ida e volta, e não apenas porque o arquivo é aceito ou gerado.

Legenda: ✔ preservado e testado · ≈ preservado com aproximação declarada · ✘ perdido · — não se aplica.

## 1. Situação por formato

| Formato | Importa | Exporta | Ida e volta semântica testada | Situação |
|---|---|---|---|---|
| **MusicXML** (`.musicxml`/`.xml`, partwise) | ✔ (novo, 006) | ✔ (reescrito, 006) | ✔ `musicXmlRoundTrip.test.ts` (2 ciclos idempotentes) + E2E na UI | **IMPLEMENTADO**; o XML exportado valida contra o XSD oficial do W3C (MusicXML 4.0); importa os 17 exemplos do repositório W3C sem erro |
| MusicXML compactado (`.mxl`) | ✘ (erro claro) | ✘ | — | DEFERRED (precisa de descompactação zip no navegador) |
| **MIDI** (SMF 0/1) | ✔ (004) | ✔ | ✔ `midiRoundTrip.test.ts` | IMPLEMENTADO (Diretiva 004) |
| **ASCII tab** (dialeto OnTabs) | ✔ (005) | ✔ | ✔ `asciiRoundTrip.test.ts` | IMPLEMENTADO |
| ASCII tab genérico (internet) | ≈ (ritmo aproximado, avisado) | — | parcial | PARCIAL por natureza do formato |
| ASCII **simplificado** | — | ✔ (regra rítmica, 006) | ✔ teste da regra | Corrigido: antes descartava uma nota sim, outra não |
| Guitar Pro 3–8 | ✘ | ✘ | — | Viável: ver §3 |
| PowerTab (`.ptb`) | ✘ | ✘ | — | Ver §3 |
| TablEdit (`.tef`) | ✘ | ✘ | — | Ver §3 |
| PDF / HTML imprimível / ChordPro | — | ✔ | — (saída visual) | Exportação de leitura; não é intercâmbio |

## 2. O que cada formato preserva

| Atributo | MusicXML (006) | MIDI | ASCII OnTabs | ASCII simplificado |
|---|---|---|---|---|
| Afinação (inclusive alternativas e sustenidos) | ✔ `staff-tuning` + `tuning-alter` | ≈ só implícita (altura); a afinação vai como metadado próprio | ✔ rótulos | ✔ |
| Ordem das cordas | ✔ (`line=1` = mais grave) | ≈ reconstruída pelo otimizador | ✔ | ✔ |
| Corda / casa | ✔ `<string>`/`<fret>`, conferidos contra a altura (incoerência → recalcula e avisa) | ≈ recalculadas | ✔ | ✔ |
| Altura | ✔ | ✔ | ✔ (via afinação) | ✔ |
| Instante de ataque | ✔ na grade de 12 divisões/semínima (semicolcheia e tercina de colcheia exatas) | ✔ (resolução de ticks) | ≈ grade de 125 ms; sobreposição é **avisada** no arquivo | ≈ |
| Duração | ✔ (voz única: limitada ao próximo ataque; cruzando a barra → ligadura `<tie>`) | ✔ | ≈ | ≈ |
| Acordes (simultâneos) | ✔ `<chord/>` | ✔ | ✔ | ✔ (acorde inteiro ou nada) |
| Pausas | ✔ `<rest/>` explícitas | implícitas | implícitas | implícitas |
| Andamento | ✔ inicial; mudanças **lidas** e aplicadas aos tempos na importação | ✔ | ✔ cabeçalho | ✔ |
| Fórmula de compasso | ✔ (`tab.rhythm.timeSignature`; padrão 4/4) | ≈ | ✘ | ✘ |
| Técnicas | ✔ hammer, pull, slide (início na origem, fim no destino), bend (`bend-alter` em semitons), harmônico, vibrato (`wavy-line`), palm mute (`other-technical`) | ✘ | ✔ h p / \ b ~ <n> | ✔ |
| Dinâmica (velocity) | ✔ atributo `dynamics` | ✔ | ✘ | ✘ |
| Título / artista | ✔ | ≈ | ✔ | ✔ |
| Proveniência | ✔ `miscellaneous-field ontabs-provenance` na exportação. Na importação **não** se confia: o servidor define a proveniência | ✘ | ✘ | ✘ |

## 3. Perdas inevitáveis declaradas (MusicXML)

1. **Uma voz por pauta.** Se uma nota longa continua enquanto outra começa, a primeira é encurtada até o novo ataque. Na importação, várias vozes (`<backup>`) são lidas e todas as notas entram com seus tempos corretos.
2. **Grade de quantização** de 1/12 de semínima. Ataques fora da grade são arredondados (a 120 BPM, o erro máximo é de ~21 ms). Durações fora dos valores padrão saem sem `<type>`, o que o esquema permite.
3. **Mudanças de andamento**: a tab guarda só um BPM. Os tempos absolutos ficam corretos, mas exportar de novo grava um andamento único.
4. **Apojaturas** (`<grace>`) e **percussão** (`<unpitched>`) são ignoradas e contadas no aviso.
5. **Partes múltiplas**: importa a parte de tablatura, ou a primeira, e avisa quantas foram ignoradas.
6. **Capo**: os trastes são lidos relativos ao capo, como no arquivo, e o capo é avisado. O modelo da tab não tem campo de capo no importador.
7. Não são lidos: letra, cifras (`<harmony>`), repetições/saltos (`<repeat>`, D.C.) e dedilhado da mão direita. Repetições **não são expandidas**: o resultado é a leitura linear do arquivo.
8. **Segurança**: `<!ENTITY>` é recusado, nada externo é carregado (sem XXE), o aninhamento é limitado e o arquivo tem teto de 5 MB.

## 4. Avaliação de parsers com licença compatível (não é parecer jurídico)

| Formato | Opção encontrada | Licença declarada | Situação técnica verificada aqui | Recomendação |
|---|---|---|---|---|
| Guitar Pro 3/4/5, GPX (6), GP7/8 | **alphaTab** `@coderline/alphatab` 1.9.0 (já é dependência do projeto) | MPL-2.0 (lido em `node_modules/@coderline/alphatab/package.json`) | **Spike executado**: Tab OnTabs → alphaTex → Score → `.gp` (GP7, zip) → `ScoreLoader` → Score. Título, tempo 90, afinação Drop D e notas voltaram (`evidence/2026-12-11_directive006/gp7_alphatab_spike.txt`) | Próximo passo de baixo risco: mapear `Score` do alphaTab → `Tab` e testar ida e volta. A MPL-2.0 é *copyleft* por arquivo; usar a biblioteca sem modificá-la é o cenário comum, mas a conformidade deve ser confirmada por quem responde juridicamente |
| PowerTab (`.ptb`) | Não suportado pelo alphaTab. O TuxGuitar tem importador, em Java | TuxGuitar: LGPL (conforme o projeto; confirmar a versão) | Não testado | Portar código LGPL para o bundle web cria obrigações de distribuição. Alternativa: orientar o usuário a converter `.ptb` → `.gp`/MusicXML (o PowerTab Editor e o TuxGuitar exportam) |
| TablEdit (`.tef`) | Nenhum parser aberto conhecido; formato proprietário | — | — | Não implementar engenharia reversa. O TablEdit exporta MusicXML e MIDI, que já são importados |

## 5. Evidências

- `src/engine/__tests__/musicXmlRoundTrip.test.ts` (9 testes): ida e volta completa, idempotência, convenção de legato, arquivo de terceiros com 2 vozes, apojatura, anacruse e mudança de andamento, entradas hostis, posição incoerente.
- `docs/engineering/evidence/2026-12-11_directive006/musicxml_xsd_validation.txt`: validação XSD (W3C `musicxml.xsd`, commit 061b4540).
- `.../musicxml_w3c_examples_import.txt`: 17/17 exemplos oficiais importados. O tutorial de tablatura (5h7, 8p7p5) é lido com cordas, casas e técnicas corretas.
- `.../e2e/directive006_e2e_report.json`: upload MusicXML pela UI em Chrome, com correspondência semântica nota a nota após gravar no servidor.
