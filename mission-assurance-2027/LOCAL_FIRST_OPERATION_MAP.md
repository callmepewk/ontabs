# Mapa local-first das operações — Diretiva 006 §9

Data: 2026-12-11. Fonte: rotas reais de `src/server/routes.ts` (27 rotas), serviços do frontend e motores em `src/engine`. As classes vêm da diretiva: **LOCAL** (totalmente local) · **LOCAL+OPC** (local com integração remota opcional) · **SERVIDOR** (depende do BFF) · **LICENÇA EXT.** (depende de licença de terceiro) · **BLOQ./DESC.** (bloqueado ou desconhecido).

Neste projeto, "servidor" é o **BFF Node local** (`npm run server`, porta 3001) rodando na máquina do usuário. Nenhuma operação chama nuvem de terceiros em tempo de execução: a varredura de `src` não achou chamadas a APIs de Spotify, YouTube, Firebase, Stripe ou Google. Os SoundFonts vêm de `public/soundfonts`, localmente.

| Operação | Onde roda hoje | Classe | Observação / medição |
|---|---|---|---|
| Análise de áudio (envelope, fluxo, BPM, altura quadro a quadro, croma) | Navegador (Web Audio + `audioAnalysis.ts`) | LOCAL | Medido no container: altura em 60 s de áudio leva 4,8 s (12,5× mais rápido que tempo real, 1 núcleo); envelope e BPM em 6 ms (`engine_runtime_benchmark.json`) |
| Otimização de digitação (corda/casa) | Navegador e BFF | LOCAL | 500 notas: 0,5 ms (guloso), 1,5 ms (global) |
| Importação MIDI / ASCII / MusicXML | Navegador | LOCAL | Só a gravação da tab resultante usa o BFF |
| Exportação MIDI / MusicXML / ASCII / PDF / HTML / ChordPro | Navegador | LOCAL | — |
| Síntese e escuta por instrumento (SoundFont) | Navegador | LOCAL | Amostras em `public/soundfonts` |
| Ouvinte ativo (microfone) | Navegador (`getUserMedia`) | LOCAL | **Sem validação física** (R-005 BLOCKED) |
| OnTabs Play (teclado, gamepad, toque) | Navegador | LOCAL | Instrumento real não integrado |
| Conversão de áudio → tab (`POST /api/music/convert`) | Detecção no navegador; o **BFF valida, aplica cota, grava a mídia e cria música + tab** | SERVIDOR | Poderia gravar só localmente (IndexedDB), mas cota, posse e auditoria exigem o BFF. Recomendação: modo offline explícito que não consome cota e não sai do navegador |
| Validação de mídia (`/api/media/validate`) | BFF | SERVIDOR | Pré-checagem por amostra; a validação definitiva fica no convert |
| Separação de fontes neural (HDemucs) | Worker Python local (`scripts/neuralStemWorker.py`, torchaudio) | LICENÇA EXT. + BLOQ. | Pesos **CC BY-NC-SA** → não comercial (HD-NC). Não está ligado ao produto. O worker só roda se Python e torch estiverem instalados |
| Conectores YouTube / Spotify (`/api/connectors/resolve`) | BFF | LOCAL (só analisa a URL) | **Não baixa nem faz streaming.** Só reconhece e normaliza a URL. Baixar áudio desses serviços violaria os termos de uso; não implementado |
| Contas, sessões, papéis, auditoria, LGPD | BFF + arquivo JSON | SERVIDOR | Instância única (ver ledger §3.6) |
| Biblioteca, catálogo e política de publicação | BFF | SERVIDOR | Governança de direitos centralizada (451) |
| Setlists, prática | BFF | SERVIDOR | — |
| Planos e checkout (`/api/plans*`) | BFF | BLOQ./DESC. | `billingConfigured: false`; cobrança **não ativada** (proibida pela diretiva) |
| E-mail de verificação | — | BLOQ./DESC. | Sem provedor de e-mail (exige custo e contrato) |

## Consistência das fronteiras (verificada por teste)

- **Autenticação/autorização:** todo dado privado passa pelo BFF com checagem de dono. O frontend não decide acesso. Testes: S8, S11, S17 e o bloco LGPD da 006.
- **Armazenamento de arquivos:** `uploads/audio/<songId>.<ext>`, com extensão vinda dos magic bytes e servido com `nosniff` só ao dono. Validar não cria mais pastas.
- **Fila de processamento:** **não existe**. A conversão é síncrona na requisição. Cancelamento, perda de dispositivo e retomada **não estão implementados** (DEFERRED).
- **Cotas:** visitante por id + teto por IP (A1). O consumo acontece só no servidor, dentro de uma conversão concluída (A10).
