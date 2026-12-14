# Relatório para decisão — catálogo (HD-F1, HD-F2, HD-F3, HD-NC) · Diretiva 006 §8

> Base: `data/music-library/catalog.json` (30 registros), `rights-governance.json` e a avaliação determinística de `contentGovernance.evaluateAsset` (executada em 2026-12-11). **Não é parecer jurídico.** Domínio público de uma composição **não** libera automaticamente uma gravação, um arranjo, uma edição de partitura ou uma versão de letra. Cada camada tem titular próprio. Nada foi reintroduzido no catálogo público.

## 1. Classificação atual (30 registros do catálogo)

| Categoria pedida pela diretiva | Registros | Licença declarada → efeito no servidor | Observação |
|---|---|---|---|
| **Direitos documentados — livre** | 1 | CC0-1.0 → PUBLIC | Beethoven, 5ª Sinfonia (gravação Musopen CC0) |
| **Domínio público (composição) com fonte de arquivo** | 2 | BR-PUBLIC-DOMAIN-LEI-9610 → PUBLIC | Nazareth (Odeon, 1912) e Chiquinha Gonzaga (Atraente, 1907); autores morreram há mais de 70 anos. **A gravação e a tab precisam de origem própria registrada.** |
| Domínio público **contestado pela regra** | 1 | BR-PUBLIC-DOMAIN → QUARANTINED | Carinhoso: a regra calcula 2044 para a composição e 2077 para a letra → HD-F2 |
| **Licenciado com atribuição** | 2 | CC-BY-4.0 → PUBLIC_WITH_ATTRIBUTION | Exige exibir a atribuição na UI |
| Licenciado, uso interno | 1 + 1 | CC-BY-4.0 (interno) e CAMBRIDGE-MT-PRACTICE-ONLY → INTERNAL_ONLY | Multitrilhas de prática; uso público não comprovado |
| **Não comercial** | 1 | CC-BY-NC-SA-4.0 → INTERNAL_ONLY | HD-NC |
| **Direitos desconhecidos / não verificados** | 19 + 1 | EDUCATIONAL-FAIR-USE e STUDY_AND_TAB_FAIR_USE → QUARANTINED | HD-F1. "Uso educacional" não é licença; o fair use dos EUA não se aplica no Brasil |
| Bloqueado | 1 | SPOTIFY-TOS-METADATA-ONLY → BLOCKED | Só metadados |
| **Conteúdo original (autoral OnTabs)** | **0** | — | Não há nenhuma obra original registrada |
| **Uploads privados de usuário** | fora do catálogo | dono; nunca listados publicamente | Separação verificada (S8, LGPD) |

Ainda sobre o catálogo:
- **Público hoje:** 5 registros (3 PUBLIC e 2 com atribuição).
- **Biblioteca pública de músicas com tab completa:** 0.
- **HD-F3:** 31 tabs de sistema não têm proveniência registrada, e a tab "It's Our Love" foi gerada por script mas declara VERIFIED_FULL. A API expõe UNVERIFIED como status efetivo.

## 2. Decisões e opções

| Decisão | Opções | Consequência técnica de cada uma |
|---|---|---|
| **HD-F1** (20 obras sem direito verificado) | (a) licenciar com editoras e gravadoras ou um agregador; (b) retirar e substituir por obras originais ou de domínio público com edição própria; (c) manter só como biblioteca privada de quem enviou | (a) registrar a licença em `humanDecisions` e no catálogo → a regra libera; (b) mover para arquivo morto; (c) desvincular do sistema e não semear o store |
| **HD-F2** (Carinhoso) | licenciar composição e letra, ou retirar | Sem licença, continua 451 até 2077 para a letra |
| **HD-F3** (proveniência) | registrar a origem real de cada tab (transcrita, importada, autoral, script) | Só com evidência a verificação volta a ser declarada; a de script nunca vira VERIFIED |
| **HD-NC** (uso comercial?) | sim → remover conteúdo NC **e** os pesos HDemucs CC BY-NC-SA do caminho de produção; não → manter interno | Bloqueia a separação de fontes neural no produto comercial até haver modelo com licença compatível |

## 3. Catálogo inicial legítimo — proposta técnica (para a decisão de produto)

Execução sem riscos de direitos, em ordem de custo:
1. **Obras originais OnTabs** (exercícios, riffs e progressões compostos pela equipe). A cessão de direitos fica documentada no registro; a origem é AUTORAL. O pipeline já suporta: criar tab → exportar MIDI/MusicXML → registro com proveniência.
2. **Domínio público com edição própria:** composição de autor falecido há mais de 70 anos, com **tab transcrita pela equipe** (não copiada de sites) e áudio sintetizado localmente pelo próprio OnTabs. Assim nenhuma gravação de terceiros entra.
3. **CC-BY/CC0 com evidência arquivada** (URL e checksum já são campos do catálogo).

O que **não** fazer: popular o catálogo para melhorar a demonstração (proibido pela diretiva) ou tratar uma gravação antiga como livre só porque a composição é.

**Esta escolha é sua** (política comercial e editorial): original, domínio público curado, licenciado, biblioteca privada ou uma combinação. Nenhuma das três rotas acima foi executada sem essa decisão.
