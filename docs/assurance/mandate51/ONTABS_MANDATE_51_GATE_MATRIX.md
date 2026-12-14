# MATRIZ OFICIAL DE GATES — MANDATO 5.1
## OnTabs Sovereign Quality Assurance

| Gate ID | Denominação | Requisito Mandatório | Status | Evidência de Suporte |
| :---: | :--- | :--- | :---: | :--- |
| **G0** | **TOS & Licenciamento** | Links oficiais e metadados fonográficos sem pirataria | **PASS** | `OfficialRecordingModal.tsx`, `audioRealityRunner.test.ts` |
| **G1** | **Ingestão & Streaming** | Upload Base64 e Streaming HTTP 206 Byte-Range | **PASS** | `routes.ts`, UX Runner A |
| **G2** | **Editor de Tablaturas (P0)** | Undo/Redo, Técnicas, Pausas, Clipboard, Exportação | **PASS** | `tabEditor.ts`, `SynchronizedTabPlayer.tsx`, UX Runner B |
| **G3** | **Metrônomo Soberano** | Cliques 1600/900 Hz, volume independente, sync de tempo | **PASS** | `metronomeEngine.ts`, UX Runner C |
| **G4** | **Purga de Teclado/Casio** | Eliminação total de loops de bateria e sintetizadores na tab | **PASS** | Active Listening Report, `SynchronizedTabPlayer.tsx` |
| **G5** | **TabsPlay & Highway** | Alturas musicais reais, SoundFonts PCM, precisão de timing | **PASS** | `PlayScreen.tsx`, UX Runner D |
| **G6** | **Segurança & RBAC** | Purga de tokens revogados, 403 Forbidden em admin | **PASS** | `adminAuthorization.test.ts`, UX Runner F |
| **G7** | **Visual UX & Chrome Real** | Execução e screenshots em navegador real via Playwright | **PASS** | UX Runner E, screenshots em `artifacts/` |
| **G8** | **Validação da Biblioteca** | 26 músicas validadas com física acústica e sem clipping | **PASS** | `universalLibraryValidation.test.ts` |
| **G9** | **Subordinação Constitucional** | Homologação final reservada exclusivamente ao CTO | **PASS** | Dossiê Executivo Mandato 5.1 |
