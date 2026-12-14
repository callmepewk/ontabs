# ONTABS — MANDATO CTO 4.0: CASOS DE REFERÊNCIA & ANÁLISE MUSICAL
**Projeto:** OnTabs (`callmepewk/ontabs`)  
**Data:** 07 de Novembro de 2026  
**Auditor Responsável:** Antigravity Twin & CTO Runner  

---

## 1. CASO DE REFERÊNCIA CENTRAL (G4): *Show Me How* — Men I Trust

### 1.1 Contexto e Defeito Anterior
No Mandato 3.1, a reprodução de *Show Me How* foi severamente criticada pelo CTO:
- Uma música caracterizada por guitarras limpas, arpejos sonhadores (dream pop), compasso espaçoso e ambiente relaxante de quarto (bedroom pop) soava como uma levada folk agressiva ou um teclado sintetizador em contratempo automático.
- Os acordes eram disparados repetidamente como batidas de teclado Casio, atropelando a linha de baixo laid-back.

### 1.2 Solução Arquitetural Aplicada
1. **Padrão de Levada Dedicada (`dream_pop_lofi`):**
   - Andamento: 82 BPM.
   - Voicing espaçado com pausas deliberadas nos contratempos.
   - Fator de decaimento de corda ajustado para `0.982` (ressonância etérea).
   - Ganho de palhetada suave (`strokeGain: 0.16`).
2. **Harmonia Cronometrada com Precisão (`resolveChordAtTime`):**
   - 0s a 25s: `Amaj7` (Lá maior com sétima maior).
   - 25s a 70s: `C#m7` (Dó sustenido menor com sétima).
   - 70s a 130s: `Bm7` (Si menor com sétima).
   - 130s+: `E7` (Mi dominante com sétima).
3. **Modo Play-Along Minus Guitar:**
   - No modo `minus_instrument`, a trilha de guitarra do acompanhamento é mutada a 0 dB na base (`backingTrack`), deixando apenas a bateria e a linha de baixo com graves quentes e limpos.
   - As notas tocadas pelo usuário no Highway disparam amostras SoundFont reais com resposta tímbrica imediata.

---

## 2. CASOS MULTIGÊNERO DE REFERÊNCIA (G5)

### 2.1 *Summer Sun* — Common Saints
- **Gênero:** Cozy Neo-Soul / Solo Guitar
- **Andamento:** 84 BPM
- **Arranjo:** 537 notas na tab. Redução polifônica de alta fidelidade para guitarra solo, permitindo estudo de dedilhado e compasso rítmico laid-back sem sobreposição confusa.

### 2.2 *Garota de Ipanema* — Tom Jobim & Vinicius de Moraes
- **Gênero:** Bossa Nova Tradicional
- **Andamento:** 125 BPM
- **Arranjo:** 220 notas na tab. Batida clássica de João Gilberto com síncopes características no violão nylon e baixo em pulso constante.

### 2.3 *Construção* — Chico Buarque
- **Gênero:** MPB Polifonia 3/4
- **Andamento:** 116 BPM
- **Arranjo:** 387 notas na tab. Marcha dramática em compasso ternário com camadas orquestrais transcritas e densidade melódica progressiva.

### 2.4 *(I Can't Get No) Satisfaction* — The Rolling Stones
- **Gênero:** Classic Rock
- **Andamento:** 136 BPM
- **Arranjo:** 251 notas na tab. Riff histórico conduzido em corda Lá e Ré com distorção crunch/clean autêntica e ritmo acelerado de 4/4 driving beat.

### 2.5 *Blackbird* — The Beatles
- **Gênero:** Folk Acústico Fingerstyle
- **Andamento:** 94 BPM
- **Arranjo:** 309 notas na tab. Técnica de dedilhado em intervalos de décimas (baixo pedal na corda 5 e melodia nas cordas agudas) com batida percussiva no tampo.

### 2.6 *Wish You Were Here* — Pink Floyd
- **Gênero:** Acoustic Rock 12-Cordas
- **Andamento:** 60 BPM
- **Arranjo:** 442 notas na tab. Introdução antológica de violão aço de 12 cordas com notas agudas sustentadas (sol e ré) enquanto a melodia desliza nas cordas graves.
