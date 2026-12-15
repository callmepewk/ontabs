import { Client } from './lib.mjs';
const d = new Client('demo');
let r = await d.login('demo@ontabs.local','1234'); console.log('demo login', r.status);
// 1) tabs with fake songId bypass song cap
let ok=0, codes={};
for (let i=0;i<30;i++){ r = await d.req('POST','/api/tabs',{id:`tab_rt_${Date.now()}_${i}`, songId:`song_nonexistent_${i}`, title:'x', instrument:'guitar', notes:[{timestamp:0,stringNumber:1,fret:0,duration:1}]}); codes[r.status]=(codes[r.status]||0)+1; }
console.log('tabs with fake songId x30', codes);
// 2) tabs without songId -> creates song, cap 20
codes={};
for (let i=0;i<25;i++){ r = await d.req('POST','/api/tabs',{id:`tab_rt2_${Date.now()}_${i}`, title:'cap'+i, instrument:'guitar', notes:[{timestamp:0,stringNumber:1,fret:0,duration:1}]}); codes[r.status]=(codes[r.status]||0)+1; if(r.status!==200 && !codes.msg) codes.msg=r.text.slice(0,120);}
console.log('tabs no songId x25', codes);
r = await d.req('GET','/api/songs?pageSize=100'); console.log('songs total', r.json?.total ?? r.json?.items?.length);
// 3) setlists & practice unbounded?
codes={}; for (let i=0;i<40;i++){ r = await d.req('POST','/api/setlists',{name:'s'+i, items:[]}); codes[r.status]=(codes[r.status]||0)+1;} console.log('setlists x40', codes);
codes={}; for (let i=0;i<40;i++){ r = await d.req('POST','/api/practice',{songId:'song_demo_riff_pentatonica_em', score:1, accuracy:50, maxCombo:1}); codes[r.status]=(codes[r.status]||0)+1;} console.log('practice x40', codes);
// size of a big tab
const big = Array.from({length:20000},(_, i)=>({timestamp:i*0.01,stringNumber:1,fret:i%20,duration:0.01}));
r = await d.req('POST','/api/tabs',{id:`tab_rt_big_${Date.now()}`, songId:'song_nonexist_big', title:'big', instrument:'guitar', notes:big}); console.log('big tab (20k notes)', r.status, r.text.slice(0,100));
