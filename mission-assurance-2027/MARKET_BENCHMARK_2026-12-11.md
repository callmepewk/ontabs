# OnTabs — Benchmark de Mercado (pesquisa de 2026-12-11)

Classificação de evidência: **VERIFIED** = página do próprio fornecedor ou ficha na loja de apps; **DECLARED** = alegação de marketing do fornecedor, sem teste independente; **3P** = fonte de terceiros; **UNKNOWN** = não encontrado.
Nenhum produto foi testado por dentro nesta pesquisa: todas as capacidades abaixo são declaradas publicamente, não medidas.

## 1. Quadro por concorrente

| Produto | Modelo de conteúdo / direitos | Capacidades principais | Preço público | Evidência |
|---|---|---|---|---|
| **Songsterr** | Arquivo colaborativo de tabs; terceiros afirmam que as tabs são licenciadas (3P) | Player que rola a tab sincronizada com áudio original, backing track ou playthrough; velocidade, loop, solo/mute, transposição de afinação do synth; download em MIDI, Guitar Pro, MP3 e WAV; **transcrição por IA de 50 tabs completas/mês**; publicação de tabs pelo app; plano para professores | Plus US$ 9,99/mês (R$ 19,90 na loja BR); professor a partir de US$ 29,99/mês | VERIFIED (songsterr.com/plus, App Store) |
| **Ultimate Guitar** | Tabs e cifras de usuários + "Official Tabs" feitas pela equipe; o próprio app diz que paga royalties por todas as tabs | Catálogo de 1,4 milhão+ de tabs; Official Tabs interativas (Pro); **Practice Mode com feedback de nota/ritmo só em Official Tabs**; auto-scroll, transposição, impressão | Pro US$ 9,99/mês; pacote Pro+Courses+Sing US$ 59,99/ano | VERIFIED (help.ultimate-guitar.com, App Store) |
| **Moises** | Processa o áudio do próprio usuário; declara modelos treinados só com conteúdo licenciado (3P) | Separação de stems (grátis: voz, bateria, baixo; pago: guitarra lead/rhythm, acústica/elétrica, teclas, cordas, sopros); detecção de acordes, tom e BPM; mudança de tom e velocidade; importação por Drive, Dropbox, iCloud ou URL pública | Grátis: 5 separações/mês, 5 min; Premium/Pro pagos (tabela completa só com login) | VERIFIED (App Store, moises.ai) |
| **Chordify** | Reconhecimento automático de acordes sobre músicas do catálogo, YouTube ou upload | Acordes sincronizados com batida; transposição, capo, desaceleração, loop; download de acordes em **MIDI** e PDF (Premium); diagramas para violão, piano e ukulele | Premium anual/mensal (valores variam) | VERIFIED (App Store) + 3P |
| **Guitar Pro 8** | Editor desktop; conteúdo é do usuário (mySongBook à parte) | **Importa** Guitar Pro, MIDI, MusicXML, ASCII, TablEdit e PowerTab; **exporta** GP8, MIDI, MusicXML, ASCII, áudio, PDF e PNG; importa áudio para transcrever junto | Licença única de €69,95 (US$ 75) | VERIFIED (guitar-pro.com, Guitar World) |
| **Rocksmith+** | Gravações master e covers licenciados; 5.000+ músicas | **Detecção de notas em tempo real** com guitarra ou baixo de verdade, por cabo Real Tone ou pelo microfone do celular; Riff Repeater; dificuldade adaptativa | US$ 14,99/mês ou US$ 99,99/ano (lançamento) | VERIFIED (ubisoft.com). Reviews 3P relatam detecção pior pelo microfone que pelo cabo |
| **Yousician** | Biblioteca própria de lições e músicas | Microfone ouve o instrumento de verdade; feedback de acerto e tempo em tempo real; jogabilidade estilo "Guitar Hero com guitarra de verdade" | Premium+ (ex.: US$ 179,99/ano em uma ficha da loja) | VERIFIED (App Store, yousician.com) |
| Chord ai (descoberto) | Processa áudio local ou do microfone | Acordes, batida, **voicing e posição**, letra no dispositivo | Pro pago | DECLARED (App Store) |

## 2. Matriz de capacidades × OnTabs (estado medido no repositório local em 2026-12-11)

| # | Capacidade | Melhor referência | OnTabs hoje | Lacuna | Proposta | Prioridade | Complexidade | Dependência / custo | Teste de aceitação |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Catálogo legal | UG/Songsterr (licenças pagas), Rocksmith+ (masters) | **5 obras publicáveis** (CC0, CC-BY, domínio público comprovado); 25 em quarentena | Catálogo público praticamente vazio | Conteúdo original + domínio público curado + licenciamento (editoras ou agregador); upload privado do usuário | **P0 de produto** | Alta (jurídico e comercial) | Contratos de licença: custo UNKNOWN | `/api/catalog` anônimo só retorna `publiclyListable` (teste existe) |
| 2 | Importação simbólica | Guitar Pro 8 (6 formatos) | MIDI ✔ (ida e volta testada); MusicXML, ASCII, GP, PTB e TEF ✘ | 5 formatos | ASCII e MusicXML (parsers locais); GP via biblioteca com licença verificada | P1 | Média | Nenhuma (local) | Ida e volta com comparação semântica |
| 3 | Exportação | Guitar Pro 8 | MIDI, MusicXML, ASCII, PDF ✔ (afinação corrigida no MIDI) | ASCII/MusicXML ignoram a afinação (F5) | Usar a afinação da tab | P1 | Baixa | — | Teste Drop D |
| 4 | Acordes por áudio | Moises, Chordify, Chord ai | Motor local (template de croma + `tonal.js`) | Sem acurácia medida contra referência independente | Benchmark com conjunto anotado e licença compatível | P2 | Média | Conjunto de dados (licença a verificar) | Precisão de acordes ≥ limiar declarado |
| 5 | Separação de stems | Moises | Worker Python local (HDemucs) | Pesos CC BY-NC-SA (HG-01) | Decidir uso comercial; alternativa com licença permissiva | P2 | Média | GPU/CPU local; licença | Benchmark SDR existente |
| 6 | Tab sincronizada com áudio | Songsterr | `SynchronizedTabPlayer` | Só verificado por teste automatizado e E2E de tela | Validação humana de sincronia | P3 | Baixa | — | Desvio áudio↔tab < 20 ms medido |
| 7 | Feedback com instrumento real | Rocksmith+, Yousician, UG Practice | Afinador e prática guiada por microfone (monofônico; oitava e afinação corretas após C2) | **Nunca validado com instrumento físico**; sem avaliação de tempo; sem acordes | Protocolo R-005; avaliação de tempo no Play | P3 | Alta | Nenhuma | R-005 com instrumento físico |
| 8 | Jogo (highway) | Rocksmith+ | Highway com teclado, gamepad e touch; pontuação e combos | Sem entrada por instrumento real no jogo; calibração não verificada | Entrada por microfone com janela de tempo | P4 | Alta | — | Jogo completo com instrumento físico |
| 9 | Levada | (nenhum concorrente pesquisado destaca derivar a levada) | **Derivada das notas, com proveniência e confiança** (C3) | A partir de áudio, não | Onsets de batida no áudio | P2 | Média | — | Fixture com levada conhecida |
| 10 | Transcrição áudio → tab | Songsterr (IA, 50/mês), Guitar Pro (assistida) | Pipeline local declarado; benchmark interno F1 0,66–0,70 em fixtures próprias | Sem referência independente | GuitarSet (CC-BY) como ground truth externo | P2 | Alta | — | F-measure em conjunto externo |
| 11 | Privacidade / local-first | Chord ai (letra no dispositivo) | Microfone e síntese 100% locais; sem chamadas a LLM | Upload ao servidor para conversão | Conversão no navegador quando possível | P2 | Média | — | Rede inspecionada durante a análise |

## 3. Posicionamento proposto

Nenhum concorrente pesquisado declara as quatro coisas ao mesmo tempo:

1. Importação e exportação simbólica (como o Guitar Pro).
2. Análise do áudio do próprio usuário (como Moises e Chordify).
3. Feedback com instrumento real (como Rocksmith+ e Yousician).
4. Processamento local, sem conta em serviço de IA.

A vantagem possível do OnTabs é o **fluxo integrado e local-first, com proveniência explícita**: toda tab, acorde, levada e técnica diz de onde veio e com que confiança. Isso só vale como vantagem quando:

- o item 7 for validado com instrumento físico;
- existir um catálogo legal mínimo (item 1).

**Limite:** concorrer em volume de catálogo exige licenças pagas (UG e Songsterr declaram pagar royalties). O OnTabs não deve competir nisso sem decisão comercial e jurídica.

## Fontes (acessadas em 2026-12-11)
- https://www.songsterr.com/a/wa/plus · https://songsterr.com/a/wa/app · https://www.songsterr.com/teacher-plan · https://apps.apple.com/BR/app/id399211291
- https://help.ultimate-guitar.com/en/articles/6741293-subscriptions · https://help.ultimate-guitar.com/en/articles/6741293-unlocking-musical-potential-a-guide-to-ultimate-guitar-s-subscription-options · https://apps.apple.com/app/apple-store/id357828853
- https://apps.apple.com/us/app/1515796612 · https://moises.ai//blog/latest/moises-features/
- https://apps.apple.com/us/app/-/id1073624757 · https://www.itechguides.com/products/chordify/
- https://www.guitar-pro.com/docs/gp8/basics/intro/overview · https://guitarworld.com/news/guitar-pro-8
- https://ubisoft.com/r/rocksmith_plus_on_pc · https://news.ubisoft.com/en-us/article/5hpQDHFaykwaEwBlMI5g6D/ · https://www.nme.com/reviews/rocksmith-review-bloated-but-undeniably-useful-3304271
- https://yousician.com/lp/yousician-us · https://apps.apple.com/us/app/id959883039?mt=8
- https://apps.apple.com/ca/app/id1446177109?l=en-ca (Chord ai)
