# R-005 — Protocolo de validação física com instrumento real (preparado na Diretiva 006 §7)

**Executor:** você, no seu computador, com instrumento e microfone reais. Nada aqui pode ser feito pela nuvem ou por automação de navegador, e nenhum resultado sintético substitui este protocolo.

## 0. Equipamento e condições (anote tudo)

- Instrumento (modelo, cordas, afinação), **afinador externo** de referência (pedal ou clip, anote o modelo), microfone (embutido ou externo), interface de áudio se houver, **fones** (para não realimentar o microfone).
- Sala: ruído de fundo aproximado (silenciosa, normal ou ruidosa).
- Windows: versão, navegador e versão, `npm run server` + `npx vite` rodando, abrindo `http://localhost:5173` (o microfone exige `localhost` ou HTTPS).
- Antes de começar: afine com o afinador externo e anote o desvio de cada corda em cents.

## 1. Nota e oitava (Ouvinte Ativo)

Para **cada corda** (6), nas casas **0, 5 e 12**, toque **3 vezes** (54 ataques):

| Corda | Casa | Nota esperada | Detectada (1/2/3) | Oitava correta? | Status mostrado (CORRECT / WRONG_OCTAVE / …) |
|---|---|---|---|---|---|

Métricas: acerto de nota (%), acerto de oitava (%), confusões mais comuns.
Critério sugerido para integrar ao Play: **≥ 95 %** de nota e **≥ 98 %** de oitava nas casas 0–12.

## 2. Precisão de afinação

Corda solta, 5 s sustentada: compare os cents mostrados pelo OnTabs com o afinador externo.
Métrica: |diferença| média e máxima em cents. Critério sugerido: média ≤ 5 cents.

## 3. Timing

Metrônomo do OnTabs a 80 BPM, colcheias numa corda solta por 30 s, gravando a tela. Hoje o widget mostra o timing como **NOT_EVALUATED** (não há medição implementada); este passo serve para **registrar** o desvio observado, quadro a quadro na gravação, e decidir se a medição de timing entra no produto.

## 4. Latência de entrada

Teste de palma: com o microfone aberto, bata uma palma perto do microfone ao mesmo tempo em que pressiona uma tecla, filmando a 60 fps. Conte os quadros entre a palma e a resposta visual. Repita 10 vezes; anote a mediana.

## 5. Falsos positivos e falsos negativos

- 60 s de **silêncio**, depois 60 s de **conversa ou ruído**, com o instrumento abafado: conte detecções (falsos positivos).
- 20 notas tocadas com dinâmica fraca: conte as não detectadas (falsos negativos).

## 6. Estabilidade da calibração e uso contínuo

Repita o passo 1 (só casa 0, 6 cordas × 3) depois de **10 minutos** de uso contínuo e compare. Anote travamentos, aquecimento do notebook e consumo de CPU no Gerenciador de Tarefas.

## 7. Registro dos resultados

Salve em `docs/engineering/evidence/<data>_r005/`:
- planilha com as tabelas acima;
- vídeos curtos (latência, timing);
- prints;
- este formulário preenchido com equipamento e condições.

Só com isso o estado pode passar de **BLOCKED** para medido.

## 8. Depois do R-005 (engenharia, não você)

A integração do reconhecimento ao OnTabs Play (pontuação, combos, feedback) entra só **se** os critérios dos passos 1, 2 e 4 forem atingidos. Teclado, gamepad e toque continuam testados e relatados **separadamente** do instrumento real.

## 7. Avaliação automática das gravações (acrescentado na Diretiva Mestre)

Além das anotações manuais acima, grave tomadas curtas (2–4 s) em WAV (o Audacity, gratuito, grava e exporta WAV) e organize assim:

```
r005\acordes\Am__1.wav   r005\acordes\G7__2.wav   r005\acordes\F#m__1.wav     (rótulo antes de "__")
r005\notas\E2__corda6_solta.wav   r005\notas\E3__corda6_casa12.wav
```

Sugestão mínima representativa: os 8 acordes do teste sintético (C, G, Am, Em, D, F, E7, Dm7), 3 tomadas cada, e as 6 cordas
soltas + casa 12 (36 notas). Depois rode, na pasta do projeto:

```
npx tsx scripts/r005/evaluateRecordings.mts r005 r005\resultado.json
```

O resultado (acorde completo, fundamental, nota, oitava, cents) é a primeira medição do reconhecimento com instrumento real.
Ele substitui a estimativa sintética da Diretiva 007 (74,2 % / 100 %) como evidência, nas condições anotadas na seção 0.
