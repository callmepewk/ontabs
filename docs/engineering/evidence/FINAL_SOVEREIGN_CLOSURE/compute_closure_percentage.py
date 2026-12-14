# peso: 3 = segurança/dados/legal (P0), 2 = funcional central/operacional (P1), 1 = demais (P2)
# estado: C = completo e verificado em CLOUD_LINUX, aguardando só validação no ambiente alvo (Windows/túnel)
#         V = verificado no ambiente alvo (dimensão D incluída)      H = depende de decisão do CTO
#         X = depende de execução externa/física (gravação, leitor de tela, túnel externo)
R = [
("PRD-01 promessas da interface = capacidades",3,"C"),("PRD-02 síntese/metadado nunca como gravação",3,"C"),
("PRD-03 limites de plano anunciados = aplicados",2,"H"),("PRD-04 plano pago sem pagamento recusado",2,"C"),
("PRD-05 catálogo inicial e direitos",2,"H"),
("ARQ-01 um processo serve API+build; Vite não publicado",3,"C"),("ARQ-04 dependências de produção sem vulnerabilidade",3,"C"),
("UX-01..03 responsividade e acessibilidade automatizadas",2,"C"),("UX-04 componentes sem estilo",1,"C"),
("UX-05 mensagens de erro",1,"C"),("UX-06 regra de senha coerente",1,"C"),("UX-07 leitor de tela humano",1,"X"),
("API-01 autenticação/autorização/titularidade",3,"C"),("API-02 limite de corpo sem RST",2,"C"),
("API-03 erro 500 sem detalhe",2,"C"),("API-04 UTF-8 íntegro",1,"C"),("API-05 conversão vazia não consome cota",2,"C"),
("API-06 login não revela suspensão",1,"C"),
("MUS-01 conversão: escopo declarado",2,"C"),("MUS-02 acordes com gravação real",2,"X"),("MUS-03 afinador físico",2,"X"),
("MUS-05 partitura sob CSP",1,"C"),("MUS-06 Play com áudio enviado",2,"C"),
("DAT-01 upload 30 MB íntegro",3,"C"),("DAT-02 exclusão apaga registros e arquivos",3,"C"),
("DAT-04 backup e restauração verificada",3,"C"),("DAT-05 visitante → conta",2,"C"),("DAT-06 import vira música",2,"C"),
("DAT-07 afinação por instrumento",1,"C"),("DAT-08 áudio órfão antigo",1,"H"),
("SEC-01 CSP sem unsafe-inline",3,"C"),("SEC-02 código-fonte não exposto",3,"C"),("SEC-03 sessão HttpOnly (RT-06)",3,"H"),
("SEC-04 controle de cadastro (modo do túnel)",3,"H"),("SEC-05 abuso de memória por uploads",2,"C"),
("SEC-06 IP real atrás do túnel",2,"X"),("SEC-07 auditoria humana independente",3,"H"),
("PRF-01 upload: tempo e memória",1,"C"),
("QA-01 suíte estável",2,"C"),("QA-02 regressões reprovam o código antigo",2,"C"),("QA-03 testes falsamente positivos",1,"C"),
("WIN-01 build/testes no Windows",3,"X"),("OPS-01 duplo clique → túnel",3,"X"),("OPS-02 túnel testado de fora",3,"X"),
("OPS-03 encerramento sem órfãos",2,"X"),("OPS-04 porta ocupada",2,"X"),
("DEL-01 commit/push por manifesto",3,"H"),("DEL-02 merge + pós-merge",3,"H"),
("AUT-01 automação ontabs-ops testada",1,"C"),("AUT-02 skills com testes",1,"C"),
]
tot=sum(w for _,w,_ in R)
by={}
for _,w,s in R: by[s]=by.get(s,0)+w
print("requisitos:",len(R),"peso total:",tot)
for s in "VCHX": print(s, by.get(s,0), f"{100*by.get(s,0)/tot:.1f}%")
print("críticos(peso3) em C:",sum(1 for _,w,s in R if w==3 and s=='C'),"de",sum(1 for _,w,_ in R if w==3))
