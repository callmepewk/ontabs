import fs from 'node:fs';
import { render, Ev } from './synth.mts';
const OUT='/tmp/redteam2-browser'; fs.mkdirSync(OUT,{recursive:true});
function wav(name:string, SR:number, x:Float32Array){ const pcm=Buffer.alloc(x.length*2); for(let i=0;i<x.length;i++) pcm.writeInt16LE(Math.max(-32767,Math.min(32767,Math.round(x[i]*32767))),i*2);
  const h=Buffer.alloc(44); h.write('RIFF',0); h.writeUInt32LE(36+pcm.length,4); h.write('WAVEfmt ',8); h.writeUInt32LE(16,16); h.writeUInt16LE(1,20); h.writeUInt16LE(1,22); h.writeUInt32LE(SR,24); h.writeUInt32LE(SR*2,28); h.writeUInt16LE(2,32); h.writeUInt16LE(16,34); h.write('data',36); h.writeUInt32LE(pcm.length,40);
  fs.writeFileSync(`${OUT}/${name}.wav`, Buffer.concat([h,pcm])); }
const SR=44100;
wav('ks_bass_E1_8ths', SR, render(SR, [0,1,2,3,4,5,6,7].map(i=>({m:28,t:0.1+i*0.25,d:0.25,ks:true})), 2.3, 0, 1));
wav('ks_gtr_riff', SR, render(SR, [40,40,43,45,40,40,50,49].map((m,i)=>({m,t:0.1+i*0.25,d:0.25,ks:true})), 2.3, 0, 1));
wav('repeated_A3_quarters', SR, render(SR, [0,1,2,3].map(i=>({m:57,t:0.1+i*0.5,d:i<3?0.5:0.8,decay:1.5})), 2.3));
wav('open_D_strum', SR, render(SR, [50,57,62,66].map((m,j)=>({m,t:0.1+j*0.012,d:1.8,amp:0.12})), 2.1));
wav('fast_run_16ths', SR, render(SR, [60,62,64,65,67,69,71,72].map((m,i)=>({m,t:0.1+i*0.1,d:0.1,decay:3})), 1.1));
wav('ks_A_then_G_strum', SR, render(SR, [...[45,52,57,61,64].map((m,j)=>({m,t:0.1+j*0.012,d:1.8,ks:true,amp:0.12})), ...[43,47,50,55,59,67].map((m,j)=>({m,t:2.0+j*0.012,d:1.8,ks:true,amp:0.12}))] as Ev[], 4.0, 0, 3));
