# Homologação final: procedimento único

Tudo por duplo clique, sem terminal. Não repete o que já foi provado na nuvem; prova o que só o seu Windows, a internet real e o seu instrumento podem provar.

## Pré-condições

- Node 20 ou mais novo (o seu: 26.7.0).
- `cloudflared` instalado. Sem ele, o OnTabs abre só localmente e a etapa do túnel reprova.
- Opcional, decisão sua (HD-10): copiar `ontabs.config.local.example` para `ontabs.config.local` e definir o modo de cadastro.

## Passo 1 — `VALIDAR_ONTABS_WINDOWS.bat` (≈ 6–10 min, sem administrador)

| Etapa | Prova | Ambiente |
|---|---|---|
| 01–06 | `npm ci`, tipos, lint, 2 rodadas completas da suíte, build | WINDOWS_LOCAL |
| 07 | E2E no Chrome (upload de 9,5 MB → tab → partitura → Play; CSP; console; rede). Banco temporário | BROWSER_E2E |
| 08 ×3 | Duplo clique real (`-TestOnly`): build → backend → health → **Quick Tunnel → `URL/api/health` = 200 pela Cloudflare** → encerramento sem sobras | EXTERNAL_QUICK_TUNNEL (alcance) |
| 09 | Porta 3001 ocupada por outro programa → recusa clara | WINDOWS_LOCAL |
| 10–11 | Sem processos órfãos, inclusive matando o inicializador à força (Job Object) | WINDOWS_LOCAL |
| 12 | Backup + restauração verificada (destino temporário, apagado ao fim) | WINDOWS_LOCAL |
| 13 | 33 verificações de segurança contra backend isolado | WINDOWS_LOCAL |

**Resultado esperado:** código de saída 0. Evidência em `docs\engineering\evidence\ONTABS_MASTER_EVOLUTIONARY_CLOSURE\windows_native_<data>\summary.json`, com opções, HEAD e impressão digital do conteúdo.

**Se reprovar:** a etapa e o log ficam no resumo. Me envie o nome da etapa; não é preciso repetir as outras.

## Passo 2 — Acesso externo real (≈ 3 min, EXTERNAL_E2E)

1. Dê duplo clique em `INICIAR_ONTABS.bat` e espere "ONTABS PRONTO". O link vai para a área de transferência.
2. **No celular, com Wi-Fi desligado (4G/5G)**, abra o link.
3. Crie uma conta, envie um áudio curto e abra a tab e o Play.
4. Tire 3 capturas: página inicial, tab e Play.
5. Feche a janela do OnTabs.
6. Abra o link de novo no celular. **Ele precisa parar de responder.**

**Evidência:** as capturas, mais `summary.json` em `%TEMP%\ontabs-startup\<data>` (`QUICK_TUNNEL_STARTUP = OK`, `TUNNEL_REMOTE_HEALTH = OK`).

## Passo 3 — Entrega Git (Human Gate)

- `ENTREGAR_ONTABS_GIT.bat` só aceita o Passo 1 completo e com o mesmo conteúdo. Ele mostra o resumo, pede S/N e faz o push **sem force**.
- **Merge** em `main`: decisão sua, por PR no GitHub.
- **Validação pós-merge:** no `main`, repita **só o Passo 1**.

## Passo 4 (separado, físico) — PHYSICAL_INSTRUMENT

Gravações R-005 (`mission-assurance-2027/R005_PHYSICAL_VALIDATION_PROTOCOL.md`, §7) e depois:

```
npx tsx scripts/r005/evaluateRecordings.mts r005
```

Isso **não** impede o uso do OnTabs; é a única prova de reconhecimento de acordes e afinação com instrumento real.
