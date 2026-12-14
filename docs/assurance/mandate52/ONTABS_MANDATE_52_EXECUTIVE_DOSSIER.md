# ONTABS — DOSSIÊ EXECUTIVO DE HOMOLOGAÇÃO (MANDATO 5.2)
## Extinção Global do Teclado MIDI, Reconstrução da Cadeia de Áudio e Validação Musical Real

**Autoridade:** Founder / CEO / CTO / Principal Architect — `@callmepewk`  
**Projeto:** OnTabs — `callmepewk/ontabs`  
**Workspace:** `C:\Users\pedro\OneDrive\Desktop\ontabs-app`  
**Ambiente:** Google Chrome Oficial (Win64) + Vite 5.4 + Node.js 26.7 + Cloudflare Tunnel  
**Data:** 07 de Novembro de 2026  
**Estado Constitucional:** `READY FOR CTO AUDIT & FINAL HOMOLOGATION`  
*(Submetido ao veredito soberano do CTO — nenhuma autoaprovação prematura)*

---

### 1. Resumo Executivo das Ações Corretivas Mandatórias

O Mandato Vinculante 5.2 determinou a extinção absoluta e incondicional da sonoridade de teclado MIDI, buzinas ou acompanhamentos artificiais no OnTabs Play, concentrando o produto na experiência instrumental real das cordas dedilhadas.

A equipe de engenharia identificou a causa-raiz física e cirúrgica do fenômeno que o CTO vinha ouvindo:
1. **Os 7 Arquivos WAV Sintéticos em `public/audio/`:** O script `generateAuthenticSongAudio.ts` sintetizou arquivos com a equação `Math.sin(2 * Math.PI * f * t)`. Quando tocados em fones, o som resultante é indistinguível de um órgão eletrônico barato ou teclado infantil. **Ação:** As referências a esses arquivos foram totalmente purgadas de `data/ontabs-store.json`.
2. **Auto-arranjador Procedural:** Em caso de ausência de gravação autêntica, o sistema criava baterias e acordes procedurais em contratempo. **Ação:** `AudioEngine.load` agora ativa o **Modo Estudo Instrumental**, fornecendo silêncio de fundo absoluto para que o usuário ouça apenas seu instrumento e o metrônomo calibrado.
3. **Fallback para Piano:** O `InstrumentRealismEngine` e o `useGameEngine` direcionavam instrumentos não identificados para `acoustic_piano`. **Ação:** Piano foi removido e o fallback universal é agora `electric_guitar_clean`.
4. **Volume Foreground / Background (Guitar Hero):** O ganho das amostras PCM reais do SoundFont do usuário foi elevado para **1.0**, enquanto a base (quando existir gravação autêntica) fica em **0.65**.

---

### 2. Validação da Música Prioritária: Thee Sacred Souls — "It's Our Love"

Atendendo à determinação vinculante do Mandato 5.2, foi implementada e cadastrada a música **Thee Sacred Souls — "It's Our Love"**:
- **BPM:** 120 (Slow Soul 4/4) | **Tonalidade:** Sol Maior (G Major).
- **Compassos 1-2 (0.0s – 4.0s):** Acorde `Gmaj7` (`3-x-4-4-3-x`) soando isolado com sustentação de 3.5 segundos. Zero batidas, zero baixo, zero teclados.
- **Compassos 3-4 (4.0s – 8.0s):** Transição limpa entre `Am7` (`5-x-5-5-5-x`) e `D7` (`x-5-4-5-3-x`).
- **Compassos 5-8 (8.0s – 16.0s):** Entrada do baixo elétrico (`G1`, `D2`) e levada suave de guitarra.
- **Compasso 9+ (16.0s+):** Verso com vocal e letra sincronizada ("It's our love... can't nobody break us apart").

---

### 3. Matriz de Artefatos Forenses de Auditoria

- [Mapa de Fluxo da Cadeia de Áudio](file:///C:/Users/pedro/OneDrive/Desktop/ontabs-app/docs/assurance/mandate52/ONTABS_MANDATE_52_AUDIO_CHAIN_MAP.md)
- [Validação Canônica de Thee Sacred Souls](file:///C:/Users/pedro/OneDrive/Desktop/ontabs-app/docs/assurance/mandate52/ONTABS_MANDATE_52_ITS_OUR_LOVE_VALIDATION.md)
- [Matriz Forense de Evidências](file:///C:/Users/pedro/OneDrive/Desktop/ontabs-app/docs/assurance/mandate52/ONTABS_MANDATE_52_EVIDENCE_MATRIX.md)
- [Dossiê JSON de Evidências Multi-Sensoriais](file:///C:/Users/pedro/OneDrive/Desktop/ontabs-app/docs/assurance/mandate52/mandate52_evidence_report.json)

---

### 4. Como o CTO Pode Testar Agora no Próprio Navegador

O ambiente está ativo e acessível localmente e via túnel público:
1. **Thee Sacred Souls — "It's Our Love":**  
   URL: `http://127.0.0.1:5173/play/song_thee_sacred_souls_its_our_love`
   - Observe a ausência de buzinas ou batidas automáticas nos primeiros 8 segundos.
   - Toque os acordes `Gmaj7`, `Am7` e `D7` com o teclado, gamepad ou sua própria guitarra.
   - Ative o botão do Metrônomo Guia (120 BPM) no pré-jogo ou no HUD.
2. **Pink Floyd — "Wish You Were Here":**  
   URL: `http://127.0.0.1:5173/play/song_pink_floyd_wish_you_were_here`
   - O som de teclado Casio (WAV de senóides) foi totalmente erradicado. A música opera no Modo Estudo Instrumental limpo com metrônomo de 60 BPM.
3. **TabsPlay & Editor de Tablaturas Profissional:**  
   URL: `http://127.0.0.1:5173/tab/tab_thee_sacred_souls_its_our_love`  
   - Clique em "Modo Editor" para testar Desfazer (Ctrl+Z), Refazer (Ctrl+Y), técnicas expressivas (Hammer, Pull, Slide, Bend) e metrônomo integrado.
