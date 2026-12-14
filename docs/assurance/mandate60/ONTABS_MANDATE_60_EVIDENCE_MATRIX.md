# ONTABS — MATRIZ DE EVIDÊNCIAS DE HOMOLOGAÇÃO 6.0
## RASTREABILIDADE TÉCNICA · ZERO-MOCK · COMPROVAÇÃO DE INTERFACE E ENGENHARIA MUSICAL

**Autoridade:** Pedro Henrique Brezolin de Freitas (`@callmepewk`)  
**Data:** 07 de Novembro de 2026  
**Status Constitucional:** `REJECTED — NOT HOMOLOGATED` (Submetido para homologação presencial do CTO)

---

## 1. MATRIZ DE REQUISITOS E COMPROVAÇÃO

| ID | Requisito do Mandato 6.0 | Implementação Técnica Canônica | Evidência & Comprovação | Veredito |
|---|---|---|---|---|
| **REQ-01** | **Eliminação da Smoking Gun do Viewport de Tab** | Substituição da tag `<p>` estática em `PlayScreen.tsx` por Viewport Dinâmico montando `SynchronizedTabPlayer`, `ChordDiagramWidget`, `StrummingPatternWidget` e `StemsMixerWidget`. | `src/features/play/PlayScreen.tsx:446-560`; Verificado no Chrome via Playwright. | **VERIFICADO** |
| **REQ-02** | **Transporte Unificado com Áudio Contínuo** | Integração de barra de transporte no HUD com Play/Pause, Slider Scrubber e Dropdown de Salto de Seções; o áudio continua tocando ao mudar de aba. | `src/features/play/components/HUD.tsx:210-290`; `useGameEngine.ts` com métodos `pause`, `resume`, `seek`. | **VERIFICADO** |
| **REQ-03** | **Identificação da Faixa de 227s** | Mapeamento exato de Thee Sacred Souls — *It's Our Love* (2021, Daptone/Penrose, 227s, 114 compassos, 120 BPM, tom Sol Maior). | `data/ontabs-store.json`; `scripts/buildCompleteItsOurLove227s.ts`. | **VERIFICADO** |
| **REQ-04** | **Transcrição Completa (418 notas)** | 418 notas e 105 eventos harmônicos cobrindo todos os 227s, sem loops abreviados de 16 segundos. | `ontabs-store.json` (`tab_thee_sacred_souls_its_our_love`); `universalLibraryValidation.test.ts`. | **VERIFICADO** |
| **REQ-05** | **Purga Física de Fake WAVs** | Exclusão definitiva de todos os 14 arquivos WAV gerados por `Math.sin`; desativação de geradores sintéticos. | `Get-ChildItem -Recurse -Filter "song_*.wav"` retorna 0 arquivos. | **VERIFICADO** |
| **REQ-06** | **Bloqueio Estrito de Teclados** | Bloqueio de teclados/pianos (`isSupported: false`) com mensagem na interface; `InstrumentEngine` emite 0 áudio para instrumentos não suportados. | `useGameEngine.ts:61-75`; `instrumentEngine.ts:203-211`; teste `instrumentRealismAndHighway.test.ts`. | **VERIFICADO** |
| **REQ-07** | **Verdade no Áudio & Transparência** | Sem stems reais, o sistema declara explicitamente "Modo Prática Instrumental — Gravação Master Indisponível" sem alegar banda falsa. | `PlayScreen.tsx:470-488`; `StemsMixerWidget.tsx:60-75`; HUD Banner. | **VERIFICADO** |
| **REQ-08** | **Engenharia Reversa Competitiva** | Dossiê formal com benchmarking de AlphaTab, Demucs v4, MuseScore, TuxGuitar e Lookahead Audio Scheduler. | `docs/assurance/mandate52/ONTABS_MANDATE_60_COMPETITIVE_REVERSE_ENGINEERING.md`. | **VERIFICADO** |
| **REQ-09** | **Especificação da Linha de Tempo Canônica** | Especificação matemática com Lookahead Scheduler (25ms timer, 100ms window) e RAF decoupling. | `docs/assurance/mandate52/ONTABS_MANDATE_60_CANONICAL_TIMELINE_SPEC.md`. | **VERIFICADO** |
| **REQ-10** | **Suíte Completa de Testes Unitários** | 35 arquivos de teste cobrindo todas as 26 músicas da biblioteca, estresse de F0, acesso de servidor e integridade. | Vitest: 35 arquivos, 330 testes, 100% PASS. | **VERIFICADO** |
| **REQ-11** | **Validação E2E no Google Chrome Real** | Execução de teste automatizado Playwright percorrendo todas as 5 vistas e o salto de seções. | `scripts/verifyMandate60FullExperienceE2E.ts` concluído com 7/7 etapas PASS. | **VERIFICADO** |

---

## 2. GALERIA DE EVIDÊNCIAS VISUAIS CAPTURADAS NO NAVEGADOR

Todas as capturas foram realizadas em sessão real do Google Chrome (`1440x900`):

1. **Pre-game Thee Sacred Souls (227s / 418 Notas):**  
   `docs/assurance/mandate60/screenshots/mandate60_01_pregame_227s.png`
2. **View 1: Highway 3D com HUD e Transporte:**  
   `docs/assurance/mandate60/screenshots/mandate60_02_highway_active.png`
3. **View 2: Tablatura Integral Interativa (`SynchronizedTabPlayer`):**  
   `docs/assurance/mandate60/screenshots/mandate60_03_tab_interactive.png`
4. **View 3: Acordes Reais com Sincronismo e Audição Interativa:**  
   `docs/assurance/mandate60/screenshots/mandate60_04_chords_real.png`
5. **View 4: Levada Rítmica com Subdivisão 16th:**  
   `docs/assurance/mandate60/screenshots/mandate60_05_rhythm_pattern.png`
6. **View 5: Mixer Multi-Track Stems com Declaração Honesta:**  
   `docs/assurance/mandate60/screenshots/mandate60_06_stems_mixer.png`
7. **Scrub & Salto de Seção para Solo de Guitarra (176s):**  
   `docs/assurance/mandate60/screenshots/mandate60_07_highway_seeked_solo.png`
