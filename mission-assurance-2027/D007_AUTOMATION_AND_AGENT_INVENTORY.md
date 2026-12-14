# Diretiva 007 · P0 — Inventário de automações e agentes

Data: 2026-12-11. Levantado no código e no seu PC (pastas conectadas, somente leitura).

## 1. Automações do produto OnTabs (existentes)

Colunas exigidas pela 007 §4. Legenda: ✔ existe · ✘ não existe · ◐ parcial.

| Automação | Gatilho | Onde roda | Estado e progresso | Cancelar | Repetir / idempotência | Tempo limite / recursos | Erros | Proveniência | Confiança |
|---|---|---|---|---|---|---|---|---|---|
| Detecção e classificação de importação (áudio, MIDI, ASCII, MusicXML) | arquivo escolhido no conversor | navegador | ◐ etapas visuais | ✘ | ✘ | tetos de tamanho (2–30 MB) | ✔ mensagens | ✔ (servidor define) | — |
| Validação de mídia | upload | BFF | — | — | — | 30 MB; limite por IP | ✔ códigos de motivo | — | — |
| Análise de áudio → notas | conversão | navegador (Web Audio) | ◐ 5 etapas **cosméticas** (não refletem trabalho real medido) | ✘ | ◐ chave de idempotência no servidor | ✘ sem tempo limite no navegador | ◐ | ✔ | ◐ clareza `UNMEASURED` quando ausente (005) |
| Digitação (corda/casa) | conversão / importação MIDI | navegador e BFF | — | — | determinística | — | — | — | ✘ (e defeito em acordes) |
| Derivação de levada | abrir tab, exportar ASCII | navegador | — | — | determinística | — | — | ✔ selo | ◐ |
| Geração do chart do Play | abrir o Play | navegador | — | — | determinística | — | — | — | — |
| "Arranjo" de acompanhamento | abrir o Play | navegador (render offline) | ✘ | ✘ | — | ✘ | ◐ | ✘ **inventa a partir do título** | ✘ |
| Separação de fontes (HDemucs) | não ligada ao produto | worker Python local | — | ✔ `AbortSignal` | — | ✔ 120 s, 8 MB de saída | ✔ | — | licença NC ⛔ |
| Persistência da tab, música e prática | salvar | BFF | — | — | ✔ (POST idempotente por id) | ✔ tetos 005 | ✔ | ✔ | — |
| Progresso do Play | fim da partida | navegador (`localStorage`) | — | — | — | — | — | — | — |
| **Fila, retomada após interrupção, sincronização offline** | — | — | ✘ | ✘ | ✘ | ✘ | ✘ | — | — |

**Conclusão:** existem automações pontuais, mas **não há uma camada de automação** com o contrato da 007 §4: estado persistido, cancelamento, retomada, tempo limite e observabilidade. É trabalho do P1/P2. A etapa visual da conversão hoje é cosmética: avança por marcos fixos, não por trabalho medido.

## 2. Agentes e orquestradores no seu PC

| Item | Onde | Verificado | Achado | Integração com o OnTabs |
|---|---|---|---|---|
| **JIMI** | `Desktop\JIMI` (somente leitura) | Diretiva 004 | Python, UI web em `127.0.0.1:5000`, 50 skills de governança (nenhuma de música), adaptador Gemini. Arquivos de credenciais existem e **não foram abertos** | **Não recomendada**: sem capacidade musical; IA generativa não substitui análise medida (007 §12) |
| **Stelline** | `AppData\Local\AneStelline` (somente leitura) | Diretiva 004 | só logs vazios de teste de inicialização | nada a integrar |
| **AEGIS** | `Desktop\AEGIS` | **não inspecionado** | o pedido de acesso somente leitura expirou sem resposta | **BLOCKED** até você aprovar o acesso |
| Outras ferramentas de agente | pastas `.codex`, `.gemini`, `.ollama`, `.openhands`, `.cline`, `.continue`, `.qwen`, `.kimi`, `.grok`, `.hermes`, `.deepagents`… na sua pasta de usuário | **só os nomes** (não conectadas) | superfície de ataque relevante para o adendo de segurança (camadas 3 e 5). Conteúdo não lido | nenhuma; avaliar no baseline de segurança |
| MCP locais | Claude Desktop | `get_device_info` | nenhum servidor MCP local ativo | — |

**Política proposta (007 §12):** nenhum agente externo entra no caminho musical. Análise, digitação, levada e validação ficam determinísticas e locais. Se algum agente for usado no futuro, a condição é ter escopo de permissão explícito, ações registradas na trilha de auditoria, dono definido e recuperação de falha.
