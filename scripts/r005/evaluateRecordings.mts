// scripts/r005/evaluateRecordings.mts — R-005: avalia os MOTORES do OnTabs com gravações REAIS do seu instrumento.
// É a validação representativa que sinais sintéticos não substituem (Diretiva Mestre, camada 05).
//
// Como gravar (uma tomada por arquivo, WAV PCM 16 bits, mono ou estéreo; Audacity grava e exporta WAV de graça):
//   <pasta>/acordes/<ACORDE>__<qualquer>.wav   ex.: acordes/Am__1.wav, acordes/G7__tomada2.wav, acordes/F#m__a.wav
//   <pasta>/notas/<NOTA>__<qualquer>.wav       ex.: notas/E2__corda6_solta.wav, notas/A3__corda5_casa12.wav
// O nome antes de "__" é o rótulo verdadeiro (quem grava sabe o que tocou). Use "#" para sustenido (F#, C#m).
//
// Uso: npx tsx scripts/r005/evaluateRecordings.mts <pasta> [saída.json]
// Mede: acorde completo e fundamental (janela de 8192, igual ao Ouvinte Ativo) e nota/oitava/cents (NCCF).
import fs from 'node:fs';
import path from 'node:path';
import { extractWindowChroma, estimatePitchAutocorrelation } from '../../src/engine/audioAnalysis';
import { identifyChordFromChroma } from '../../src/engine/chords';
import { parseChordSymbol } from '../../src/engine/activeListener';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function readWav(file: string): { samples: Float32Array; sampleRate: number } {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('não é WAV');
  let off = 12; let fmt: { ch: number; sr: number; bits: number; tag: number } | null = null;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4); const size = b.readUInt32LE(off + 4); const body = off + 8;
    if (id === 'fmt ') fmt = { tag: b.readUInt16LE(body), ch: b.readUInt16LE(body + 2), sr: b.readUInt32LE(body + 4), bits: b.readUInt16LE(body + 14) };
    if (id === 'data' && fmt) {
      const bytes = fmt.bits / 8; const frames = Math.floor(Math.min(size, b.length - body) / (bytes * fmt.ch)); const out = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let acc = 0;
        for (let c = 0; c < fmt.ch; c++) {
          const p = body + (i * fmt.ch + c) * bytes;
          acc += fmt.tag === 3 && fmt.bits === 32 ? b.readFloatLE(p) : fmt.bits === 16 ? b.readInt16LE(p) / 32768 : fmt.bits === 24 ? (b.readIntLE(p, 3) / 8388608) : fmt.bits === 32 ? b.readInt32LE(p) / 2147483648 : (b.readUInt8(p) - 128) / 128;
        }
        out[i] = acc / fmt.ch;
      }
      return { samples: out, sampleRate: fmt.sr };
    }
    off = body + size + (size % 2);
  }
  throw new Error('WAV sem bloco de dados');
}

/** Janela mais energética após o ataque (os primeiros 80 ms são o "toque" da palheta). */
function bestWindow(s: Float32Array, sr: number, len: number): number {
  const hop = 1024; let best = 0; let bestE = -1;
  for (let st = Math.round(0.08 * sr); st + len <= s.length; st += hop) {
    let e = 0; for (let i = st; i < st + len; i += 4) e += s[i] * s[i];
    if (e > bestE) { bestE = e; best = st; }
  }
  return best;
}
const midiFromName = (n: string) => { const m = /^([A-G]#?)(-?\d)$/.exec(n); return m ? NAMES.indexOf(m[1]) + 12 * (Number(m[2]) + 1) : null; };

function main() {
  const dir = path.resolve(process.argv[2] ?? '.');
  const rows: any[] = [];
  for (const kind of ['acordes', 'notas'] as const) {
    const d = path.join(dir, kind);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).filter((x) => /\.wav$/i.test(x)).sort()) {
      const label = f.split('__')[0];
      try {
        const { samples, sampleRate } = readWav(path.join(d, f));
        if (kind === 'acordes') {
          const parsed = parseChordSymbol(label);
          if (!parsed) { rows.push({ kind, file: f, label, error: 'rótulo de acorde não reconhecido' }); continue; }
          const st = bestWindow(samples, sampleRate, 8192);
          const top = identifyChordFromChroma(extractWindowChroma(samples, st, 8192, sampleRate), 1)[0];
          const detectedRoot = top ? NAMES.indexOf(top.root) : -1;
          const expectedName = NAMES[parsed.rootPc] + label.replace(/^[A-G][#b♯♭]?/, '').split('/')[0];
          rows.push({ kind, file: f, label, detected: top?.name ?? null, chordCorrect: top?.name === expectedName, rootCorrect: detectedRoot === parsed.rootPc });
        } else {
          const expected = midiFromName(label);
          if (expected == null) { rows.push({ kind, file: f, label, error: 'rótulo de nota não reconhecido (ex.: E2, F#3)' }); continue; }
          const st = bestWindow(samples, sampleRate, 4096);
          const p = estimatePitchAutocorrelation(samples, sampleRate, st, 4096, 27, 1200);
          const midiF = p ? 69 + 12 * Math.log2(p.frequency / 440) : null;
          const midi = midiF == null ? null : Math.round(midiF);
          rows.push({ kind, file: f, label, detected: midi == null ? null : NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1),
            noteCorrect: midi != null && (midi - expected) % 12 === 0, octaveCorrect: midi === expected, cents: midiF == null ? null : Math.round((midiF - expected) * 100) });
        }
      } catch (e) { rows.push({ kind, file: f, label, error: String((e as Error).message) }); }
    }
  }
  const pct = (a: number, b: number) => (b ? `${a}/${b} (${((100 * a) / b).toFixed(1)}%)` : '—');
  const ch = rows.filter((r) => r.kind === 'acordes' && !r.error); const nt = rows.filter((r) => r.kind === 'notas' && !r.error);
  const centsOk = nt.filter((r) => r.octaveCorrect && r.cents != null).map((r) => Math.abs(r.cents));
  const summary = {
    kind: 'R005_REAL_INSTRUMENT_RECORDINGS', at: new Date().toISOString(), folder: dir,
    acordeCompleto: pct(ch.filter((r) => r.chordCorrect).length, ch.length), fundamentalDoAcorde: pct(ch.filter((r) => r.rootCorrect).length, ch.length),
    nota: pct(nt.filter((r) => r.noteCorrect).length, nt.length), oitava: pct(nt.filter((r) => r.octaveCorrect).length, nt.length),
    centsMedioAbs: centsOk.length ? Math.round(centsOk.reduce((a, b) => a + b, 0) / centsOk.length) : null,
    arquivosComErro: rows.filter((r) => r.error).length,
    aviso: 'Medição com o SEU instrumento e microfone; resultados valem para essas condições. Anote-as no protocolo R-005.',
  };
  const out = { summary, rows };
  if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  for (const r of rows.filter((x) => x.error || x.chordCorrect === false || x.octaveCorrect === false)) console.log(`  ${r.file}: ${r.error ?? `detectado ${r.detected}`}`);
}
main();
