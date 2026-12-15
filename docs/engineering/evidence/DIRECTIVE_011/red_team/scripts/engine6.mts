import { transcribe } from '/home/claude/redteam/src/engine/noteSegmentation.ts';
import { segmentNotes } from '/tmp/redteam2-old/src/engine/noteSegmentation.ts';
import { render } from './synth.mts';
// notas repetidas (mesma corda re-palhetada), timbre Karplus-Strong e aditivo; 8 notas
let tot={new:{ok:0,cnt:0,inv:0},old:{ok:0,cnt:0,inv:0}};
for (const SR of [22050,44100,48000]) for (const m of [28,33,40,45,50,55,59,64]) for (const iv of [0.25,0.5]) for (const kind of ['ks','add']) for (const seed of [1,2,3]) {
  if (kind==='add' && seed>1) continue;
  const bass = m<40; const opts = bass?{minFrequency:38,maxMidi:67}:{minFrequency:70,maxMidi:88};
  const ev=[0,1,2,3,4,5,6,7].map(i=>({m,t:0.1+i*iv,d:iv,ks:kind==='ks',decay:1.5}));
  const x=render(SR,ev,0.3+8*iv,0,seed);
  for (const [k,ns] of [['new',transcribe(x,SR,opts).notes],['old',segmentNotes(x,SR,opts)]] as const) {
    const t=(tot as any)[k]; t.cnt++; const right=ns.filter(n=>n.midi===m).length; const wrong=ns.length-right;
    if (right===8 && wrong===0) t.ok++; if (wrong>0) t.inv++;
  }
}
console.log('casos (8 notas repetidas):', JSON.stringify(tot));
