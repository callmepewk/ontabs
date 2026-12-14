# FINAL_GIT_RECONCILIATION — Diretiva 008

Consulta feita em 2026-12-14 (horário de Brasília), antes de qualquer integração. O `git fetch origin` rodou de novo na nuvem.

## Estado encontrado

| Item | Valor | Como foi obtido |
|---|---|---|
| Repositório | `callmepewk/ontabs` | `git remote -v` no PC |
| `origin/main` | `1948239b47be819504fe183caad13a8d3392ef13` ("Merge pull request #2 …") | `git fetch` + `git rev-parse origin/main` no PC e na nuvem: iguais |
| Alterações na `main` depois do último fetch conhecido | **nenhuma** (a `main` remota continua em `1948239`) | `git ls-remote origin` |
| Branch com as correções | `recovery/core-remediation`, HEAD `1350deb`, **sem upstream** (nunca foi enviado) | `git branch -vv` no PC |
| Base comum com a `main` | `1948239` = a própria `main` → a integração é avanço linear, **sem conflitos possíveis** | `git merge-base HEAD origin/main` |
| Commits no branch e fora da `main` | 9 (`3e91982` … `1350deb`), 162 arquivos | `git log origin/main..HEAD` |
| Workspace do PC | 65 arquivos rastreados modificados + 346 novos = **411 arquivos candidatos**; 23 entradas excluídas de propósito (abaixo) | `git status --porcelain -uall` no PC |
| Outros branches remotos | `chore/governance-codeowners` (`dd85420`, PR #1), `release/v1.0-sovereign-closure` (`f453c51`, já na `main` pelo PR #2) | `git ls-remote` — não são tocados |

## Reconciliação PC × nuvem

Os hashes históricos não foram tomados como verdade. O candidato foi montado **a partir dos arquivos do PC**: um `tar` dos 411 arquivos (SHA-256 do pacote `756b8522…a8380d`) foi copiado para um clone limpo de `1350deb`. O resultado deu exatamente 411 alterações no `git status`.

Comparando arquivo a arquivo o PC com a cópia de trabalho da nuvem, 331 eram iguais. Outros 41 diferiam, quase todos PNG que o PC regrava ao salvar, além de `git_delivery_manifest.txt` (gerado) e de um relatório JSON de evidência. Havia ainda 39 arquivos só no PC, como evidências da validação nativa de 2026-12-11 e PNGs. Como o PC é a fonte, as versões dele foram as integradas. Nenhum arquivo funcional (`.ts`, `.tsx`, `.ps1`, `.bat`) divergia.

Depois disso, 7 arquivos foram alterados para a Diretiva 008 (catálogo, proteção do banco nos testes, testes dependentes da biblioteca local) e mais os documentos desta pasta. Eles foram gravados no PC, e a gravação foi conferida por hash.

A matriz completa (`ARQUIVO → ESTADO NA MAIN → ESTADO NA BRANCH → DECISÃO → EVIDÊNCIA`) está em `FINAL_GIT_RECONCILIATION_MATRIX.tsv`, com 545 linhas:

- 122 arquivos que só os commits do branch tocam;
- 416 arquivos do commit de integração (os 411 do workspace + 2 testes e 3 documentos da D008; incluem os demais tocados pelos commits);
- 7 grupos excluídos.

Em nenhuma linha o hash do PC diverge do candidato.

## Excluídos do commit (permanecem no PC, intocados)

| Caminho | Motivo |
|---|---|
| `ontabs.config.local` | Segredos locais (código de convite); `*.local` no `.gitignore`. Não existe hoje no PC. |
| `data/*` (exceto `data/music-library/`), `uploads/`, `backups/`, `artifacts/` | Dados reais do usuário ou arquivos gerados; todos no `.gitignore`. |
| `*.tsbuildinfo` | Artefato de compilação. |
| `docs/engineering/evidence/*_windows_security_baseline/` | Expõe a configuração de segurança da máquina do CTO. |
| `mission-assurance-2027/AEGIS_SECURITY_BASELINE.md`, `aegis_file_hashes.txt` | Detalhes de outro sistema (AEGIS, somente leitura). |
| `.github/workflows/ontabs-ci.yml`, `vercel.json` | CI nova e configuração de hospedagem são publicação/deploy, que a §2 exige autorizar à parte. |

## Varredura de segredos no candidato

Busquei chaves de API, chaves privadas, segredos `ONTABS_*` com valor, tokens de sessão em claro e identificação da máquina. Só aparecem valores fictícios de teste, como `super_secret_env_value_12345` e o código de convite de exemplo (que o servidor recusa).

## Regras respeitadas

Não usei `git add .`, `git reset --hard`, `git clean -fd`, `git checkout .` nem force-push. O repositório Git do PC não foi alterado: os commits são feitos num clone separado na nuvem, com o conteúdo do PC.
