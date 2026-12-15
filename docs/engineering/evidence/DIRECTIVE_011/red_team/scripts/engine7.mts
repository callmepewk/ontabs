// Melodias aleatórias (uma nota por vez): ceeb1f2 x f400ea1 x c466164
import { transcribe } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
import { transcribe as tF } from '/tmp/redteam3-f400/src/engine/noteSegmentation.ts';
import { segmentNotes } from '/tmp/redteam2-old/src/engine/noteSegmentation.ts';
import { render, Ev } from './synth.mts';
let s=12345; const rnd=()=>{ s=(s*1103515245+12345)&0x7fffffff; return s/0x7fffffff; };
const N=Number(process.argv[2]||40);
const res:any={};
const cases:{ev:Ev[],total:number,opts:any,kind:string}[]=[];
for (let c=0;c<N;c++) { const bass=c%3===0; const kind=['ks','add','addvib'][c%3===1?1:(c%3===2?2:0)] as string;
  const lo=bass?28:40, hi=bass?55:76; let t=0.1; const ev:Ev[]=[]; const n=6+Math.floor(rnd()*6);
  for(let i=0;i<n;i++){ const d=[0.15,0.2,0.25,0.3,0.4,0.5][Math.floor(rnd()*6)]; const m=lo+Math.floor(rnd()*(hi-lo)); const rep = i>0 && rnd()<0.25;
    ev.push({m: rep? ev[i-1].m : m, t, d, ks: kind==='ks', harm:[1,0.6,0.4,0.3,0.2,0.15], decay:1.2+rnd()*2, vib: kind==='addvib'?{rate:5,cents:25}:undefined, amp:0.2+rnd()*0.2}); t+=d; }
  cases.push({ev,total:t+0.3,opts:bass?{minFrequency:38,maxMidi:67}:{minFrequency:70,maxMidi:88},kind:bass?'bass-'+kind:'gtr-'+kind}); }
for (const SR of [22050,44100,48000]) for (const [name,fn] of [['ceeb1f2',(x:any,sr:number,o:any)=>transcribe(x,sr,o)],['f400ea1',(x:any,sr:number,o:any)=>tF(x,sr,o)],['c466164',(x:any,sr:number,o:any)=>({notes:segmentNotes(x,sr,o),chords:[]})]] as const) {
  const r={exact:0,cases:0,expected:0,matched:0,invented:0,extra:0,falseChord:0};
  cases.forEach((c,ci)=>{ const x=render(SR,c.ev,c.total,0,ci+1); const out=(fn as any)(x,SR,c.opts); r.cases++; r.expected+=c.ev.length;
    // casa cada nota esperada com uma nota detectada de mesma altura com início a ±60 ms
    const used=new Set<number>(); let m=0;
    for (const e of c.ev){ const j=out.notes.findIndex((n:any,k:number)=>!used.has(k)&&n.midi===e.m&&Math.abs(n.timestamp-e.t)<=0.06); if(j>=0){used.add(j);m++;} }
    r.matched+=m; const unmatched=out.notes.filter((_:any,k:number)=>!used.has(k));
    r.invented+=unmatched.filter((n:any)=>!c.ev.some(e=>e.m===n.midi)).length; r.extra+=unmatched.length; r.falseChord+=out.chords.length;
    if (m===c.ev.length && unmatched.length===0 && out.chords.length===0) r.exact++; });
  res[`${SR}/${name}`]=r; console.log(SR, name, JSON.stringify(r));
}
