// Rodada 5: todas as rotas de escrita da demo contra o teto de bytes
import fs from 'node:fs';
import { Client } from '/home/claude/redteam_d011/scripts/lib.mjs';
const DB=process.env.DB; const size=()=>(fs.statSync(DB).size/1e6).toFixed(2)+' MB';
const demoBytes=()=>{ const st=JSON.parse(fs.readFileSync(DB,'utf8')); const m=a=>(a||[]).filter(x=>x.userId==='usr_demo_qa'); return (Buffer.byteLength(JSON.stringify([m(st.songs),m(st.tablatures),m(st.setlists),m(st.practiceSessions),m(st.idempotencyRecords)]))/1e6).toFixed(2)+' MB'; };
const d=new Client(); let r=await d.login('demo@ontabs.local','1234'); console.log('login', r.status, 'db', size(), 'demo', demoBytes());
const big=n=>'x'.repeat(n); const one=[{timestamp:0,stringNumber:1,fret:0,duration:1}];
const pad={ lyrics:[big(990000)], chords:Array.from({length:6000},(_, i)=>({name:'C',timestamp:i,duration:1,pad:big(100)})), rhythm:{p:big(990000)}, measures:[big(990000)] };
const tally=async(label,n,fn)=>{ const c={}; const t0=Date.now(); for(let i=0;i<n;i++){ const x=await fn(i); c[x.status]=(c[x.status]||0)+1; } console.log(label, JSON.stringify(c), 'db', size(), 'demo', demoBytes(), (Date.now()-t0)+' ms'); };
// 1. tabs novas com ~4 MB
await tally('45 tabs novas ~4 MB', 45, i=>d.req('POST','/api/tabs',{id:`tab_pad_${i}`,songId:'song_demo_riff_pentatonica_em',title:'pad',instrument:'guitar',notes:one,...pad}));
// 2. sobrescrever exemplos
await tally('sobrescreve 3 exemplos ~4 MB', 3, i=>{ const id=['tab_demo_progressao_c_g_am_f','tab_demo_riff_pentatonica_em','tab_demo_arpejo_c_am'][i]; return d.req('POST','/api/tabs',{id,songId:id.replace('tab_','song_'),title:'pad',instrument:'guitar',notes:one,...pad}); });
// 3. tabs ~0,9 MB (abaixo de 1 MB por campo, só lyrics)
await tally('40 tabs ~0,99 MB', 40, i=>d.req('POST','/api/tabs',{id:`tab_mid_${i}`,songId:'song_demo_riff_pentatonica_em',title:'m',instrument:'guitar',notes:one,lyrics:[big(990000)]}));
// 4. repertórios: criar/editar com descrição grande
await tally('setlists criar', 12, i=>d.req('POST','/api/setlists',{name:'s'+i,description:big(250),items:[]}));
const sl=(await d.req('GET','/api/setlists')).json; const ids=(sl.items||sl.setlists||sl).map(s=>s.id);
await tally('setlists PUT descrição 1 MB', ids.length, i=>d.req('PUT','/api/setlists/'+ids[i],{name:'x',description:big(1000000),items:[]}));
// 5. prática com corpo grande
await tally('practice x50 corpo grande', 50, i=>d.req('POST','/api/practice',{songId:'song_demo_riff_pentatonica_em',score:1,accuracy:50,maxCombo:1,junk:big(200000)}));
// 6. conversão com 5000 notas + idempotência
const notes=Array.from({length:5000},(_, i)=>({timestamp:i*0.05,midi:40+(i%30),duration:0.05,clarity:0.9}));
await tally('convert 5000 notas c/ chave', 10, i=>d.req('POST','/api/music/convert',{title:'c'+i,instrument:'guitar',notes,durationSeconds:600},{'idempotency-key':'k'+Date.now()+i}));
console.log('FINAL db', size(), 'demo', demoBytes());
