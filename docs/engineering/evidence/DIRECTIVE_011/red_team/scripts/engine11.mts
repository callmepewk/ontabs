import { transcribe } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
import { render, Ev } from './synth.mts';
const mel=[52,55,57,59,62,64,67,72,76,79,84].map((m,i)=>({m,t:0.1+i*0.3,d:0.3,ks:true} as Ev));
const bass=[28,28,31,33,35,33,31,28].map((m,i)=>({m,t:0.1+i*0.3,d:0.3,ks:true} as Ev));
for (const SR of [16000,22050,32000,44100,48000,88200,96000]) { const a=transcribe(render(SR,mel,3.7,0,1),SR,{minFrequency:70,maxMidi:88}); const b=transcribe(render(SR,bass,2.8,0,1),SR,{minFrequency:38,maxMidi:67});
  console.log(SR, 'melodia até C6:', a.notes.map(n=>n.midi).join(','), a.chords.length?'ch'+a.chords.map(c=>c.name):'', '| baixo:', b.notes.map(n=>n.midi).join(','), b.chords.length?'ch'+b.chords.map(c=>c.name):''); }
