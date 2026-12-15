import { transcribe } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
import { render, Ev } from './synth.mts';
let s=12345; const rnd=()=>{ s=(s*1103515245+12345)&0x7fffffff; return s/0x7fffffff; };
const N=45; const cases:any[]=[];
for (let c=0;c<N;c++) { const bass=c%3===0; const kind=['ks','add','addvib'][c%3===1?1:(c%3===2?2:0)] as string;
  const lo=bass?28:40, hi=bass?55:76; let t=0.1; const ev:Ev[]=[]; const n=6+Math.floor(rnd()*6);
  for(let i=0;i<n;i++){ const d=[0.15,0.2,0.25,0.3,0.4,0.5][Math.floor(rnd()*6)]; const m=lo+Math.floor(rnd()*(hi-lo)); const rep = i>0 && rnd()<0.25;
    ev.push({m: rep? ev[i-1].m : m, t, d, ks: kind==='ks', harm:[1,0.6,0.4,0.3,0.2,0.15], decay:1.2+rnd()*2, vib: kind==='addvib'?{rate:5,cents:25}:undefined, amp:0.2+rnd()*0.2}); t+=d; }
  cases.push({ev,total:t+0.3,opts:bass?{minFrequency:38,maxMidi:67}:{minFrequency:70,maxMidi:88},kind:(bass?'bass-':'gtr-')+(c%3===0?'ks':kind)}); }
const miss:any={byKind:{},rep:0,nonrep:0,byDur:{}};
const SR=44100;
cases.forEach((c,ci)=>{ const x=render(SR,c.ev,c.total,0,ci+1); const out=transcribe(x,SR,c.opts); const used=new Set<number>();
  c.ev.forEach((e:Ev,i:number)=>{ const j=out.notes.findIndex((n:any,k:number)=>!used.has(k)&&n.midi===e.m&&Math.abs(n.timestamp-e.t)<=0.15); if(j>=0){used.add(j);return;}
    miss.byKind[c.kind]=(miss.byKind[c.kind]||0)+1; if(i>0&&c.ev[i-1].m===e.m) miss.rep++; else miss.nonrep++; miss.byDur[e.d]=(miss.byDur[e.d]||0)+1; });
  if (out.chords.length) console.log('case',ci,c.kind,'chords',out.chords.map((h:any)=>h.name+'@'+h.timestamp),'exp',c.ev.map((e:Ev)=>e.m+'@'+e.t.toFixed(2)).join(' '),'got',out.notes.map((n:any)=>n.midi+'@'+n.timestamp).join(' '));
});
console.log(JSON.stringify(miss));
