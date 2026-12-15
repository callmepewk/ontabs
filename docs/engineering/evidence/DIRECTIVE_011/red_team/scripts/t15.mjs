import fs from 'node:fs';
import { Client } from '/home/claude/redteam_d011/scripts/lib.mjs';
const DB=process.env.DB;
const d=new Client(); await d.login('demo@ontabs.local','1234');
const notes=Array.from({length:5000},(_, i)=>({timestamp:i*0.05,midi:40+(i%30),duration:0.05,clarity:0.9}));
for (let i=0;i<10;i++){ const r=await d.req('POST','/api/music/convert',{title:'idem'+i,instrument:'guitar',notes,durationSeconds:600},{'idempotency-key':'k-'+Date.now()+'-'+i});
  if (r.status!==200){ console.log(i, r.status, r.json?.reasonCode); continue; }
  const del=await d.req('DELETE','/api/songs/'+r.json.song.id);
  const st=JSON.parse(fs.readFileSync(DB,'utf8')); const demoNotes=st.tablatures.filter(t=>t.userId==='usr_demo_qa').reduce((n,t)=>n+t.notes.length,0);
  const idem=(st.idempotencyRecords||[]).filter(x=>x.userId==='usr_demo_qa'); const bytes=JSON.stringify(idem).length;
  console.log(i, 'convert 200, delete', del.status, '| notas em tabs da demo', demoNotes, '| registros de idempotência da demo', idem.length, (bytes/1e6).toFixed(2)+' MB', '| arquivo', (fs.statSync(DB).size/1e6).toFixed(1)+' MB');
}
