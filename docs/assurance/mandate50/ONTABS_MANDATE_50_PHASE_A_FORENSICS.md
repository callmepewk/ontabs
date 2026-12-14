# ONTABS — MANDATO CTO 5.0: FASE A — RECONHECIMENTO, FORENSE & CAUSA-RAIZ
**Projeto:** OnTabs (`callmepewk/ontabs`)  
**Autoridade:** Founder / CEO / CTO / Principal Architect (Pedro Henrique Brezolin de Freitas, `@callmepewk`)  
**Coordenação:** Antigravity Twin | **Implementação:** CTO Runner | **Auditoria Independente:** Gap Finder  
**Data:** 07 de Novembro de 2026  
**Estado Constitucional:** `REJECTED — NOT HOMOLOGATED`  

---

## 1. O DESVENDAMENTO DEFINITIVO DA CAUSA-RAIZ DO "TECLADO MIDI EM CONTRATEMPO"

A investigação forense de ponta a ponta em todo o código-fonte rastreou a cadeia exata que gerava o som de teclado arranjador automático em todas as músicas no TabsPlay:

```mermaid
flowchart TD
    A["Entrada da Música (Catálogo / Upload)"] --> B["song.audioUrl é undefined ou 'synthetic'"]
    B --> C["AudioEngine.load(url, chart)"]
    C --> D{"url !== 'synthetic' e arquivo existe?"}
    D -- NÃO --> E["AudioEngine.generateArrangementTrack(chart)"]
    E --> F["InstrumentArrangementEngine.renderArrangement(...)"]
    F --> G["Loop de Compasso (for bar = 0; ...)"]
    G --> H1["Bateria Sintética: Kick nos tempos 1 e 3, Snare nos tempos 2 e 4, Hi-Hat em colcheias"]
    G --> H2["Baixo Sintético: Fundamental no tempo 1, Quinta no tempo 3"]
    G --> H3["Harmonia / Ritmo: Karplus-Strong / Amostras disparadas em cada batida da levada"]
    H1 & H2 & H3 --> I["Buffer de Acompanhamento Sintético (Backing Track)"]
    I --> J["TabsPlay reproduz essa base de 'Auto-Arranjador / Teclado Casio' em loop contínuo"]
```

### 1.1 O Mecanismo Revelado
1. **Omissão de Persistência de Áudio Real:** Tanto as 26 músicas do catálogo quanto o `conversionService.ts` não mantinham arquivos de áudio persistidos no servidor vinculados a `song.audioUrl`.
2. **Ativação Involuntária do Auto-Arranjador:** Quando o TabsPlay abria `/play/:songId`, `AudioEngine.load` recebia `url = 'synthetic'` e acionava `InstrumentArrangementEngine.renderArrangement(...)`.
3. **Comportamento Idêntico ao de um Teclado Arranjador:** `renderArrangement` gerava um acompanhamento procedural completo com bumbo no 1 e 3, caixa no 2 e 4, chimbal contínuo, baixo tônica-quinta e acordes periódicos (comping) por Karplus-Strong. Para o ouvido do CTO, isso soava exatamente como o acompanhamento automático de um teclado doméstico (estilo "auto-accompaniment") tocando em cima de qualquer música!

---

## 2. MAPA DE DEPENDÊNCIAS & TRABALHO VÁLIDO A PRESERVAR

### 2.1 Trabalho Válido a Preservar:
- **SoundFontBank (`src/engine/soundfontBank.ts`):** 7 bancos de amostras PCM estéreo de instrumentos reais em `public/soundfonts/` (2MB cada) para a execução do jogador nas pistas da Highway.
- **Highway 60fps em Canvas (`src/features/play/components/Highway.tsx`):** Renderização limpa, de alta performance via `requestAnimationFrame` sem gargalo no DOM.
- **Autenticação, Autorização e Sessões (`src/server/auth.ts`, `routes.ts`, `accessStateMachine.ts`):** 11 testes aprovados, isolamento entre usuários, modelo de Trial Pro e roles `owner` / `admin`.
- **Fret Optimization (`src/engine/fretOptimization.ts`):** Algoritmo de Dijkstra para escolha de posições ergonômicas no braço do instrumento.

### 2.2 Componentes a Corrigir na Raiz (Fase B):
- **Serviço de Mídia & Stems do Servidor:** Implementar armazenamento real de áudio em `uploads/audio/` e endpoint `/api/media/audio/:id` para streaming de áudio real.
- **Desativação Total do Auto-Arranjador:** Remover a geração de comping sintético de teclado no TabsPlay. O acompanhamento deve ser derivado exclusivamente do arquivo de áudio real e de seus stems isolados.
- **Roteamento de Áudio no TabsPlay:** No modo `Minus Guitar`, o áudio que toca no fundo é o áudio real da gravação com a guitarra silenciada (ou atenuada pelo stem), enquanto a guitarra do jogador é executada pelas amostras SoundFont autênticas disparadas pelas notas da Highway.
- **Sincronização Absoluta:** O relógio do Web Audio Context (`audioContext.currentTime`) deve ser a âncora universal para a Highway, tablatura, letra e feedback.

---

## 3. PLANO DE EXECUÇÃO EM FASES (MANDATO 5.0)

- **Fase A (Concluída):** Diagnóstico forense, mapa da realidade técnica e isolamento da causa-raiz.
- **Fase B (Núcleo Musical):** Implementação de persistência e streaming de áudio real, erradicação do auto-arranjador, conexão de stems reais e sincronização.
- **Fase C (Produto Web & Infraestrutura):** Endpoint de upload completo com persistência de arquivo, filas de processamento assíncrono e independência de nós locais.
- **Fase D (Produto Comercial & UX):** Onboarding, biblioteca completa, trial e fluxos self-service sem botões inoperantes.
- **Fase E (Validação Integral & E2E):** Testes em navegador Google Chrome real cobrindo os fluxos completos e audição sensorial.
- **Fase F (Auditoria Independente Gap Finder):** Validação adversarial e parecer independente.
- **Fase G (Liberação Comercial):** Apresentação do dossiê ao CTO para autorização de produção.
