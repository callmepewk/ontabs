# ONTABS — MANDATO CTO 4.1: PROTOCOLO DE BENCHMARK EXPERIMENTAL REAL
**Projeto:** OnTabs (`callmepewk/ontabs`)  
**Data:** 07 de Novembro de 2026  
**Auditor Responsável:** Gap Finder & Antigravity Twin  

---

## 1. OBJETIVO DO BENCHMARK
Avaliar objetivamente e sem favorecimento o desempenho real das tecnologias selecionadas nas 7 músicas que apresentaram os defeitos relatados pelo CTO Pedro Henrique no OnTabs.

Nenhum modelo ou serviço será aprovado por marketing ou especificações de catálogo. A homologação exige:
1. Execução no conjunto de gravações reais.
2. Comparação de métricas objetivas (SDR, bleed, F1 de transcrição, erro de alinhamento em ms).
3. **Escuta humana independente e obrigatória** dos stems resultantes e das transcrições.

---

## 2. DATASET CONTROLADO DE REFERÊNCIA

| ID | Faixa | Artista | Desafio Musical Central | Instrumentos Críticos a Isolar |
|---|---|---|---|---|
| **REF-01** | *Show Me How* | Men I Trust | Espaço Lo-Fi / Dream Pop, tempo laid-back, evitar qualquer teclado mecânico invasivo | Guitarra clean com reverb, baixo suave, bateria lo-fi, voz sussurrada |
| **REF-02** | *Summer Sun* | Common Saints | Densidade psicodélica/soul, dedilhado e solos expressivos | Guitarra solo, violão base, contrabaixo dinâmico, bateria groove |
| **REF-03** | *Garota de Ipanema* | Tom Jobim / Vinicius | Síncope de bossa nova, violão de nylon com toques sutis e dinâmica contida | Violão de nylon (João Gilberto), flauta/piano, contrabaixo acústico |
| **REF-04** | *Construção* | Chico Buarque | Compasso 3/4 dramático, orquestração progressiva e polifonia densa | Violão acústico, coro/vocal, cordas orquestrais, percussão ternária |
| **REF-05** | *(I Can't Get No) Satisfaction* | The Rolling Stones | Riff de fuzz/overdrive de guitarra, ritmo acelerado de rock britânico | Riff principal de guitarra, baixo pulsante, bateria 4/4 driving |
| **REF-06** | *Blackbird* | The Beatles | Violão fingerpicking folk solo em intervalos de 10ª com batida de pé | Violão de aço dedilhado, batida percussiva, canto de pássaros |
| **REF-07** | *Wish You Were Here* | Pink Floyd | Violão de 12 cordas acústico com cordas 1 e 2 soando abertas | Violão 12 cordas, violão solo de 6 cordas, voz de David Gilmour |

---

## 3. MÉTRICAS OBJETIVAS DE AVALIAÇÃO

### 3.1 Separação de Stems
- **SDR (Source-to-Distortion Ratio):** Medição da pureza acústica do stem isolado (meta: > 10.0 dB para vocal e baixo, > 8.0 dB para guitarras).
- **Bleed (Vazamento entre pistas):** Energia residual indesejada de outros instrumentos na faixa isolada (meta: < -24 dB).
- **Artefatos de Fase / Phasing:** Ausência de "swishing" ou efeito de "aquário" nos agudos de pratos e ressonância de cordas.

### 3.2 Transcrição Instrumental
- **Onset F1-Score:** Precisão na detecção do instante de início da nota com tolerância de ±50ms (meta: > 85%).
- **Pitch Accuracy:** Exatidão na detecção da frequência fundamental da nota (meta: > 90% das notas cromáticas corretas).
- **Alocação de Braço (Fretboard Ergonomics):** Coerência da posição sugerida para mão esquerda no violão/guitarra (custo de movimento e saltos excessivos minimizados via Dijkstra).

### 3.3 Sincronização de Letra
- **Erro Médio de Alinhamento (MAE):** Diferença temporal entre o início fonético real da palavra cantada e a marcação no HUD (meta: < 40ms).
- **Alinhamento Silábico / Word-Level:** Capacidade de acompanhar sustentação de notas longas sem salto prematuro para a próxima palavra.

### 3.4 Desempenho e Viabilidade Operacional
- **Tempo de Processamento:** Tempo total de análise offline por minuto de áudio.
- **Consumo de Hardware:** Compatibilidade nativa com Windows 11 + GPU AMD RX 6600M (DirectML/CPU).
- **Custo Financeiro:** Custo unitário por música e viabilidade de armazenamento e cache.

---

## 4. PROTOCOLO DE AUDIÇÃO HUMANA

Nenhuma faixa é validada sem a realização das 10 etapas de escuta crítica:
1. Gravação de referência original em estéreo de alta resolução.
2. Stem de vocal isolado (verificar ausência de instrumentos vazados).
3. Stem de bateria isolada (verificar transientes de bumbo e caixa sem resquício tonal).
4. Stem de baixo isolado (verificar clareza da fundamental sem embolar com o bumbo).
5. Stem de guitarras isoladas (verificar se violão e guitarra elétrica estão claros).
6. Faixa "Minus Guitar" (base sem guitarra para tocar junto).
7. Faixa "Minus Bass" (base sem baixo para o baixista tocar junto).
8. Transcrição MIDI/SoundFont reproduzida isoladamente (verificar precisão melódica).
9. Reprodução sincronizada da Highway do OnTabs Play com a base real.
10. Teste sensorial com instrumentos reais conectados ou acompanhamento acústico.
