import fs from 'node:fs';
import { Client } from '/home/claude/redteam_d011/scripts/lib.mjs';
const DB=process.env.DB; const size=()=>(fs.statSync(DB).size/1e6).toFixed(1)+' MB';
const d=new Client(); await d.login('demo@ontabs.local','1234');
const big=(n)=>'x'.repeat(n);
const pad={ lyrics:[big(990000)], chords:Array.from({length:6000},(_, i)=>({name:'C',timestamp:i,duration:1,pad:big(100)})), rhythm:{p:big(990000)}, measures:[big(990000)] };
let r=await d.req('POST','/api/tabs',{id:'tab_pad_probe',songId:'song_demo_riff_pentatonica_em',title:'pad',instrument:'guitar',notes:[{timestamp:0,stringNumber:1,fret:0,duration:1}],...pad}); console.log('probe', r.status, r.text.slice(0,120));
const codes={}; const t0=Date.now();
for (let i=0;i<45;i++){ r=await d.req('POST','/api/tabs',{id:`tab_pad_${i}`,songId:'song_demo_riff_pentatonica_em',title:'pad',instrument:'guitar',notes:[{timestamp:0,stringNumber:1,fret:0,duration:1}],...pad}); codes[r.status]=(codes[r.status]||0)+1; if(r.status>=400&&!codes.msg) codes.msg=r.text.slice(0,100); }
console.log('45 tabs ~4 MB cada', JSON.stringify(codes), 'db', size(), (Date.now()-t0)+' ms');
// sobrescrever exemplos (não conta no teto de tabs)
for (const id of ['tab_demo_progressao_c_g_am_f','tab_demo_riff_pentatonica_em']) { const sid=id.replace('tab_','song_'); r=await d.req('POST','/api/tabs',{id,songId:sid,title:'pad',instrument:'guitar',notes:[{timestamp:0,stringNumber:1,fret:0,duration:1}],...pad}); console.log('sobrescreve', id, r.status); }
console.log('db final', size());
