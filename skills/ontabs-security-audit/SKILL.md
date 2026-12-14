---
name: ontabs-security-audit
description: Rodar a passada adversarial do OnTabs (auth, IDOR, upload, travessia, cabeçalhos, sessão, força bruta) contra um backend isolado ou a URL do túnel.
---

# OnTabs — auditoria de segurança automatizada

## Comandos
- **Backend isolado** (banco e uploads temporários; nunca toca `data/` nem `uploads/` reais): `npx tsx scripts/ops/ontabs-ops.mts security`
- **Contra o túnel público** (homologação externa; cria contas de teste `@example.com` na instância): `npx tsx scripts/ops/ontabs-ops.mts security --url https://<id>.trycloudflare.com`

## O que verifica
33 checagens, em `scripts/security/adversarialPassMaster.mts`:
- mass assignment e IDOR em músicas, tabs e setlists;
- rotas de admin e owner, bootstrap e token forjado;
- HTML disfarçado de MP3;
- travessia de caminho em mídia e em arquivos estáticos;
- mapas de código-fonte;
- limites de tamanho;
- JSON malformado;
- CSP sem `unsafe-inline` em `script-src`;
- CORS;
- logout;
- força bruta (429).

## Regras ao mexer em `src/server/`
- Rota nova: autenticação → titularidade → validação de entrada → limite de corpo → resposta sem detalhes internos.
- Toda correção ganha uma regressão M-xx, que precisa reprovar o código antigo.

## Limites
É automatizada, **não é auditoria humana independente** (SEC-07). Riscos aceitos e documentados:
- **RT-06:** token em `localStorage`, atenuado pela CSP; adiado com justificativa.
- **Cadastro:** responde 409 para e-mail existente, com limite de 20/h por IP.
