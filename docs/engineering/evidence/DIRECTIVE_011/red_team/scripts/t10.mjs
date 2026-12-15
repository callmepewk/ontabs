import { Client, B } from '/home/claude/redteam_d011/scripts/lib.mjs';
const N = (k,i)=>({timestamp:i*0.01,stringNumber:1,fret:i%12,duration:0.01});
const d=new Client(); let r=await d.login('demo@ontabs.local','1234'); console.log('demo login', r.status);
// 1. teto de tabs da demo em música própria
let codes={}; for (let i=0;i<50;i++){ r=await d.req('POST','/api/tabs',{id:`tab_cap_${Date.now()}_${i}`,songId:'song_demo_riff_pentatonica_em',title:'c',instrument:'guitar',notes:[N(0,0)]}); codes[r.status]=(codes[r.status]||0)+1; if(r.status!==200&&!codes.msg) codes.msg=r.text.slice(0,110);} console.log('demo tabs on own song x50', codes);
// 2. notas por tab
r=await d.req('POST','/api/tabs',{id:'tab_demo_riff_pentatonica_em',songId:'song_demo_riff_pentatonica_em',title:'big',instrument:'guitar',notes:Array.from({length:20000},(_, i)=>N(0,i))}); console.log('demo 20k notes on existing sample tab', r.status, r.text.slice(0,100));
r=await d.req('POST','/api/tabs',{id:'tab_demo_riff_pentatonica_em',songId:'song_demo_riff_pentatonica_em',title:'Riff (vandalizado)',instrument:'guitar',notes:Array.from({length:5000},(_, i)=>N(0,i))}); console.log('demo overwrites sample tab with 5000 junk notes', r.status);
// 3. paralelo: corrida no teto de tabs? (já no teto) -> apaga 5 e tenta 20 em paralelo
const list = await d.req('GET','/api/songs?pageSize=100');
// 4. setlists / practice
codes={}; for (let i=0;i<5;i++){ r=await d.req('POST','/api/setlists',{name:'s'+i,items:[]}); codes[r.status]=(codes[r.status]||0)+1;} console.log('demo setlists more x5', codes);
// setlist com itens enormes (PUT) — teto por itens?
const sl=(await d.req('GET','/api/setlists')).json; const sid=(sl.items||sl.setlists||sl)[0]?.id; 
r=await d.req('PUT','/api/setlists/'+sid,{name:'big',items:Array.from({length:20000},(_, i)=>({songId:'song_demo_riff_pentatonica_em',order:i}))}); console.log('demo PUT setlist 20k items', r.status, r.text.slice(0,120));
r=await d.req('PUT','/api/setlists/'+sid,{name:'x'.repeat(200000),description:'y'.repeat(2_000_000),items:[]}); console.log('demo PUT setlist 2MB description', r.status, r.text.slice(0,120));
// 5. logout-all
r=await d.req('POST','/api/auth/logout-all',{}); console.log('demo logout-all', r.status);
// 6. usuário normal: ids reservados, import sem songId, salvar existente, forjar analysis
const u=new Client(); await u.register(`rt2_${Date.now()}@example.com`,'Senha!Forte123');
for (const id of ['tab_demo_novo','tab_demo_canon_rock','TAB_DEMO_x','tab_demox']) { r=await u.req('POST','/api/tabs',{id,title:'x',instrument:'guitar',notes:[N(0,0)]}); console.log('user tab id', id, r.status, r.text.slice(0,90)); }
r=await u.req('POST','/api/tabs',{id:`tab_u_${Date.now()}`,songId:'song_demo_riff_pentatonica_em',title:'x',instrument:'guitar',notes:[N(0,0)]}); console.log('user tab -> demo song', r.status, r.text.slice(0,90));
const tid=`tab_imp_${Date.now()}`;
r=await u.req('POST','/api/tabs',{id:tid,title:'import',instrument:'guitar',notes:[N(0,0)],analysis:{method:'FORGED',polyphonicSegments:999,chordsFromAudio:5,bpmEstimated:true,keyEstimated:true}}); console.log('user import w/o songId + forged analysis', r.status, 'songId', r.json?.songId ?? r.json?.tab?.songId);
r=await u.req('GET','/api/tabs/'+tid); const t=r.json.tab||r.json; console.log('  stored analysis:', JSON.stringify(t.analysis), 'songId', t.songId);
r=await u.req('POST','/api/tabs',{...t, title:'import editado'}); console.log('user re-save existing tab', r.status);
// conversão real -> tab com analysis; tentar forjar na edição
const conv=await u.req('POST','/api/music/convert',{title:'c1',instrument:'guitar',notes:[{timestamp:0,midi:60,duration:0.5,clarity:0.9}],durationSeconds:1,polyphonicSegments:3,audioChords:[{name:'C',timestamp:0,duration:1,confidence:0.8}]});
console.log('convert (client-supplied poly/chords)', conv.status, JSON.stringify(conv.json?.tab?.analysis), JSON.stringify(conv.json?.tab?.chords?.map(c=>c.name+':'+c.source)));
const ct=conv.json.tab; r=await u.req('POST','/api/tabs',{...ct, analysis:{method:'X',polyphonicSegments:0,chordsFromAudio:0,bpmEstimated:true,keyEstimated:true}}); r=await u.req('GET','/api/tabs/'+ct.id); console.log('  after forged re-save analysis:', JSON.stringify((r.json.tab||r.json).analysis));
// 7. audioChords injeção/tamanho
const bad=[{name:'<img src=x onerror=alert(1)>',timestamp:0,duration:1},{name:'C'.repeat(50),timestamp:0,duration:1},{name:'H',timestamp:0,duration:1},{name:'C',timestamp:-1,duration:1},{name:'C',timestamp:0,duration:1e9},{name:'Am',timestamp:'1',duration:'2',confidence:99},{name:'G\u0000',timestamp:1,duration:1},{name:' D ',timestamp:2,duration:1},{name:'E/G#',timestamp:3,duration:1},{name:{toString:1},timestamp:0,duration:1}];
r=await u.req('POST','/api/music/convert',{title:'inj',instrument:'guitar',notes:[],audioChords:bad,durationSeconds:5}); console.log('convert audioChords injection', r.status, JSON.stringify(r.json?.tab?.chords?.map(c=>[c.name,c.timestamp,c.duration,c.confidence])), 'notes', r.json?.tab?.notes?.length);
r=await u.req('POST','/api/music/convert',{title:'many',instrument:'guitar',notes:[],audioChords:Array.from({length:200000},(_, i)=>({name:'C',timestamp:i%600,duration:0.5})),durationSeconds:600,polyphonicSegments:'1e9'}); console.log('convert 200k audioChords', r.status, 'chords stored', r.json?.tab?.chords?.length, 'poly', r.json?.tab?.analysis?.polyphonicSegments, r.text.slice(0,100));
// 8. 422 e cota
const me1=(await u.req('GET','/api/auth/me')).json?.user; 
r=await u.req('POST','/api/music/convert',{title:'empty',instrument:'guitar',notes:[],audioChords:[],durationSeconds:2,mediaBase64:Buffer.from('RIFF....WAVEfmt ').toString('base64'),mediaFilename:'a.wav'}); console.log('convert empty notes + junk media', r.status, r.text.slice(0,120));
const wav=(await import('node:fs')).readFileSync('/tmp/redteam2-browser/fast_run_16ths.wav');
const songsBefore=(await u.req('GET','/api/songs?pageSize=100')).json.total;
r=await u.req('POST','/api/music/convert',{title:'empty',instrument:'guitar',notes:[],audioChords:[],durationSeconds:2,mediaBase64:wav.toString('base64'),mediaFilename:'a.wav'}); console.log('convert empty notes + real wav', r.status, r.json?.reasonCode);
const me2=(await u.req('GET','/api/auth/me')).json?.user; const songsAfter=(await u.req('GET','/api/songs?pageSize=100')).json.total;
console.log('  analyses before/after', JSON.stringify(me1?.analysesUsed ?? me1?.analysesCount ?? me1?.usage), JSON.stringify(me2?.analysesUsed ?? me2?.analysesCount ?? me2?.usage), 'songs', songsBefore, songsAfter);
// demo: 12x 422 não consome limite/h; depois uma conversão válida ainda passa?
const d2=new Client(); await d2.login('demo@ontabs.local','1234');
codes={}; for (let i=0;i<12;i++){ r=await d2.req('POST','/api/music/convert',{title:'e',instrument:'guitar',notes:[],durationSeconds:1,mediaBase64:wav.toString('base64'),mediaFilename:'a.wav'}); codes[r.status]=(codes[r.status]||0)+1;} console.log('demo 12x empty', codes);
// 9. notas fora da extensão do instrumento -> tab vazia "pronta"?
r=await u.req('POST','/api/music/convert',{title:'out of range',instrument:'guitar',notes:[{timestamp:0,midi:38,duration:1,clarity:0.9}],durationSeconds:2}); console.log('convert only midi 38 on guitar', r.status, 'tab notes', r.json?.tab?.notes?.length, 'song', r.json?.song?.id);
r=await u.req('POST','/api/music/convert',{title:'out of range',instrument:'bass',notes:[{timestamp:0,midi:90,duration:1,clarity:0.9}],durationSeconds:2}); console.log('convert only midi 90 on bass', r.status, 'tab notes', r.json?.tab?.notes?.length);
// 10. entitlement anônimo
r=await fetch(B+'/api/entitlement/status'); console.log('anon entitlement', r.status, await r.text());
