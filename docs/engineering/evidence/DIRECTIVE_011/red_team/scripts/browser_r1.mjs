import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/home/claude/redteam/package.json');
const { chromium } = require('playwright');
const BASE = process.env.B || 'http://127.0.0.1:3391';
const OUT='/tmp/redteam2-browser/r1'; fs.mkdirSync(OUT,{recursive:true});
function wav(path, events, total, SR=22050){ const n=Math.round(total*SR); const pcm=Buffer.alloc(n*2); const x=new Float32Array(n);
  for (const e of events){ const fr=440*2**((e.m-69)/12); const s=Math.round(e.t*SR); for(let i=0;i<e.d*SR && s+i<n;i++){const t=i/SR; const env=Math.min(1,i/60)*Math.exp(-t*(e.decay??1.2)); let v=0; (e.h??[1,0.5,0.3,0.2]).forEach((a,k)=>v+=a*Math.sin(2*Math.PI*fr*(k+1)*t)); x[s+i]+=0.35*env*v;} }
  for(let i=0;i<n;i++) pcm.writeInt16LE(Math.max(-32767,Math.min(32767,Math.round(x[i]*32767))), i*2);
  const h=Buffer.alloc(44); h.write('RIFF',0); h.writeUInt32LE(36+pcm.length,4); h.write('WAVEfmt ',8); h.writeUInt32LE(16,16); h.writeUInt16LE(1,20); h.writeUInt16LE(1,22); h.writeUInt32LE(SR,24); h.writeUInt32LE(SR*2,28); h.writeUInt16LE(2,32); h.writeUInt16LE(16,34); h.write('data',36); h.writeUInt32LE(pcm.length,40);
  fs.writeFileSync(path, Buffer.concat([h,pcm])); return path; }
const files = {
  bass_E1_A1: wav(`${OUT}/bass_E1_A1.wav`, [{m:28,t:0.1,d:1.5},{m:33,t:1.8,d:1.5}], 3.6),
  guitar_sustained_A3: wav(`${OUT}/guitar_sustained_A3.wav`, [{m:57,t:0.1,d:3,decay:0.6}], 3.4),
  guitar_repeated_E4x4: wav(`${OUT}/guitar_repeated_E4.wav`, [0,1,2,3].map(i=>({m:64,t:0.1+i*0.4,d:0.38,decay:3})), 1.9),
  silence: wav(`${OUT}/silence.wav`, [], 2),
};
const browser = await chromium.launch({ executablePath:'/usr/bin/google-chrome', headless:true });
const ctx = await browser.newContext();
const page = await ctx.newPage();
const errors=[]; page.on('pageerror',e=>errors.push(e.message));
// --- anonymous path variants
for (const p of ['/Library','//library','/%6Cibrary','/library%20','/library.','/index.html','/LIBRARY','/Converter','/TAB/tab_demo_progressao_c_g_am_f']) {
  await page.goto(BASE+p,{waitUntil:'networkidle'}).catch(e=>null); await page.waitForTimeout(500);
  const txt = (await page.locator('body').innerText().catch(()=>'')).slice(0,80).replace(/\s+/g,' ');
  console.log('anon', p, '→', page.url().replace(BASE,''), '|', txt);
}
// --- open redirect
await page.goto(BASE+'/login',{waitUntil:'networkidle'});
await page.click('[data-testid=fill-demo-account]'); await page.click('button[type=submit]'); await page.waitForTimeout(2000);
console.log('logged in at', page.url().replace(BASE,''));
for (const n of ['//evil.com','/\\evil.com','https://evil.com','javascript:alert(1)','%2F%2Fevil.com','/%2F%2Fevil.com','/\tevil.com', '\\\\evil.com']) {
  await page.goto(BASE+'/login?next='+encodeURIComponent(n),{waitUntil:'networkidle'}).catch(()=>{}); await page.waitForTimeout(800);
  console.log('next', JSON.stringify(n), '→', page.url());
}
// --- conversions
async function convert(label, file, instrument){
  await page.goto(BASE+'/converter',{waitUntil:'networkidle'});
  if (instrument) await page.click(`button:has-text("${instrument}")`);
  await page.setInputFiles('input[type=file]', file);
  try { await page.waitForURL(/\/tab\//,{timeout:40000}); } catch { const t=(await page.locator('body').innerText()).slice(0,400).replace(/\s+/g,' '); console.log('CONV', label, 'no tab; page text:', t); await page.screenshot({path:`${OUT}/${label}.png`}); return; }
  const id = decodeURIComponent(page.url().split('/tab/')[1]);
  const r = await page.evaluate(async (id)=>{ const r=await fetch('/api/tabs/'+encodeURIComponent(id)); return r.json(); }, id);
  const tab = r.tab||r;
  console.log('CONV', label, 'instrument', tab.instrument, 'tuning', tab.tuning?.join(' '), 'bpm', tab.bpm, 'notes', tab.notes.length, JSON.stringify(tab.notes.map(n=>[n.timestamp,n.stringNumber,n.fret,n.duration])), 'chords', JSON.stringify((tab.chords||[]).map(c=>c.name)));
  const song = await page.evaluate(async (sid)=>{ const r=await fetch('/api/songs/'+sid); return r.json(); }, tab.songId);
  console.log('   song key', song.song?.songKey, 'bpm', song.song?.bpm, 'duration', song.song?.durationSeconds);
  await page.screenshot({path:`${OUT}/${label}.png`});
  const sr = await page.evaluate(()=>new AudioContext().sampleRate); console.log('   AudioContext sampleRate', sr);
}
await convert('bass_E1_A1', files.bass_E1_A1, 'Baixo');
await convert('guitar_sustained_A3', files.guitar_sustained_A3);
await convert('guitar_repeated_E4x4', files.guitar_repeated_E4x4);
await convert('silence', files.silence);
console.log('page errors', errors);
await browser.close();
