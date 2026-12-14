# ONTABS — MAPA DE FLUXO DA CADEIA DE ÁUDIO (MANDATO 5.2)
## Extinção Global do Teclado MIDI e Separação Estrita de Primeiro Plano vs Segundo Plano

---

```mermaid
flowchart TD
    subgraph UI ["Interface do Usuário (OnTabs Play / TabsPlay)"]
        UserAction["Interação do Músico (Teclas / Gamepad / Touch)"]
        PlayScreen["PlayScreen.tsx / HUD.tsx"]
        MetronomeUI["Controle de Metrônomo (120 BPM, 1600Hz/900Hz)"]
    end

    subgraph SoundSource ["Cadeia de Geração Sonora — 4 Instrumentos Canônicos"]
        SoundFontBank["SoundFontBank.ts (Amostras Reais PCM)"]
        GuitarClean["electric_guitar_clean.js (2.1 MB)"]
        GuitarSteel["acoustic_guitar_steel.js (1.98 MB)"]
        GuitarNylon["acoustic_guitar_nylon.js (1.83 MB)"]
        BassFinger["electric_bass_finger.js (1.99 MB)"]
    end

    subgraph AudioEngineChain ["AudioEngine (Modelo Guitar Hero)"]
        ForegroundGain["Ganho da Nota do Usuário: Volume 1.0 (Primeiro Plano)"]
        BackingTrackCheck{"Existe Gravação Oficial Autorizada?"}
        SilentBuffer["Modo Estudo: Buffer Silencioso (Zero Teclados Sintéticos)"]
        OfficialBacking["Gravação Oficial: Volume 0.65 (Segundo Plano)"]
        EQMaster["Equalizador 3-Bandas + Limiter (-6dB)"]
        AudioCtxDest["AudioContext.destination (Saída Física dos Fones)"]
    end

    UserAction -->|Hit na Highway| SoundFontBank
    SoundFontBank --> GuitarClean & GuitarSteel & GuitarNylon & BassFinger
    GuitarClean & GuitarSteel & GuitarNylon & BassFinger --> ForegroundGain
    ForegroundGain --> AudioCtxDest

    PlayScreen --> MetronomeUI
    MetronomeUI -->|MetronomeEngine| AudioCtxDest

    PlayScreen --> BackingTrackCheck
    BackingTrackCheck -->|Não| SilentBuffer
    BackingTrackCheck -->|Sim| OfficialBacking
    OfficialBacking --> EQMaster --> AudioCtxDest
    SilentBuffer --> AudioCtxDest
```

---

### Diagnóstico Forense das Causas-Raiz Eliminadas (Mandato 5.2):

1. **Os 7 Arquivos WAV Aditivos de Síntese Matemática:**
   - *Causa:* `generateAuthenticSongAudio.ts` gerava arquivos de 5.292.044 bytes usando `Math.sin(2 * Math.PI * f * t)`. Em fones e alto-falantes, a soma de senóides soava idêntica a um órgão drawbar / teclado Casio de brinquedo.
   - *Solução Mandato 5.2:* Purgados 20 links de arquivos sintéticos no banco de dados (`data/ontabs-store.json`). Sem gravação oficial autorizada, o OnTabs entra transparentemente no **Modo Estudo Instrumental**, silenciando a base e permitindo execução pura sobre metrônomo calibrado.

2. **O Fallback `case 'acoustic_piano': default:` no `InstrumentRealismEngine`:**
   - *Causa:* Qualquer instrumento desconhecido ou fallback de erro caía em `acoustic_piano`, acionando 3 osciladores senoidais/triangulares desafinados.
   - *Solução Mandato 5.2:* Fallback substituído universalmente por `electric_guitar_clean` com ressonador de corda real e single-coil pick.

3. **Auto-Arranjador Procedural no `InstrumentArrangementEngine`:**
   - *Causa:* Ao carregar `audioUrl === 'synthetic'`, gerava bumbo, caixa e acordes em contratempo em cada subdivisão de compasso.
   - *Solução Mandato 5.2:* `AudioEngine.load` agora instancia buffer silencioso no modo estudo, sem invocar renderizadores procedurais de acompanhamento.

4. **Equilíbrio Dinâmico Guitar Hero (1.0 vs 0.65):**
   - As notas do músico tocam em **primeiro plano** com ganho 1.0 (amostras PCM de alta fidelidade).
   - O acompanhamento fonográfico (quando presente) toca em **segundo plano** com ganho 0.65.
