import { segmentNotes } from '/tmp/redteam2-old/src/engine/noteSegmentation.ts'; const transcribe=(x:any,sr:number,o:any)=>({notes:segmentNotes(x,sr,o),chords:[] as any[],polyphonicSegments:0});
import { render, Ev } from './synth.mts';
const GTR = {minFrequency:70, maxMidi:88}; const BASS={minFrequency:38, maxMidi:67};
const rich=[1,0.9,0.8,0.7,0.6,0.5,0.45,0.4,0.35,0.3,0.25,0.2];
const harmStrong=[0.4,1,0.8,0.6,0.5,0.4,0.3,0.25];
const cases: [string, Ev[], number, any, number|string][] = [
 ['single E2 rich harm', [{m:40,t:0.1,d:2,harm:rich}], 2.3, GTR, 1],
 ['single A2 weak fundamental', [{m:45,t:0.1,d:2,harm:harmStrong}], 2.3, GTR, 1],
 ['single G3 inharm B=4e-4', [{m:55,t:0.1,d:2,harm:rich,B:4e-4}], 2.3, GTR, 1],
 ['single E4 inharm B=1e-3 rich', [{m:64,t:0.1,d:1.5,harm:rich,B:1e-3}], 1.8, GTR, 1],
 ['bass E1 inharm B=2e-3 rich', [{m:28,t:0.1,d:2,harm:rich,B:2e-3}], 2.3, BASS, 1],
 ['bass A1 inharm B=5e-3 rich', [{m:33,t:0.1,d:2,harm:rich,B:5e-3}], 2.3, BASS, 1],
 ['KS E2', [{m:40,t:0.1,d:1.5,ks:true}], 1.8, GTR, 1],
 ['KS A2', [{m:45,t:0.1,d:1.5,ks:true}], 1.8, GTR, 1],
 ['KS D3', [{m:50,t:0.1,d:1.5,ks:true}], 1.8, GTR, 1],
 ['KS G3', [{m:55,t:0.1,d:1.5,ks:true}], 1.8, GTR, 1],
 ['KS B3', [{m:59,t:0.1,d:1.5,ks:true}], 1.8, GTR, 1],
 ['KS E4', [{m:64,t:0.1,d:1.5,ks:true}], 1.8, GTR, 1],
 ['KS bass E1', [{m:28,t:0.1,d:2,ks:true}], 2.3, BASS, 1],
 ['KS bass A1', [{m:33,t:0.1,d:2,ks:true}], 2.3, BASS, 1],
 ['KS melody E3 G3 A3 B3 D4 E4 (0.3s)', [52,55,57,59,62,64].map((m,i)=>({m,t:0.1+i*0.3,d:0.3,ks:true})), 2.2, GTR, 6],
 ['KS bass line E1 G1 A1 B1 (0.4s)', [28,31,33,35].map((m,i)=>({m,t:0.1+i*0.4,d:0.4,ks:true})), 1.9, BASS, 4],
 ['fast run 16ths 125ms C4..C5', [60,62,64,65,67,69,71,72].map((m,i)=>({m,t:0.1+i*0.125,d:0.125,decay:3})), 1.3, GTR, 8],
 ['fast run 16ths 100ms', [60,62,64,65,67,69,71,72].map((m,i)=>({m,t:0.1+i*0.1,d:0.1,decay:3})), 1.1, GTR, 8],
 ['repeated C4 8x 150ms (gap)', [0,1,2,3,4,5,6,7].map(i=>({m:60,t:0.1+i*0.15,d:0.14,decay:3})), 1.5, GTR, 8],
 ['repeated A3 4x 250ms re-picked ringing (no gap, decay1.5)', [0,1,2,3].map(i=>({m:57,t:0.1+i*0.25,d:i<3?0.25:0.8,decay:1.5})), 1.2, GTR, 4],
 ['repeated A3 4x 500ms ringing (decay1.5)', [0,1,2,3].map(i=>({m:57,t:0.1+i*0.5,d:i<3?0.5:0.8,decay:1.5})), 2.3, GTR, 4],
 ['repeated E2 8ths 250ms ringing (decay 1)', [0,1,2,3,4,5,6,7].map(i=>({m:40,t:0.1+i*0.25,d:i<7?0.25:0.6,decay:1})), 2.6, GTR, 8],
 ['KS repeated E2 8x 250ms', [0,1,2,3,4,5,6,7].map(i=>({m:40,t:0.1+i*0.25,d:0.25,ks:true})), 2.3, GTR, 8],
 ['KS repeated A2 4x 400ms', [0,1,2,3].map(i=>({m:45,t:0.1+i*0.4,d:0.4,ks:true})), 1.8, GTR, 4],
 ['vibrato A3 40c 5Hz', [{m:57,t:0.1,d:2.5,decay:0.6,vib:{rate:5,cents:40}}], 2.8, GTR, 1],
 ['vibrato E4 60c 6Hz rich', [{m:64,t:0.1,d:2.5,decay:0.6,harm:rich,vib:{rate:6,cents:60}}], 2.8, GTR, 1],
 ['octave A2+A3', [{m:45,t:0.1,d:2},{m:57,t:0.1,d:2}], 2.3, GTR, 'chord/1 note'],
 ['power chord E5 (E2 B2 E3)', [{m:40,t:0.1,d:2},{m:47,t:0.1,d:2},{m:52,t:0.1,d:2}], 2.3, GTR, 'E5'],
 ['power chord A5 (A2 E3)', [{m:45,t:0.1,d:2},{m:52,t:0.1,d:2}], 2.3, GTR, 'A5'],
 ['double stop G3+B3', [{m:55,t:0.1,d:2},{m:59,t:0.1,d:2}], 2.3, GTR, 'dyad'],
 ['double stop D4+F#4 (sixths)', [{m:62,t:0.1,d:2},{m:66,t:0.1,d:2}], 2.3, GTR, 'dyad'],
 ['loud E3 then quiet G4 (-20dB) while ringing', [{m:52,t:0.1,d:2,amp:0.4,decay:0.5},{m:67,t:0.8,d:1.3,amp:0.04}], 2.3, GTR, 2],
 ['loud E3 then quiet G4 (-14dB) after stop', [{m:52,t:0.1,d:0.6,amp:0.4},{m:67,t:0.8,d:1.0,amp:0.08}], 2.0, GTR, 2],
 ['arpeggio ringing C3 E3 G3 C4 (let ring)', [48,52,55,60].map((m,i)=>({m,t:0.1+i*0.4,d:2.2-i*0.4,decay:0.8})), 2.4, GTR, 4],
 ['KS strum C (C3 E3 G3 C4 E4)', [48,52,55,60,64].map((m,j)=>({m,t:0.1+j*0.015,d:1.8,ks:true,amp:0.15})), 2.0, GTR, 'C'],
 ['strum Am G (additive)', [...[45,52,57,60,64].map((m,j)=>({m,t:0.1+j*0.015,d:1.5,amp:0.12})),...[43,47,50,55,59,67].map((m,j)=>({m,t:1.7+j*0.015,d:1.5,amp:0.12}))], 3.4, GTR, 'Am G'],
];
const SRS = (process.argv[2]||'22050,44100,48000').split(',').map(Number);
for (const [name, ev, total, opts, exp] of cases) {
  const row:string[]=[];
  for (const SR of SRS) { const x=render(SR, ev, total); const r=transcribe(x,SR,opts);
    row.push(`${SR/1000}k: ${r.notes.length}n [${r.notes.map(n=>n.midi).join(',')}] ch[${r.chords.map(c=>c.name).join(',')}] poly=${r.polyphonicSegments}`); }
  console.log(`${name} (esperado ${exp}) :: ${row.join(' | ')}`);
}
