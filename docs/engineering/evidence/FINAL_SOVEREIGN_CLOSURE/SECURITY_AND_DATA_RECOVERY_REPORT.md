# Segurança e recuperação de dados

## 1. Verificado nesta missão (CLOUD_LINUX)

- **Passada adversarial (WF-05):** 33/33 contra um backend isolado, com banco e uploads temporários.
- **CSP:** sem `unsafe-inline` em `script-src` (o próprio axe injetado foi bloqueado, prova prática).
- **Código-fonte:** mapas não servidos.
- **Erro 500:** sem detalhes internos.
- **Requisições:** limite de corpo por rota, sem RST; 2 envios grandes simultâneos no máximo.
- **Login:** não revela suspensão antes da senha.
- **Isolamento:** IDOR negado em músicas, tabs, setlists e mídia; conteúdo do visitante transferido só para quem tem o `X-Visitor-Id` (UUID do navegador).
- **Exclusão:** apagar música apaga o áudio; a exclusão de conta apaga registros, sessões e arquivos.
- **Verificações automáticas:** não tocam mais os dados reais (F-01).

## 2. Decisão técnica sobre sessão (RT-06): DEFERRED com justificativa, não migração parcial

A diretiva pede decisão considerando o contrato real.

**Estado:**
- O token fica em `localStorage` e vai no cabeçalho `Authorization`.
- O BFF aceita só `Bearer`.
- Não há CSRF a proteger, porque nenhum cookie autentica.

**O que a migração completa exige:**
- O servidor emite um cookie `HttpOnly; SameSite=Strict; Secure` quando a origem for HTTPS (o túnel), ou sem `Secure` em `http://localhost`.
- O servidor confere `Origin` em todo método que altera estado.
- O frontend para de guardar e enviar o token em `authService`, `ownerAuthHeaders` e nas páginas que leem `ontabs_session_token`.
- O login e o cadastro deixam de devolver o token no corpo para o navegador.
- As suítes 005/006/Mestre e os E2E migram de Bearer para cookie.

**Por que não agora:** é mudança de contrato em todas as camadas. Fazê-la pela metade (cookie **e** token legível pelo JS) seria a "migração cosmética" que a diretiva proíbe.

**Risco hoje:** atenuado pela CSP sem script inline e pela ausência de HTML do usuário renderizado. Bloqueia o **SECURITY_RELEASE_GATE**: não expor a usuários reais antes dessa migração.

## 3. Cadastro e regras comerciais: PENDING_HUMAN_GATE

- Mecanismo implementado: `ONTABS_REGISTRATION_MODE` = open | invite | closed.
- O padrão continua **open**, o comportamento atual. Não inventei uma política.
- Limite de **músicas salvas** por plano: anunciado e **não aplicado** (HD-07, P2). As opções são aplicar ou mudar o anúncio; as duas mexem na oferta comercial.

## 4. Recuperação de dados: backup → restauração verificada

| Etapa | Comando | Evidência (nuvem) |
|---|---|---|
| Simulação | `ontabs-ops backup --dry-run` | 19 arquivos, 138 MB; nada gravado |
| Backup | `ontabs-ops backup [--dest D:\Backups]` | manifesto SHA-256 por arquivo |
| Restauração verificada | `ontabs-ops restore-verify` | 19/19 hashes; banco restaurado abriu (57 usuários, 56 músicas, 87 tabs, 3 setlists) |
| Detecção de corrupção | teste automatizado | um byte alterado → FAIL |

- A restauração **sobre os dados reais** é ação humana, de propósito. Procedimento na skill `ontabs-data-recovery`.
- No Windows, backup e restauração ainda não foram executados (etapa da homologação).
- Agendamento automático: HD-09.

## 5. Dados pessoais e logs

- Logs do inicializador em `%TEMP%`, sem senhas nem tokens.
- `doctor` nunca lê o código de convite.
- `ontabs.config.local` fica fora do Git (`*.local`).
- Fora do commit: o baseline de segurança do Windows e os detalhes do AEGIS.
