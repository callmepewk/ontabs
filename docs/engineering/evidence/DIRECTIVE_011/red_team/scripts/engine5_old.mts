import { segmentNotes } from '/tmp/redteam2-old/src/engine/noteSegmentation.ts'; const transcribe=(x:any,sr:number,o:any)=>({notes:segmentNotes(x,sr,o),chords:[] as any[],polyphonicSegments:0});
import { render, Ev } from './synth.mts';
const GTR = {minFrequency:70, maxMidi:88}; const BASS={minFrequency:38, maxMidi:67};
const strum=(t0:number, ms:number[], ks=false, d=1.8)=>ms.map((m,j)=>({m,t:t0+j*0.012,d,ks,amp:0.12} as Ev));
const block=(t0:number, ms:number[], d=1.8)=>ms.map((m)=>({m,t:t0,d,amp:0.12} as Ev));
const cases:[string,Ev[],number,any,string][]=[
 ['triad C4 E4 G4 block', block(0.1,[60,64,67]), 2.1, GTR, 'C / sem nota'],
 ['triad D4 F#4 A4 block', block(0.1,[62,66,69]), 2.1, GTR, 'D / sem nota'],
 ['dyad C4+E4 block', block(0.1,[60,64]), 2.1, GTR, 'C? / sem nota inventada'],
 ['dyad E3+G#3 block', block(0.1,[52,56]), 2.1, GTR, '-'],
 ['dyad A3+C#4 KS', strum(0.1,[57,61],true), 2.1, GTR, '-'],
 ['open D chord strum (D3 A3 D4 F#4)', strum(0.1,[50,57,62,66]), 2.1, GTR, 'D'],
 ['open D chord KS', strum(0.1,[50,57,62,66],true), 2.1, GTR, 'D'],
 ['open E chord KS (E2 B2 E3 G#3 B3 E4)', strum(0.1,[40,47,52,56,59,64],true), 2.1, GTR, 'E'],
 ['open G chord KS (G2 B2 D3 G3 B3 G4)', strum(0.1,[43,47,50,55,59,67],true), 2.1, GTR, 'G'],
 ['open A chord KS (A2 E3 A3 C#4 E4)', strum(0.1,[45,52,57,61,64],true), 2.1, GTR, 'A'],
 ['Em KS (E2 B2 E3 G3 B3 E4)', strum(0.1,[40,47,52,55,59,64],true), 2.1, GTR, 'Em'],
 ['F barre KS (F2 C3 F3 A3 C4 F4)', strum(0.1,[41,48,53,57,60,65],true), 2.1, GTR, 'F'],
 ['power E5 KS (E2 B2 E3)', strum(0.1,[40,47,52],true), 2.1, GTR, 'E5'],
 ['power A5 KS (A2 E3 A3)', strum(0.1,[45,52,57],true), 2.1, GTR, 'A5'],
 ['KS bass repeated E1 8ths 250ms', [0,1,2,3,4,5,6,7].map(i=>({m:28,t:0.1+i*0.25,d:0.25,ks:true})), 2.3, BASS, '8x28'],
 ['KS bass repeated A1 8ths 250ms', [0,1,2,3,4,5,6,7].map(i=>({m:33,t:0.1+i*0.25,d:0.25,ks:true})), 2.3, BASS, '8x33'],
 ['KS bass line E1 E1 G1 A1 B1 A1 G1 E1', [28,28,31,33,35,33,31,28].map((m,i)=>({m,t:0.1+i*0.3,d:0.3,ks:true})), 2.7, BASS, '28,28,31,33,35,33,31,28'],
 ['KS gtr riff E2 E2 G2 A2 E2 E2 D3 C#3', [40,40,43,45,40,40,50,49].map((m,i)=>({m,t:0.1+i*0.25,d:0.25,ks:true})), 2.3, GTR, '40,40,43,45,40,40,50,49'],
 ['legato run 150ms/nota sem ataque (hammer-on)', [], 1.5, GTR, '8 notas'],
];
// legato sintético: troca de altura sem novo ataque
function legato(SR:number){ const x=new Float32Array(Math.round(1.5*SR)); const ms=[60,62,64,65,67,69,71,72]; let ph=0; for(let i=0;i<x.length;i++){const t=i/SR; const k=Math.min(7,Math.max(0,Math.floor((t-0.1)/0.15))); if(t<0.1)continue; const fr=440*2**((ms[k]-69)/12); ph+=2*Math.PI*fr/SR; x[i]=0.3*Math.min(1,(i-0.1*SR)/60)*Math.exp(-(t-0.1)*0.8)*(Math.sin(ph)+0.4*Math.sin(2*ph)+0.2*Math.sin(3*ph));} return x;}
const SRS=[22050,44100,48000];
for (const [name,ev,total,opts,exp] of cases){ const row:string[]=[];
 for(const SR of SRS){ for (const seed of [1,7]) { const x= name.startsWith('legato')? legato(SR): render(SR,ev,total,0,seed); const r=transcribe(x,SR,opts);
   row.push(`${SR/1000}k/s${seed}: [${r.notes.map(n=>n.midi).join(',')}] ch[${r.chords.map(c=>c.name).join(',')}] p=${r.polyphonicSegments}`); if (name.startsWith('legato')) break; } }
 console.log(`${name} (esp. ${exp}) :: ${row.join(' | ')}`);
}
