# ONTABS — MANDATO CTO 4.0: AUDITORIA DO ESTADO REAL (FASE A — READ-ONLY FORENSICS)

**Projeto:** OnTabs (`callmepewk/ontabs`)  
**Data da Auditoria:** 07 de Novembro de 2026 — 15:23 BRT  
**Workspace Canônico:** `C:\Users\pedro\OneDrive\Desktop\ontabs-app`  
**Autoridade:** Founder / CEO / CTO / Principal Architect (Pedro Henrique Brezolin de Freitas, `@callmepewk`)  
**Status do Mandato:** `NOT_HOMOLOGATED` (Início da Fase A)  

---

## 1. RECONCILIAÇÃO DO AMBIENTE & REPOSITÓRIO

| Parâmetro | Valor Verificado em Runtime |
| :--- | :--- |
| **Workspace Local** | `C:\Users\pedro\OneDrive\Desktop\ontabs-app` |
| **Branch** | `main` |
| **Commit Atual** | `1948239` (*Merge pull request #2 from callmepewk/release/v1.0-sovereign-closure*) |
| **Relação com Origin** | `up to date with 'origin/main'` |
| **Node.js** | `v26.7.0` |
| **Gerenciador de Pacotes** | `npm` |
| **Porta Backend (HTTP)** | `127.0.0.1:3001` (Processo PID 17916 ativo) |
| **Porta Frontend (Vite)** | `0.0.0.0:5173` (Processo PID 1044 ativo) |
| **Túnel Externo Cloudflare** | `https://alice-growing-expression-presents.trycloudflare.com` |
| **Navegador Canônico** | Google Chrome 64-bit Desktop (`C:\Program Files\Google\Chrome\Application\chrome.exe`) |

---

## 2. INVENTÁRIO DAS ROTAS DO APLICATIVO

As rotas declaradas no `src/App.tsx` e seus estados reais foram mapeados:

| Rota Frontend | Componente / Página | Descrição Funcional | Estado Real Auditado |
| :--- | :--- | :--- | :---: |
| `/` | `HomePage` | Landing page institucional e visualização de proposta de valor. | **VERIFIED** |
| `/library` | `LibraryPage` | Catálogo de músicas da biblioteca com filtros e busca. | **VERIFIED** |
| `/play` | `PlayPage` | Hub de seleção de faixas para o OnTabs Play. | **VERIFIED** |
| `/play/:songId` | `PlayPage` -> `PlayScreen` | Execução do jogo de ritmo estilo Highway com acompanhamento instrumental. | **PARTIAL / BROKEN (Áudio e Arranjo)** |
| `/tab/:id` | `TabViewerPage` | Visualizador interativo de tablatura, cifras, afinações e ferramentas de estudo. | **VERIFIED** |
| `/plans` | `PlansPage` | Apresentação comercial de planos e limites. | **VERIFIED** |
| `/settings` | `SettingsPage` | Configurações do usuário, áudio, midi e preferências. | **VERIFIED** |
| `/admin` | `AdminPage` | Painel de controle administrativo do CTO. | **PARTIAL (Requer correção de Auth)** |

---

## 3. AUDITORIA DOS SERVIÇOS & PERSISTÊNCIA

1. **Repositório de Dados Local:** `data/ontabs-store.json`
   - Contém 26 registros de músicas e 26 registros de tablaturas.
   - Contém registros de usuários, sessões, visitantes e histórico.
2. **Catálogo Estático:** `data/music-library/catalog.json`
   - Reconciliado com metadados canônicos e capas locais.
3. **SoundFonts PCM Locais:** `public/soundfonts/`
   - 7 arquivos `.js` contendo dicionários base64 de amostras PCM gravadas em estúdio (FluidR3 GM Open Sound Bank).

---

## 4. ESTADO DOS RELATÓRIOS ANTERIORES DO MANDATO 3.1

O CTO rejeitou expressamente a homologação do Mandato 3.1 pelas seguintes razões objetivas:
- O relatório confundiu funcionamento de áudio (SoundFont carregado, ausência de clipping, RMS > 0, baixo jitter) com funcionamento musical (tocar a música correta, notas certas, no tempo certo, com a sonoridade e o arranjo característicos da gravação).
- O usuário continuou escutando um acompanhamento com som de sintetizador/buzina/teclado em contratempo.
- A autorização administrativa continha chaves embutidas/padrão inaceitáveis (`ONTABS_ADMIN_KEY` com fallback e `mandate31_sovereign_secret_key`).
- As capas vetoriais foram apresentadas como oficiais sem serem as capas fonográficas autênticas.

O presente documento marca a abertura oficial do **MANDATO CTO 4.0**, com todos os gates anteriores revogados para status `NOT_HOMOLOGATED`.
