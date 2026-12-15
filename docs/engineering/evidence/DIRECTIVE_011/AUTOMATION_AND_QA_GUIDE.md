# D011 — Guia de automação e QA

Tudo roda localmente. Nenhum comando abaixo altera o banco real ou os uploads reais, exceto `demo reset --yes`, que mexe **só** na conta demo e faz uma cópia do banco antes.

## 1. Ponto único de QA completo

```powershell
npx tsx scripts/ops/ontabs-ops.mts full-qa            # local, backend isolado com banco temporário
npx tsx scripts/ops/ontabs-ops.mts full-qa --url <URL> # e2e e security contra uma instância já aberta (ex.: URL do túnel)
```
Etapas: `doctor → build → test-affected --full → e2e → security → a11y → restore-verify → report`. Não para no primeiro erro; `result.json` lista cada etapa. Saída: 0 aprovado · 1 reprovado · 2 erro · 3 tempo esgotado. Evidências em `artifacts/ops/<data>_<workflow>/` (fora do Git).

No Windows, a validação nativa (duplo clique em **`VALIDAR_ONTABS_WINDOWS.bat`**) cobre o mesmo e mais o inicializador real e o túnel (seção 4).

## 2. Workflows (`npx tsx scripts/ops/ontabs-ops.mts list`)

| ID | Nome | O que prova | Escreve | Timeout |
|---|---|---|---|---|
| WF-01 | `doctor` | Node, dependências, build atualizado, porta 3001, Git, manifesto | nada | 30 s |
| WF-02 | `test-affected [--full]` | testes ligados aos arquivos alterados (ou a suíte inteira) | fixtures de teste | 900 s |
| WF-03 | `claims` | textos do produto sem promessas falsas | nada | 120 s |
| WF-04 | `a11y` | responsividade 360/768/1280 e WCAG A/AA (axe) em todas as telas | banco temporário | 900 s |
| WF-05 | `security [--url]` | passada adversarial HTTP (37 verificações) | banco temporário | 600 s |
| WF-06 | `backup` | cópia de `data/` e `uploads/` com manifesto SHA-256 | destino do backup | 600 s |
| WF-07 | `restore-verify` | restauração isolada do último backup confere | pasta temporária | 600 s |
| WF-08 | `build` | build de produção | `dist/` | 600 s |
| WF-09 | `report` | consolida os últimos resultados | `artifacts/ops/latest_report.json` | 30 s |
| **WF-10** | **`demo check` / `demo reset --yes [--db <arquivo>]`** | conta demo existe, papel `user`, senha pública confere, sem senha em texto puro, exemplos presentes / restaura só a demo | check: nada · reset: só a demo, com cópia prévia do banco | 120 s |
| **WF-11** | **`e2e [--url <URL>] [--chrome <exe>]`** | jornada real do produto (25 passos) + cobertura de rotas (34 verificações) no Chrome/Edge | banco temporário (ou a conta demo da instância `--url`) | 900 s |
| **WF-12** | **`full-qa [--url]`** | tudo acima em sequência | ver etapas | 3600 s |

Os scripts de E2E também rodam soltos:
```powershell
node scripts/e2e/d011ProductJourney.mjs --base http://127.0.0.1:3001 --out artifacts\e2e\jornada
node scripts/e2e/d011RouteCoverage.mjs  --base http://127.0.0.1:3001 --out artifacts\e2e\rotas
```
Opções: `--chrome <caminho>` (ou variável `CHROME_PATH`), `--headed` para ver o navegador.

## 3. O que a jornada verifica (e por que não é "verde à toa")

Cada passo tem uma asserção objetiva; renderizar não basta. Exemplos: o anônimo precisa terminar em `/login?next=` **e** as APIs precisam responder 401; a conversão precisa gerar **exatamente** as 4 alturas C4–E4–G4–C5 com inícios a ±80 ms; a edição só passa se o servidor devolver a nova casa e o acorde renomeado **depois do refresh**; o áudio só passa se o RMS medido na saída do WebAudio for > 0,01 durante o play e ≈ 0 na pausa; a velocidade 0,5× só passa se a taxa medida do cursor ficar entre 0,38 e 0,62; a exportação só passa se o `.txt` tiver a casa editada na linha da corda certa e o `.musicxml` tiver `<fret>3</fret>`; o logout só passa se o servidor voltar a responder 401. A jornada apaga a música e o repertório que criou.

## 4. Validação no Windows e QA pelo túnel

`VALIDAR_ONTABS_WINDOWS.bat` (duplo clique) agora inclui:
- **07b** jornada do produto e **07c** cobertura de rotas contra o build local (banco temporário);
- **08** nos ciclos 1 e 2 do inicializador real com Quick Tunnel, a **mesma jornada roda pela URL pública** de cada ciclo — URLs diferentes, mesma conta demo (prova que a demo não depende de hostname). Se o DNS do PC ainda não conhece o nome novo, o Chrome do teste usa o IP do DNS público (`OK_VIA_PUBLIC_DNS`);
- **14** `demo check` no banco do teste;
- todas as etapas que sobem o servidor usam `%TEMP%\ontabs-qa-<data>` como banco/uploads.

Se o túnel não subir, as etapas locais continuam valendo (o túnel é opcional) e o ciclo de túnel aparece como falha separada.

## 5. Verificação manual que a automação não substitui (2 minutos)

1. Dê duplo clique em `INICIAR_ONTABS.bat`, entre com **Preencher** (conta demo).
2. Abra *Biblioteca → Progressão C–G–Am–F → Tab*, aperte **Play** e confirme que **ouve** o dedilhado no alto-falante/fone e vê a bolinha verde andando no braço.
3. Clique numa casa do braço: deve soar a nota e aparecer "Nota tocada: …".
4. (Opcional) Aba "Ouvinte Ativo & Afinador" com um microfone conectado.
