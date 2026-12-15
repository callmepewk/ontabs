// Ataque por surto de agudos: falsos ataques? (cliques, ruído de traste, tremolo, distorção)
import { transcribe } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
import { transcribe as tF } from '/tmp/redteam3-f400/src/engine/noteSegmentation.ts';
import { segmentNotes } from '/tmp/redteam2-old/src/engine/noteSegmentation.ts';
import { render } from './synth.mts';
const G={minFrequency:70,maxMidi:88};
let s=99; const rnd=()=>{ s=(s*1103515245+12345)&0x7fffffff; return s/0x7fffffff; };
function mk(SR:number, kind:string){ const x=render(SR,[{m:57,t:0.1,d:3,decay:0.4,harm:[1,0.5,0.3,0.2]}],3.3);
  if (kind==='clicks') for (let b=0;b<9;b++){ const st=Math.round((0.5+b*0.3)*SR); for(let i=0;i<0.004*SR;i++) x[st+i]+=0.08*(rnd()*2-1); }
  if (kind==='clicks-loud') for (let b=0;b<9;b++){ const st=Math.round((0.5+b*0.3)*SR); for(let i=0;i<0.004*SR;i++) x[st+i]+=0.25*(rnd()*2-1); }
  if (kind==='tremolo') for(let i=0;i<x.length;i++) x[i]*=1+0.35*Math.sin(2*Math.PI*7*i/SR);
  if (kind==='dist') for(let i=0;i<x.length;i++) x[i]=Math.tanh(6*x[i])*0.5;
  if (kind==='hiss-fluct') for(let i=0;i<x.length;i++) x[i]+=(0.004+0.01*Math.max(0,Math.sin(2*Math.PI*3*i/SR)))*(rnd()*2-1);
  if (kind==='pick-scrape') for (let b=0;b<4;b++){ const st=Math.round((0.7+b*0.6)*SR); for(let i=0;i<0.03*SR;i++){ x[st+i]+=0.05*Math.sin(2*Math.PI*(3000+40000*i/SR)*i/SR)*(1-i/(0.03*SR)); } }
  return x; }
for (const kind of ['plain','clicks','clicks-loud','tremolo','dist','hiss-fluct','pick-scrape']) { const row:string[]=[];
  for (const SR of [22050,44100,48000]) { const x=mk(SR,kind);
    const a=transcribe(x,SR,G), b=tF(x,SR,G), c=segmentNotes(x,SR,G);
    row.push(`${SR/1000}k new ${a.notes.length}n[${[...new Set(a.notes.map(n=>n.midi))]}]ch${a.chords.length} | f400 ${b.notes.length}n | c466 ${c.length}n`); }
  console.log(`A3 sustentado 3s + ${kind} (esp. 1 nota):: ${row.join(' || ')}`); }
