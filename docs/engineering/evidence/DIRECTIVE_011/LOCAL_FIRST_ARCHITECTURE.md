# D011 — Arquitetura local-first

**Conclusão:** o OnTabs sobe e funciona inteiro **localmente**, sem nenhum serviço externo, sem provedor de IA, sem hospedagem. O Quick Tunnel é uma camada **opcional** para acesso remoto. Nenhuma dependência nova foi instalada nesta diretiva.

## 1. Inventário de dependências

| Dependência | Uso | Classificação | Licença | Custo recorrente |
|---|---|---|---|---|
| `react`, `react-dom`, `react-router-dom` | Interface e rotas | Necessária | MIT | 0 |
| `@coderline/alphatab` | Partitura/tablatura oficial na página da tab | Necessária (carregada sob demanda) | MPL-2.0 | 0 |
| `tonal` | Teoria musical (nomes de notas/acordes) | Necessária | MIT | 0 |
| Node.js (≥ 20) | Servidor HTTP próprio (sem framework) | Necessária | MIT | 0 |
| Banco | Arquivo JSON local (`data/ontabs-store.json`) com escrita atômica e backup diário (HD-09) | Necessária, local | — | 0 |
| Áudio | WebAudio do navegador (síntese, análise, decodificação) | Nativo | — | 0 |
| `vite`, `typescript`, `tsx`, `vitest`, `eslint`… | Build e testes | Desenvolvimento | MIT/Apache | 0 |
| `playwright`, `axe-core` | E2E, acessibilidade | Desenvolvimento (QA) | Apache-2.0 / MPL-2.0 | 0 |
| `cloudflared` (Quick Tunnel) | Expor o app local para QA remoto | **Opcional** (só no `start_tunnel.ps1`) | Apache-2.0 | 0 |
| Spotify/YouTube (links) | Só links de referência que o usuário cola; nenhuma chamada de API | Opcional | — | 0 |
| Conectores / "Validar Link" | Recursos que dependem de serviços externos | Opcional, fora do núcleo; **não verificados** nesta diretiva | — | — |
| Provedor de IA | **Nenhum** | — | — | 0 |

Busca no código por chamadas `fetch('https…')` em `src/` (exceto testes): nenhuma. URLs externas no código são metadados/links (`musicbrainz`/`discogs` aparecem só como identificadores em modelos de dados).

## 2. Funcionalidades do núcleo e onde rodam

| Funcionalidade | Onde roda | Precisa de internet? |
|---|---|---|
| Login, sessão, conta demo | servidor local | Não |
| Conversão (decodificação, ataques, altura, BPM) | navegador do usuário | Não |
| Digitação, acordes a partir das notas | servidor local | Não |
| Tablatura, braço, playback, exportação | navegador | Não |
| Backup/restauração | scripts locais (`ontabs-ops`) | Não |
| Acesso remoto | Quick Tunnel | Sim (opcional) |

## 3. Túnel opcional — comportamento

- Iniciar o OnTabs (duplo clique) não depende do túnel. Se o túnel cair, o app local continua em `http://127.0.0.1:3001`.
- A conta demo não depende de hostname: é provisionada no banco local; qualquer URL de túnel nova serve a mesma conta.
- Sob o túnel (`ONTABS_PUBLIC_TUNNEL=1`), o cadastro exige convite (HD-10) — a conta demo continua entrando porque já existe.
- Validação pelo túnel: **pendente no Windows** (ver `AUTOMATION_AND_QA_GUIDE.md` §4 e `FINAL_PRODUCT_ACCEPTANCE.md`).
