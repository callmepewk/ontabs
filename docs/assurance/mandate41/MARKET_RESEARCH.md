# ONTABS — MANDATO CTO 4.1: PESQUISA PROFUNDA DE MERCADO & TECNOLOGIAS MIR / AI
**Projeto:** OnTabs (`callmepewk/ontabs`)  
**Autoridade:** Founder / CEO / CTO / Principal Architect (Pedro Henrique, `@callmepewk`)  
**Coordenação:** Antigravity Twin | **Implementação:** CTO Runner | **Auditoria Independente:** Gap Finder  
**Data:** 07 de Novembro de 2026  
**Status Constitucional Inicial:** `REJECTED — NOT HOMOLOGATED`  

---

## 1. VISÃO GERAL & DIRETRIZ ESTRATÉGICA

O Mandato 4.1 estabelece uma ruptura definitiva com qualquer tentativa de improvisação ou remendo sintético ("comping" em contratempo de teclado MIDI, timbres aproximados ou progressões cíclicas inventadas).

A engenharia do OnTabs investigou de forma exaustiva o ecossistema global de **Music Information Retrieval (MIR)** e **Music Audio AI**, cobrindo 5 domínios críticos:
1. **Separação de Fontes Musicais (Audio Source Separation / Stems)**
2. **Transcrição Musical Multinstrumental & Polifônica (Audio-to-MIDI / Audio-to-Tab)**
3. **Music Information Retrieval (Batida, Downbeat, Tonalidade, Acordes, Métricas)**
4. **Alinhamento & Sincronização de Letra e Voz Cantada (Forced Lyrics Alignment)**
5. **Análise Estrutural e Segmentação de Partes da Música (Structural Segmentation)**

---

## 2. CATEGORIA A: SEPARAÇÃO DE FONTES MUSICAIS (STEMS)

| Tecnologia | Mantenedor / Empresa | Tipo / Arquitetura | Licença Software | Licença dos Pesos | Capacidade de Extração | Vazamento & Artefatos | Adequação OnTabs |
|---|---|---|---|---|---|---|---|
| **BS-RoFormer / MelBand-RoFormer** | ZFTurbo / ByteDance / Lucidrains | Open Source (PyTorch / ONNX) Band-Split Rotary Transformer | MIT | MIT / Apache-2.0 | Vocais, Bateria, Baixo, Outros. Modelos especializados para Guitarra e Piano. | SDR > 12.5 dB (Estado da arte absoluto no Sound Demixing Challenge). Mínimo vazamento vocal. | **APPROVED_FOR_POC** (Mais alta qualidade open-source local) |
| **Demucs v4 (HTDemucs)** | Meta AI Research | Open Source (Hybrid Transformer) | MIT | MIT | 4 stems padrão (Drums, Bass, Vocals, Other) ou 6 stems (inclui Guitar e Piano no `htdemucs_6s`). | SDR ~9.0 - 10.5 dB. Preserva dinâmica, mas vazamento perceptível de guitarra no stem "other". | **APPROVED_FOR_POC** (Robusto, estável, nativo em PyTorch) |
| **Moises API (Music.AI)** | Moises Systems Inc. | SaaS Enterprise API / Cloud & Edge | Proprietária (Comercial) | Comercial | Vocais, Bateria, Baixo, Guitarras (Clean/Dist), Teclados, Outros, Backing Vocals, Peças de Bateria (Kick/Snare/Hi-Hat). | SDR de estúdio profissional. Excelente isolamento de guitarras e instrumentos harmônicos. | **APPROVED_FOR_POC** (Benchmark comercial e opção para Cloud B2B) |
| **Klangio Transcription API** | Klangio GmbH | SaaS API Especializada | Proprietária (Comercial) | Comercial | Stem separation integrado com foco direto em transcrição de Guitarra, Baixo, Piano e Vocais. | Otimizado especificamente para pós-processamento em tablaturas e partituras. | **APPROVED_FOR_POC** (Integração direta com geração de Guitar Pro/MusicXML) |
| **Ultimate Vocal Remover (UVR5)** | Anjok07 & UVR Community | Software Desktop / CLI Ensembling | MIT | Variável por modelo | Suporta ensembles combinando MDX-Net, Demucs v4 e VR Architecture. | Excelente para limpeza cirúrgica de vocais e remoção de reverb/eco. | **CANDIDATE** (Útil para pré-processamento de vocal) |
| **LALAL.AI** | OmniScience Corp. | SaaS API Comercial | Proprietária | Comercial | 10 stems (Vocal, Bateria, Baixo, Guitarra Elétrica, Violão, Piano, Sintetizador, Cordas, Sopros). | Boa separação, mas custo elevado por minuto de áudio e dependência externa total. | **CANDIDATE** (Monitorar custo) |
| **AudioShake** | AudioShake Inc. | B2B Enterprise API | Proprietária | Comercial | Separação de hastes multi-track e isolamento para sincronização e licenciamento. | Alta fidelidade, voltado a gravadoras e grandes catálogos. Custo enterprise elevado. | **CANDIDATE** (Alto custo de entrada) |
| **Open-Unmix (UMX)** | Inria | Open Source (Bi-LSTM) | MIT | MIT | 4 stems básicos (Vocals, Drums, Bass, Other). | Modelo clássico com SDR significativamente inferior a Transformers modernos (~5.5-6.5 dB). | **REJECTED** (Tecnologia defasada em relação a RoFormer e HTDemucs) |

---

## 3. CATEGORIA B: TRANSCRIÇÃO MULTINSTRUMENTAL (AUDIO-TO-TAB / MIDI)

| Tecnologia | Mantenedor | Licença Código | Licença dos Pesos | Instrumentos | Detecção Polifônica & Tablatura | Veredito & Restrição |
|---|---|---|---|---|---|---|
| **Spotify Basic Pitch** | Spotify Audio Intelligence Lab | Apache-2.0 | Apache-2.0 | Universal / Polifônico | Onsets, offsets, pitch contínuo, pitch bend. Roda nativamente via **ONNX Runtime** no Windows 11. | **APPROVED_FOR_POC** (Livre de restrições comerciais, leve, rápido) |
| **Klangio (Guitar2Tabs / Transcription Studio)** | Klangio GmbH | Comercial / API | Comercial | Violão Aço/Nylon, Guitarra Elétrica, Baixo, Piano, Bateria | Transcrição completa com afinações alternativas, atribuição de cordas e casas, técnicas (hammer, pull, slide, bend) e exportação Guitar Pro/MusicXML. | **APPROVED_FOR_POC** (A mais madura solução comercial para tablatura) |
| **NeuralNote (MuScriptor)** | Kyutai / Mirelo / DamR | Apache-2.0 | **CC BY-NC 4.0 (Não Comercial)** | Multi-instrumental (Guitarra, Baixo, Piano, Full Mix) | Altíssima precisão polifônica em guitarras, mas os pesos possuem licença expressamente NÃO COMERCIAL. | **BLOCKED_BY_LICENSE** (Proibido para produção comercial do OnTabs sob CC BY-NC) |
| **ByteDance MT3 / Google MT3** | ByteDance / Magenta Research | Apache-2.0 | Permissiva | 128 instrumentos MIDI (Multitrack Transformers) | Transcreve simultaneamente múltiplos instrumentos com tokens de programa MIDI. Requer inferência pesada. | **CANDIDATE** (Benchmark de qualidade de transcrição de orquestra/banda) |
| **Omnizart** | MIR Lab Taiwan | Apache-2.0 | Apache-2.0 | Piano, Guitarra, Bateria, Vocais, Acordes | Transcreve notas e acordes com modelos dedicados para cada instrumento. | **CANDIDATE** (Alternativa open-source modular) |
| **Melodyne (Celemony)** | Celemony Software | Proprietária | N/A (App desktop DAW) | Polifonia de estúdio (DNA) | Extraordinária qualidade, porém não oferece SDK/API headless para integração de backend. | **BLOCKED_BY_INTEGRATION** (Incompatível com arquitetura headless web/API) |

---

## 4. CATEGORIA C: MUSIC INFORMATION RETRIEVAL (MIR)

| Biblioteca / Modelo | Mantenedor | Licença | Capacidades Relevantes para OnTabs | Desempenho / Integração |
|---|---|---|---|---|
| **Essentia / Essentia.js** | Music Technology Group (UPF Barcelona) | AGPLv3 / Licença Comercial MTG | Detecção de Beat/BPM, Downbeats, HPCP (Harmonic Pitch Class Profiles), Acordes, Tonalidade, Dançabilidade, Segmentação. | Disponível em C++, Python e WebAssembly (`essentia.js` no browser). |
| **Madmom** | Department of Computational Perception (JKU Linz) | 2-Clause BSD | Estado da arte em Beat Tracking e Downbeat Tracking baseado em Redes Neurais Recorrentes e DBN (Dynamic Bayesian Networks). | Padrão acadêmico para extrair compasso 4/4, 3/4, 6/8 real de gravações humanas. |
| **Librosa** | Brian McFee et al. | ISC (Permissiva) | Análise espectral, CQT (Constant-Q Transform), Chromagramas, Onset Strength, tempogramas. | Essencial para processamento básico de DSP e validação de áudio. |
| **Crepe** | MARL (NYU) | MIT | Pitch tracking monofônico de altíssima precisão baseado em CNN profunda (para vocal solo e baixo elétrico). | Muito superior a YIN/Autocorrelação tradicional em gravações ruidosas. |

---

## 5. CATEGORIA D: ALINHAMENTO DE LETRA E VOZ CANTADA (LYRICS SYNC)

| Ferramenta | Mantenedor | Modelo / Princípio | Nível de Granularidade | Desempenho com Música Cantada | Veredito |
|---|---|---|---|---|---|
| **Tonael (Cohesium AI)** | Cohesium AI | Modelo acústico treinado especificamente para voz cantada com arranjo denso | **Palavra por palavra e letra por letra** | Projetado para resolver o problema onde ASR comum falha (sustentação vocal, melismas, vibrato e mix denso). API REST disponível (`tonael.com/api/v1`). | **APPROVED_FOR_POC** (Melhor candidato comercial para sincronização de karaokê/letra) |
| **WhisperX** | Max Bain et al. | Whisper ASR + Wav2Vec2 CTC Forced Alignment | Palavra por palavra | Excelente quando aplicado **sobre o stem de vocal isolado** (via RoFormer). Reduz quase a zero alucinações se o texto da letra for fornecido como âncora fonética. | **APPROVED_FOR_POC** (Melhor alternativa local open source) |
| **Montreal Forced Aligner (MFA)** | McGill University | Modelos acústicos Kaldi HMM-GMM | Fonema e palavra | Padrão em linguística. Requer transcrição fonética precisa (dicionário de pronúncia), sensível a música de fundo se não houver vocal isolado. | **CANDIDATE** (Complexo de operar comparado ao WhisperX) |

---

## 6. CATEGORIA E: ANÁLISE ESTRUTURAL (SEÇÕES MUSICAIS)

| Ferramenta | Mantenedor | Tipo | Seções Identificadas | Veredito |
|---|---|---|---|---|
| **All-In-One Music Structure Analyzer** | Taegyun Kwon et al. | Deep Learning (Transformer) | Intro, Verse, Chorus, Bridge, Solo, Outro, Transições, com timestamps exatos de início e fim. | **APPROVED_FOR_POC** (O modelo mais avançado para etiquetagem funcional de partes) |
| **MSAF (Music Structure Analysis Framework)** | Oriol Nieto | Framework Python (Open Source) | Segmentação por similaridade espectral e repetição (Checkerboard, Foote, CNMF). | **CANDIDATE** (Bom para detecção de limites de seção sem rótulo funcional) |

---

## 7. ANÁLISE DE HARDWARE E RUNTIME (WINDOWS 11 / AMD RX 6600M)

### 7.1 Limitação do Ecossistema AMD no Windows
- A GPU do ambiente local do usuário é uma **AMD Radeon RX 6600M (8GB VRAM)** sob **Windows 11**.
- O PyTorch padrão para Windows **não oferece suporte nativo a ROCm** (ROCm é restrito a Linux/WSL2).
- Tentativas de rodar modelos que exigem estritamente `torch.cuda` em Windows + AMD falham silenciosamente ou caem para CPU lenta.

### 7.2 Caminhos Tecnológicos Viáveis:
1. **DirectML (ONNX Runtime):** O `onnxruntime-directml` roda na GPU AMD RX 6600M via DirectX 12 nativo no Windows 11 com aceleração de hardware completa. Modelos como **Basic Pitch** e variantes ONNX de **RoFormer / Demucs** rodam via DirectML.
2. **CPU Multi-thread (AVX2):** Modelos leves (Basic Pitch, Whisper base/small) executam eficientemente na CPU multi-core local para tarefas de apoio.
3. **Arquitetura Híbrida com Cloud B2B API:** Tarefas ultra-pesadas de separação de 6+ stems (Guitarras Clean, Distorcidas, Peças de Bateria) e transcrição polifônica avançada de tablatura com detecção de digitação ergonômica podem delegar para endpoints especializados (Klangio API / Moises Music.AI / Tonael API), operando de forma assíncrona com cache permanente em disco local (`data/music-intelligence/cache/`).
