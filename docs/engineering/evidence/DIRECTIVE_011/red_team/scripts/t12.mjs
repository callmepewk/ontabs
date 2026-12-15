import { Client } from '/home/claude/redteam_d011/scripts/lib.mjs';
const d=new Client(); await d.login('demo@ontabs.local','1234');
const notes=Array.from({length:50000},(_, i)=>({timestamp:i*0.01,midi:40+(i%30),duration:0.01,clarity:0.9}));
for (let i=0;i<14;i++){ const t0=Date.now(); const r=await d.req('POST','/api/music/convert',{title:'p'+i,instrument:'guitar',notes,durationSeconds:600}); console.log(i, r.status, r.json?.reasonCode||'', (Date.now()-t0)+' ms'); }
