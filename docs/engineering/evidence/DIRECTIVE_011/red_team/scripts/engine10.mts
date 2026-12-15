// Metrônomo audível na gravação (bip de 2 kHz, 15 ms, a cada 0,5 s) em nota sustentada e em melodia
import { transcribe } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
import { transcribe as tF } from '/tmp/redteam3-f400/src/engine/noteSegmentation.ts';
import { segmentNotes } from '/tmp/redteam2-old/src/engine/noteSegmentation.ts';
import { render, Ev } from './synth.mts';
const G={minFrequency:70,maxMidi:88};
function click(x:Float32Array, SR:number, amp:number, offset:number){ for(let b=0; ;b++){ const st=Math.round((offset+b*0.5)*SR); if(st+0.015*SR>=x.length) break; for(let i=0;i<0.015*SR;i++) x[st+i]+=amp*Math.sin(2*Math.PI*2000*i/SR)*Math.exp(-i/(0.004*SR)); } }
const scen:[string,Ev[],number,number][]=[
 ['A3 sustentado 4s', [{m:57,t:0.1,d:4,decay:0.5}], 4.3, 1],
 ['KS G3 sustentado 3s', [{m:55,t:0.1,d:3,ks:true}], 3.3, 1],
 ['melodia KS semínimas 120 BPM (clique fora do tempo das notas: +0,25 s)', [52,55,57,59,62,64,62,59].map((m,i)=>({m,t:0.1+i*0.5,d:0.5,ks:true})), 4.3, 8],
];
for (const [name,ev,total,exp] of scen) for (const amp of [0.03,0.08]) { const row:string[]=[];
  for (const SR of [22050,44100,48000]) { const x=render(SR,ev,total,0,5); click(x,SR,amp, name.startsWith('melodia')?0.35:0.3);
    const a=transcribe(x,SR,G), b=tF(x,SR,G), c=segmentNotes(x,SR,G);
    row.push(`${SR/1000}k new ${a.notes.length} | f400 ${b.notes.length} | c466 ${c.length}`); }
  console.log(`${name} + clique amp ${amp} (esp. ${exp}) :: ${row.join(' || ')}`); }
