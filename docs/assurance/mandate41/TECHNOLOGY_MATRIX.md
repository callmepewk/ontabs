# ONTABS — MANDATO CTO 4.1: MATRIZ TECNOLÓGICA & CLASSIFICAÇÃO COMPARATIVA
**Projeto:** OnTabs (`callmepewk/ontabs`)  
**Data:** 07 de Novembro de 2026  
**Auditor Responsável:** Antigravity Twin & Gap Finder  

---

## 1. CRITÉRIOS DE CLASSIFICAÇÃO

Cada tecnologia avaliada recebe uma das classificações constitucionais do Mandato 4.1:

- `CANDIDATE`: Mapeada e em avaliação preliminar.
- `BENCHMARKED`: Testada e comparada quantitativamente no dataset de referência.
- `APPROVED_FOR_POC`: Aprovada tecnicamente e juridicamente para Prova de Conceito integrada.
- `APPROVED_FOR_PRODUCTION`: Homologada em escuta humana, robustez e viabilidade comercial.
- `REJECTED`: Reprovada por deficiência técnica ou inadequação musical.
- `BLOCKED_BY_LICENSE`: Excelente tecnicamente, mas juridicamente proibida para uso comercial (ex: CC BY-NC 4.0).
- `BLOCKED_BY_COST`: Inviável financeiramente para a escala pretendida pelo OnTabs.
- `BLOCKED_BY_QUALITY`: Qualidade acústica ou precisão abaixo do padrão mínimo aceitável.
- `BLOCKED_BY_INTEGRATION`: Incompatível com a arquitetura headless / web / Windows 11.

---

## 2. MATRIZ CONSOLIDADA DE AVALIAÇÃO

| Domínio | Tecnologia | Licença Código / Pesos | Custo Estimado | Classificação Constitucional | Justificativa Técnica & Decisão |
|---|---|---|---|---|---|
| **Separação de Stems** | **BS-RoFormer (ViperX/MelBand)** | MIT / Permissiva | Gratuito (Local / DirectML) | **APPROVED_FOR_POC** | Líder global em SDR (>12.5 dB) no benchmark MUSDB18-HQ. Excelente separação vocal/bateria/baixo. |
| **Separação de Stems** | **Demucs v4 (htdemucs_6s)** | MIT / MIT | Gratuito (Local) | **APPROVED_FOR_POC** | Separa 6 stems nativos incluindo guitarra e piano. Robusto, maduro e auditável. |
| **Separação de Stems** | **Moises API (Music.AI)** | Proprietária / B2B | \$0.04 a \$0.08 por min | **APPROVED_FOR_POC** | Padrão da indústria em separação de guitarras, teclados e peças de bateria com alta pureza harmônica. |
| **Separação de Stems** | **Klangio Separation Engine** | Proprietária / B2B | Integrado ao plano API | **APPROVED_FOR_POC** | Especializado em isolar violões e guitarras com foco direto em transcrição de notas e acordes. |
| **Separação de Stems** | **LALAL.AI** | Proprietária | \$0.15 a \$0.25 por min | **CANDIDATE** | Separação rica em 10 stems, porém custo unitário por música elevado frente ao Moises. |
| **Separação de Stems** | **AudioShake** | Proprietária Enterprise | \$0.50+ por min / Setup | **BLOCKED_BY_COST** | Modelo de preços voltado a gravadoras multinacionais para sync licensing. Inviável para o OnTabs. |
| **Separação de Stems** | **Open-Unmix (UMX)** | MIT / MIT | Gratuito | **REJECTED** | Defasado. SDR de apenas ~6 dB gera vazamento inaceitável e artefatos metálicos. |
| **Transcrição / MIDI / Tab** | **Spotify Basic Pitch** | Apache-2.0 / Apache-2.0 | Gratuito (Local ONNX) | **APPROVED_FOR_POC** | Roda nativamente no Windows 11 via ONNX Runtime com DirectML/CPU. Excelente detecção de onsets e pitch bend sem restrição de licença. |
| **Transcrição / MIDI / Tab** | **Klangio (Guitar2Tabs / API)** | Proprietária / B2B | Pay-per-song / Tier | **APPROVED_FOR_POC** | A única API do mercado que resolve nativamente o mapeamento de cordas e casas ergonômicas, afinações e exportação Guitar Pro. |
| **Transcrição / MIDI / Tab** | **NeuralNote (MuScriptor v2)** | Apache-2.0 / **CC BY-NC 4.0** | Gratuito (Local) | **BLOCKED_BY_LICENSE** | Embora o código seja Apache, os pesos pré-treinados do MuScriptor são expressamente não comerciais. Não pode ser distribuído ou operado comercialmente no OnTabs. |
| **Transcrição / MIDI / Tab** | **ByteDance MT3** | Apache-2.0 / Permissiva | Gratuito (Local pesada) | **CANDIDATE** | Transcrição polifônica multi-instrumento impressionante, porém exige alta capacidade computacional de GPU. |
| **Transcrição / MIDI / Tab** | **Melodyne (DNA)** | Proprietária | Licença Desktop DAW | **BLOCKED_BY_INTEGRATION** | Software fechado para DAWs; não possui API headless ou SDK para automação de backend. |
| **MIR / Tempo / Beats** | **Madmom** | 2-Clause BSD | Gratuito (Python) | **APPROVED_FOR_POC** | Padrão ouro acadêmico em Beat Tracking e Downbeat Tracking com redes neurais DBN. Extrai compassos reais sem BPM fixo. |
| **MIR / Harmonia / Chords** | **Essentia (MTG UPF)** | AGPLv3 / Licença Comercial | Gratuito (Open) / Fee | **APPROVED_FOR_POC** | Extração precisa de HPCP, acordes maiores/menores/sétimas, tonalidade e detecção de timbre. |
| **Letra / Sincronização** | **Tonael (Cohesium AI)** | Proprietária / B2B API | Por faixa / créditos | **APPROVED_FOR_POC** | Projetado exclusivamente para voz cantada sobre arranjos densos. Gera timestamps precisos no nível de palavra e letra. |
| **Letra / Sincronização** | **WhisperX (Forced Align)** | BSD-2 / Permissiva | Gratuito (Local) | **APPROVED_FOR_POC** | Executado sobre o vocal isolado (separado por RoFormer), alinha palavras da letra canônica com desvio inferior a 50ms. |
| **Estrutura Musical** | **All-In-One Music Structure** | MIT / Permissiva | Gratuito (Local) | **APPROVED_FOR_POC** | Identifica funcionalmente Intro, Verso, Refrão, Ponte, Solo e Outro com timestamps verificáveis. |

---

## 3. ARQUITETURA RECOMENDADA PELO GABINETE TÉCNICO

O diagnóstico adversarial do Gap Finder concluiu que **nenhuma tecnologia isolada resolve todos os elos da cadeia com perfeição**. Portanto, a recomendação para o OnTabs é uma **Arquitetura de Pipeline Especializada**:

1. **Camada 1 — Separação Primária de Stems:**  
   - Modelo Local: **BS-RoFormer / HTDemucs v4** (Vocal, Bateria, Baixo, Outros/Guitarra).  
   - Provedor B2B / Cloud Fallback: **Moises API / Klangio API** para separações cirúrgicas de guitarra solo vs. guitarra rítmica.
2. **Camada 2 — Compreensão Rítmica & Harmônica (MIR):**  
   - **Madmom** para Tempo Map com flutuações humanas reais (sem BPM fixo engessado).  
   - **Essentia HPCP** para progressão de acordes cronometrada e tonalidade.
3. **Camada 3 — Transcrição Instrumental:**  
   - **Spotify Basic Pitch (ONNX Runtime / DirectML)** para transcrição polifônica auditável dos stems de instrumento isolados.  
   - **Otimizador Ergonômico de Tablatura (Dijkstra Fretboard Mapper)** para converter eventos de pitch em cordas e casas jogáveis no braço do instrumento.
4. **Camada 4 — Sincronização Vocal:**  
   - **Tonael API** (produção cloud) e **WhisperX forced alignment** (execução local sobre vocal stem isolado).
5. **Camada 5 — Síntese e Gameplay no TabsPlay:**  
   - O áudio do acompanhamento (`backing track`) deve ser estritamente composto pelos stems extraídos da gravação real (sem voz e sem o instrumento selecionado no modo Minus).  
   - O áudio do instrumento do jogador provém exclusivamente das interações no Highway, executando as notas transcritas da faixa isolada correspondente.
