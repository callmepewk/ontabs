// Rodada 4: o banco ainda cresce sem limite pela conta demo pública?
import fs from 'node:fs';
import { Client, B } from '/home/claude/redteam_d011/scripts/lib.mjs';
const DB = process.env.DB; const size=()=>(fs.statSync(DB).size/1e6).toFixed(1)+' MB';
const d=new Client(); let r=await d.login('demo@ontabs.local','1234'); console.log('login', r.status, 'db', size());
const notes=(k,base=40)=>Array.from({length:k},(_, i)=>({timestamp:i*0.05,midi:base+(i%30),duration:0.05,clarity:0.9}));
const tnotes=(k)=>Array.from({length:k},(_, i)=>({timestamp:i*0.05,stringNumber:1+(i%6),fret:i%12,duration:0.05}));
// 1. conversão: 5001 → 413; paralelo 10× 5000 (teto total 20 000) — corrida?
r=await d.req('POST','/api/music/convert',{title:'big',instrument:'guitar',notes:notes(5001),durationSeconds:600}); console.log('convert 5001', r.status, r.json?.reasonCode);
const par=await Promise.all(Array.from({length:10},(_, i)=>d.req('POST','/api/music/convert',{title:'p'+i,instrument:'guitar',notes:notes(5000),durationSeconds:600})));
const c={}; par.forEach(x=>c[x.status]=(c[x.status]||0)+1); console.log('convert 10x paralelo 5000 notas', JSON.stringify(c));
const total=async()=>{ const st=JSON.parse(fs.readFileSync(DB,'utf8')); return st.tablatures.filter(t=>t.userId==='usr_demo_qa').reduce((n,t)=>n+t.notes.length,0); };
console.log('  notas da demo no banco', await total(), 'db', size());
// 2. tabs: edição de tab existente acima do total; campos não-nota (lyrics/chords/rhythm/measures/sections)
r=await d.req('POST','/api/tabs',{id:'tab_demo_riff_pentatonica_em',songId:'song_demo_riff_pentatonica_em',title:'x',instrument:'guitar',notes:tnotes(5000)}); console.log('edita exemplo com 5000 notas (total já alto)', r.status, r.json?.reasonCode||'');
const big=(n)=>'x'.repeat(n);
const pad={ lyrics: [big(1000*1000)], chords: Array.from({length:6000},(_, i)=>({name:'C', timestamp:i, duration:1, pad:big(100)})), rhythm:{p:big(1000*1000)}, measures:[big(1000*1000)], sections:[{id:'s',name:'A',startTime:0,endTime:1}] };
const codes={}; let t0=Date.now();
for (let i=0;i<45;i++){ r=await d.req('POST','/api/tabs',{id:`tab_pad_${i}`,songId:'song_demo_riff_pentatonica_em',title:'pad',instrument:'guitar',notes:tnotes(1),...pad}); codes[r.status]=(codes[r.status]||0)+1; if(r.status>=400&&!codes.msg) codes.msg=r.text.slice(0,100); }
console.log('45 tabs com ~4 MB de campos não-nota', JSON.stringify(codes), 'db', size(), (Date.now()-t0)+' ms');
// edições repetidas do exemplo com campos grandes (não cria tab nova)
r=await d.req('POST','/api/tabs',{id:'tab_demo_progressao_c_g_am_f',songId:'song_demo_progressao_c_g_am_f',title:'pad',instrument:'guitar',notes:tnotes(1),...pad}); console.log('edita outro exemplo com ~4 MB', r.status, 'db', size());
// 3. idempotência: resposta completa guardada para sempre; apagar a música e repetir com chave nova
const st=JSON.parse(fs.readFileSync(DB,'utf8')); console.log('idempotency records antes', (st.idempotencyRecords||[]).length);
