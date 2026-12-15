// Arpejos deixados soando (let ring), 12 tonalidades, aditivo e KS, 3 taxas
import { transcribe } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
import { transcribe as tF } from '/tmp/redteam3-f400/src/engine/noteSegmentation.ts';
import { segmentNotes } from '/tmp/redteam2-old/src/engine/noteSegmentation.ts';
import { render, Ev } from './synth.mts';
for (const [name,fn] of [['ceeb1f2',transcribe],['f400ea1',tF],['c466164',(x:any,sr:number,o:any)=>({notes:segmentNotes(x,sr,o),chords:[]})]] as const) for (const SR of [22050,44100,48000]) {
  let ok=0, inv=0, tot=0, chordsOut=0; const bad:string[]=[];
  for (let root=40; root<52; root++) for (const ks of [false,true]) { const ms=[root, root+4, root+7, root+12];
    const ev:Ev[]=ms.map((m,i)=>({m,t:0.1+i*0.4,d:2.2-i*0.4,decay:0.8,ks,amp:0.15}));
    const out=(fn as any)(render(SR,ev,2.4,0,root),SR,{minFrequency:70,maxMidi:88}); tot++;
    const got=out.notes.map((n:any)=>n.midi); const wrong=got.filter((m:number)=>!ms.includes(m)).length; inv+=wrong; chordsOut+=out.chords.length;
    if (JSON.stringify(got)===JSON.stringify(ms) && !out.chords.length) ok++; else if (bad.length<4) bad.push(`${ks?'ks':'add'} ${ms.join(',')} -> ${got.join(',')} ch[${out.chords.map((c:any)=>c.name).join(',')}]`);
  }
  console.log(name, SR, `ok ${ok}/${tot} notasInventadas ${inv} acordes ${chordsOut}`, bad.join(' | '));
}
