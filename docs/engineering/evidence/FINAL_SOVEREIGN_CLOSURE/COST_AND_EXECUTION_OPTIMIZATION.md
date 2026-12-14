# Custo e caminho feliz

## Política (aplicada nas skills)

1. Estado real primeiro: `doctor` (0,1 s).
2. Classificar: P0–P3.
3. Menor investigação que confirma ou refuta.
4. Corrigir na camada de origem.
5. `test-affected`.
6. Regressão da área.
7. Suíte completa e duas rodadas só no gate.
8. Evidência em `result.json`.

## Medições reais (nuvem, 14/12)

| Medida | Valor |
|---|---|
| `test-affected` (1 arquivo do servidor) | 124 testes, 9,4 s |
| Suíte completa | 585 testes, ~110 s |
| `security` isolado | 33 verificações, 1,3–1,6 s |
| `a11y` | 30 combinações tela × largura, 60 s |
| `backup` + `restore-verify` | 138 MB, 5,6 s + 0,4 s |
| `doctor` | 0,1 s |

Economia por mudança localizada: cerca de 12× menos tempo de teste (9,4 s contra ~110 s).

## Não medido (sem instrumentação disponível)

Tokens e créditos por agente; histórico de chamadas. Não há números inventados. A medição começa com o `result.json` de cada workflow (tempo, status).

## Redundâncias eliminadas

- **E2E de fechamento:** um só arquivo, que gera o próprio áudio; antes dependia de um MP3 em `/tmp`.
- **Impressão digital do manifesto:** uma só implementação (`manifest_hash.ps1`), usada pela validação e pela entrega.
- **Backend de verificação:** uma só função (`startIsolatedBackend`) para a11y e security.
- **Agentes:** um único verificador separado nesta fase. Nenhum agente redundante.
