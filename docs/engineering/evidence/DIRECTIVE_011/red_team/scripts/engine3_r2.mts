import { transcribe } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
import { identifyChordsFromNotes } from '/home/claude/redteam/src/engine/chordsFromNotes.ts';
const SR=44100; const f=(m:number)=>440*2**((m-69)/12);
const x=new Float32Array(SR*5);
const strum=(t0:number, ms:number[])=>ms.forEach((m,j)=>{const s=Math.round((t0+j*0.015)*SR); for(let i=0;i<SR*1.9&&s+i<x.length;i++){const t=i/SR; const env=Math.min(1,i/60)*Math.exp(-t*1.5); let v=0;[1,0.5,0.3,0.2].forEach((a,k)=>v+=a*Math.sin(2*Math.PI*f(m)*(k+1)*t)); x[s+i]+=0.12*env*v;}});
strum(0.1,[48,52,55,60,64]); strum(2.1,[45,52,57,60,64]); // C then Am
const R=transcribe(x,SR,{strategy:'monophonic'}); const ns=R.notes; console.log('audioChords', R.chords.map(c=>c.name+'@'+c.timestamp), 'poly', R.polyphonicSegments);
console.log(ns.length,'notas', ns.map(n=>`${n.timestamp}:${n.midi}`).join(' '));
console.log('acordes', identifyChordsFromNotes(ns.map(n=>({timestamp:n.timestamp,duration:n.duration,midi:n.midi})),[40,45,50,55,59,64],{bpm:120}).map(c=>c.name+'@'+c.timestamp));
