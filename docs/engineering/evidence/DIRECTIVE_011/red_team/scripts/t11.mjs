import { Client } from '/home/claude/redteam_d011/scripts/lib.mjs';
const d=new Client(); await d.login('demo@ontabs.local','1234');
const n=Number(process.argv[2]||20000);
for (const [label,midi] of [['fora da extensão (422)',20],['dentro da extensão',60]]) {
  const notes=Array.from({length:n},(_, i)=>({timestamp:i*0.01,midi: midi===60? 40+(i%30) : midi,duration:0.01,clarity:0.9}));
  const t0=Date.now(); const r=await d.req('POST','/api/music/convert',{title:'perf',instrument:'guitar',notes,durationSeconds:600}); console.log(label, n,'notas →', r.status, r.json?.reasonCode||'', (Date.now()-t0)+' ms');
}
// 10 requisições 422 seguidas: nenhuma consome o limite de 10/h; mede o tempo total
const notes=Array.from({length:n},(_, i)=>({timestamp:i*0.01,midi:20,duration:0.01}));
const t0=Date.now(); const rs=await Promise.all(Array.from({length:10},()=>d.req('POST','/api/music/convert',{title:'p',instrument:'guitar',notes,durationSeconds:600})));
console.log('10x paralelo 422', rs.map(r=>r.status).join(','), (Date.now()-t0)+' ms');
