import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/home/claude/redteam/package.json');
const { chromium } = require('playwright');
const BASE = process.env.B || 'http://127.0.0.1:3591';
const OUT='/tmp/redteam2-browser';
const browser = await chromium.launch({ executablePath:'/usr/bin/google-chrome', headless:true });
const page = await (await browser.newContext()).newPage();
const errors=[]; page.on('pageerror',e=>errors.push(e.message));
// anon path variants
for (const p of ['/Library','//library','/%6Cibrary','/library%20','/library.','/LIBRARY','/Converter','/TAB/x','/%256Cibrary','/library%2e','/library%09','/Library/']) {
  const r = await fetch(BASE+p, {redirect:'manual'}); console.log('anon-http', p, r.status, r.headers.get('location'));
}
await page.goto(BASE+'/login',{waitUntil:'networkidle'});
console.log('register', await page.evaluate(async()=>{const r=await fetch('/api/auth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'rt2b_'+Date.now()+'@example.com',password:'Senha!Forte123',name:'rt'})}); return r.status;}));
console.log('logged in at', page.url().replace(BASE,''), 'AudioContext SR', await page.evaluate(()=>new AudioContext().sampleRate));
async function convert(label, instrument){
  await page.goto(BASE+'/converter',{waitUntil:'networkidle'});
  if (instrument) await page.click(`button:has-text("${instrument}")`);
  const before = await page.evaluate(async()=> (await (await fetch('/api/songs?pageSize=100')).json()).total);
  await page.setInputFiles('input[type=file]', `${OUT}/${label}.wav`);
  try { await page.waitForURL(/\/tab\//,{timeout:40000}); } catch { const t=(await page.locator('body').innerText()).slice(0,1600).replace(/\s+/g,' '); const after = await page.evaluate(async()=> (await (await fetch('/api/songs?pageSize=100')).json()).total); console.log('CONV', label, 'sem tab; songs', before, '->', after, '; texto:', t.slice(-500)); await page.screenshot({path:`${OUT}/${label}.png`}); return; }
  const id = decodeURIComponent(page.url().split('/tab/')[1]);
  const r = await page.evaluate(async (id)=>{ const r=await fetch('/api/tabs/'+encodeURIComponent(id)); return r.json(); }, id);
  const tab = r.tab||r;
  const tun = tab.tuning; 
  const sg = await page.evaluate(async (sid)=>{ const r=await fetch('/api/songs/'+sid); return r.json(); }, tab.songId); console.log('   tom:', JSON.stringify(sg.song?.songKey)); console.log('CONV', label, tab.instrument, 'bpm', tab.bpm, 'notes', tab.notes.length, JSON.stringify(tab.notes.map(n=>[n.timestamp,n.stringNumber,n.fret])), 'chords', JSON.stringify((tab.chords||[]).map(c=>c.name+':'+(c.source||''))), 'analysis', JSON.stringify(tab.analysis));
  await page.waitForTimeout(800);
  const txt=(await page.locator('body').innerText()); const i=txt.indexOf('Como esta'); console.log('   aviso:', i>=0? txt.slice(i,i+300).replace(/\s+/g,' '):'(nenhum)');
  await page.screenshot({path:`${OUT}/${label}.png`, fullPage:true});
  await page.evaluate(async (sid)=>{ const c=document.cookie.match(/ontabs_csrf=([^;]+)/)?.[1]; await fetch('/api/songs/'+sid,{method:'DELETE',headers:{'x-csrf-token':c}}); }, tab.songId);
}
await convert('repeated_A3_quarters'); await convert('ks_gtr_riff'); await convert('ks_bass_E1_8ths','Baixo');
console.log('page errors', errors);
await browser.close();
