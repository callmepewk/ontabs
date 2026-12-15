import { transcribe } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
import { transcribe as tF } from '/tmp/redteam3-f400/src/engine/noteSegmentation.ts';
import { render, Ev } from './synth.mts';
const mins=Number(process.argv[2]||5); const SR=Number(process.argv[3]||44100); const which=process.argv[4]||'new';
let s=7; const rnd=()=>{ s=(s*1103515245+12345)&0x7fffffff; return s/0x7fffffff; };
const ev:Ev[]=[]; let t=0.1; while(t<mins*60-1){ const d=0.15+rnd()*0.4; const sus = rnd()<0.15; ev.push({m:40+Math.floor(rnd()*30),t,d:sus?d*6:d,ks:true,amp:0.2}); t+=sus?d*6:d; }
const x=render(SR,ev,mins*60,0.001,3);
const t0=performance.now(); const r=(which==='new'?transcribe:tF)(x,SR,{minFrequency:70,maxMidi:88}); const ms=performance.now()-t0;
console.log(`${which} ${mins} min @${SR}: ${(ms/1000).toFixed(1)} s, notas ${r.notes.length}/${ev.length}, acordes ${r.chords.length}, heap ${(process.memoryUsage().heapUsed/1e6).toFixed(0)} MB`);
