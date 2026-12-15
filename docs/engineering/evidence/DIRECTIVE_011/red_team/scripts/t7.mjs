import { Client } from './lib.mjs';
const d=new Client(); let r=await d.login('demo@ontabs.local','1234'); console.log('login',r.status);
r=await d.req('GET','/api/songs?pageSize=100'); console.log('songs before', r.json?.total);
const notes=[{timestamp:0,midi:60,duration:0.5,clarity:0.9},{timestamp:0.5,midi:64,duration:0.5,clarity:0.9}];
const res=await Promise.all(Array.from({length:14},(_,i)=>d.req('POST','/api/music/convert',{title:'race'+i,instrument:'guitar',notes,durationSeconds:1,bpm:120})));
const c={}; res.forEach(x=>c[x.status]=(c[x.status]||0)+1); console.log('parallel convert x14', c);
const res2=await Promise.all(Array.from({length:25},(_,i)=>d.req('POST','/api/tabs',{id:`tab_race_${Date.now()}_${i}`,title:'r'+i,instrument:'guitar',notes:[{timestamp:0,stringNumber:1,fret:0,duration:1}]})));
const c2={}; res2.forEach(x=>c2[x.status]=(c2[x.status]||0)+1); console.log('parallel tabs(no songId) x25', c2);
r=await d.req('GET','/api/songs?pageSize=100'); console.log('songs after', r.json?.total);
// cleanup: delete created songs that are not samples
for (const s of r.json.items) if (!s.id.startsWith('song_demo_')) await d.req('DELETE','/api/songs/'+s.id);
r=await d.req('GET','/api/songs?pageSize=100'); console.log('songs after cleanup', r.json?.total);
