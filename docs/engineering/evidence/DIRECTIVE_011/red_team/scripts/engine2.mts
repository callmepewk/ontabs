import { segmentNotes } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
const f = (m:number)=>440*2**((m-69)/12);
function synth(SR:number, m:number, dur:number, decay:number, harm:number[]){ const x=new Float32Array(Math.round((dur+0.3)*SR)); const s=Math.round(0.1*SR);
  for(let i=0;i<dur*SR;i++){const t=i/SR; const env=Math.min(1,i/80)*Math.exp(-t*decay); let v=0; harm.forEach((a,k)=>v+=a*Math.sin(2*Math.PI*f(m)*(k+1)*t)); x[s+i]=0.3*env*v;} return x;}
for (const SR of [22050,44100,48000]) for (const [name,m,minF] of [['E1',28,38],['A1',33,38],['D2',38,38],['E2',40,70],['A2',45,70],['D3',50,70]] as [string,number,number][]) {
  for (const [hn,h] of [['puro',[1]],['harm',[1,0.5,0.3,0.2]]] as [string,number[]][]) {
    const ns = segmentNotes(synth(SR,m,2,1,h),SR,{minFrequency:minF});
    console.log(SR, name, hn, '→', ns.length, 'notas', [...new Set(ns.map(n=>n.midi))].join(','));
  }
}
