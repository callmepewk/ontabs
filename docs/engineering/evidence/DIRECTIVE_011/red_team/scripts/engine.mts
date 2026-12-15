import { segmentNotes } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
import { identifyChordsFromNotes } from '/home/claude/redteam/src/engine/chordsFromNotes.ts';
const SR = 44100;
const f = (m:number)=>440*2**((m-69)/12);
type Ev = { m:number; t:number; d:number; decay?:number; amp?:number; harm?:number[] };
function synth(events:Ev[], total:number, noise=0){ const x=new Float32Array(Math.round(total*SR));
  for(const e of events){ const s=Math.round(e.t*SR), n=Math.round(e.d*SR); const fr=f(e.m); const h=e.harm??[1,0.5,0.3,0.2];
    for(let i=0;i<n&&s+i<x.length;i++){ const t=i/SR; const env=Math.min(1,i/80)*Math.exp(-t*(e.decay??1.5))*(i>n-200?(n-i)/200:1); let v=0; h.forEach((a,k)=>v+=a*Math.sin(2*Math.PI*fr*(k+1)*t)); x[s+i]+= (e.amp??0.3)*env*v; } }
  if(noise) for(let i=0;i<x.length;i++) x[i]+= noise*(Math.random()*2-1);
  return x; }
function show(name:string, x:Float32Array, opts:any={}, tuning=[40,45,50,55,59,64]){ const ns=segmentNotes(x,SR,opts); console.log(`\n## ${name}: ${ns.length} notas`); console.log(ns.map(n=>`t=${n.timestamp} d=${n.duration} midi=${n.midi}`).join('\n'));
  const ch = identifyChordsFromNotes(ns.map(n=>({timestamp:n.timestamp,duration:n.duration,midi:n.midi})), tuning, {bpm:120}); console.log('acordes:', JSON.stringify(ch.map(c=>c.name+'@'+c.timestamp))); return ns; }
show('A3 sustentado 3s', synth([{m:57,t:0.2,d:3,decay:0.6}],3.5));
show('C4 repetido 4x (0.5s)', synth([0,1,2,3].map(i=>({m:60,t:0.1+i*0.5,d:0.48,decay:3})),2.3));
show('C4 repetido rápido 8x (0.15s)', synth([0,1,2,3,4,5,6,7].map(i=>({m:60,t:0.1+i*0.15,d:0.14,decay:3})),1.5));
show('Baixo E1 + A1 (min 38Hz)', synth([{m:28,t:0.1,d:1.2,decay:1,harm:[1,0.8,0.5,0.3]},{m:33,t:1.4,d:1.2,decay:1,harm:[1,0.8,0.5,0.3]}],2.8),{minFrequency:38,maxMidi:67},[28,33,38,43]);
show('Baixo E1 + A1 só fundamental fraca', synth([{m:28,t:0.1,d:1.2,decay:1,harm:[0.3,1,0.6,0.4]},{m:33,t:1.4,d:1.2,decay:1,harm:[0.3,1,0.6,0.4]}],2.8),{minFrequency:38,maxMidi:67},[28,33,38,43]);
show('Silêncio', new Float32Array(SR*2));
show('Ruído baixo', synth([],2,0.002));
show('Ruído médio', synth([],2,0.05));
show('Legato C4→D4 sem ataque', (()=>{const x=new Float32Array(SR*2); let ph=0; for(let i=0;i<x.length;i++){const t=i/SR; const fr=t<1?f(60):f(62); ph+=2*Math.PI*fr/SR; x[i]=0.3*Math.min(1,i/80)*Math.sin(ph);} return x;})());
show('Melodia D4 E4 F4 G4 (não deve virar acorde?)', synth([62,64,65,67].map((m,i)=>({m,t:0.1+i*0.5,d:0.45,decay:3})),2.3));
show('Melodia escala C maior 8 notas', synth([60,62,64,65,67,69,71,72].map((m,i)=>({m,t:0.1+i*0.25,d:0.24,decay:3})),2.3));
show('Nota única G3 longa (acorde inventado?)', synth([{m:55,t:0.1,d:4,decay:0.4}],4.3));
show('Acorde C maior simultâneo (C3 E3 G3)', synth([{m:48,t:0.1,d:2,decay:1},{m:52,t:0.1,d:2,decay:1},{m:55,t:0.1,d:2,decay:1}],2.3), {strategy:'polyphonic'});
