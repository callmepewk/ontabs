# OnTabs Market Intelligence & Competitive Analysis (Wave 6)

## 1. Competitive Matrix (Primary Competitors)
| Dimension | Chordify | Songsterr | Ultimate Guitar | Moises | OnTabs (Verified State) |
|---|---|---|---|---|---|
| **Real Audio Stem Separation** | No | No (synth/YouTube) | Limited | Yes (Cloud GPU, Paid) | Local CPU HDemucs (`0.21-0.29x` RTF, Node) + DSP fallback |
| **Interactive Tab & Score** | Chords only | Yes (Paid Pro for full speed/mute) | Yes (Paid Pro) | No | Yes (`@coderline/alphatab` `MPL-2.0`, beat-click seek) |
| **Music Theory & Harmonic Field** | Basic chords | No | Basic | Key/chords | Full 12-mode `MusicTheoryEngine` + harmonic field + A4 Hz |
| **Offline / Local Privacy** | Cloud | Cloud | Cloud | Cloud | 100% Local-First (`ontabs-store.json`, local audio) |
| **Acoustic Provenance Honesty** | Implicit | Implicit | Implicit | Implicit | Strict `AUDIO_SOURCE` vs `SYNTHETIC` anti-spoofing |

## 2. Opportunity × Architecture Mapping
- **Gap:** Musicians hate paying monthly subscriptions (Moises/Songsterr) and uploading private recordings just to slow down, loop, or isolate parts alongside real tablature.
- **OnTabs Advantage:** Combines `AST-FE-001` (AlphaTab + Play Highway), `AST-MUS-001` (Music Theory Engine), and `AST-AUD-001` (local HDemucs + per-stem mixer) with `$0` cloud inference cost on user hardware.
