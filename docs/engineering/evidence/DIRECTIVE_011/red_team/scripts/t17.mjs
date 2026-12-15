import fs from 'node:fs';
import { Client } from '/home/claude/redteam_d011/scripts/lib.mjs';
const DB=process.env.DB;
const demoBytes=()=>{ const st=JSON.parse(fs.readFileSync(DB,'utf8')); const m=a=>(a||[]).filter(x=>x.userId==='usr_demo_qa'); return Buffer.byteLength(JSON.stringify([m(st.songs),m(st.tablatures),m(st.setlists),m(st.practiceSessions),m(st.idempotencyRecords)])); };
const big=n=>'x'.repeat(n); const one=[{timestamp:0,stringNumber:1,fret:0,duration:1}];
// paralelo: 4 clientes (sessões diferentes) × 10 tabs ~1,9 MB ao mesmo tempo
const cs=await Promise.all([0,1,2,3].map(async()=>{ const c=new Client(); await c.login('demo@ontabs.local','1234'); return c; }));
const rs=await Promise.all(cs.flatMap((c,k)=>Array.from({length:10},(_, i)=>c.req('POST','/api/tabs',{id:`tab_par_${k}_${i}`,songId:'song_demo_riff_pentatonica_em',title:'p',instrument:'guitar',notes:one,lyrics:[big(950000)],measures:[big(950000)]}))));
const c={}; rs.forEach(x=>c[x.status]=(c[x.status]||0)+1); console.log('40 tabs ~1,9 MB em paralelo', JSON.stringify(c), 'demo bytes', (demoBytes()/1e6).toFixed(2), 'MB (teto 6,29 MB)');
// idempotência com usuário comum
const u=new Client(); await u.register(`rt5_${Date.now()}@example.com`,'Senha!Forte123');
const body=(i)=>({title:'i'+i,instrument:'guitar',notes:[{timestamp:0,midi:60,duration:0.5,clarity:0.9}],durationSeconds:1});
const keys=[]; let ok=0, other={};
for (let i=0;i<55;i++){ const k='idem-'+Date.now()+'-'+i; keys.push(k); const r=await u.req('POST','/api/music/convert',body(i),{'idempotency-key':k}); if(r.status===200) ok++; else other[r.status]=(other[r.status]||0)+1; }
const st=JSON.parse(fs.readFileSync(DB,'utf8')); const me=(await u.req('GET','/api/auth/me')).json.user.id;
console.log('usuário comum 55 conversões com chave:', ok, '200', JSON.stringify(other), '| registros guardados', st.idempotencyRecords.filter(x=>x.userId===me).length);
let r=await u.req('POST','/api/music/convert',body(54),{'idempotency-key':keys[54]}); console.log('replay da última (mesmo corpo)', r.status, r.headers.get('idempotent-replayed'));
r=await u.req('POST','/api/music/convert',body(99),{'idempotency-key':keys[54]}); console.log('mesma chave, corpo diferente', r.status);
r=await u.req('POST','/api/music/convert',body(0),{'idempotency-key':keys[0]}); console.log('replay da 1.ª (despejada pelo teto de 50)', r.status, r.headers.get('idempotent-replayed'));
