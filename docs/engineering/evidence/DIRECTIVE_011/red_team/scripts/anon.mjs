import { createRequire } from 'node:module';
const require = createRequire('/home/claude/redteam/package.json');
const { chromium } = require('playwright');
const BASE='http://127.0.0.1:3391';
const b = await chromium.launch({ executablePath:'/usr/bin/google-chrome', headless:true }); const p = await (await b.newContext()).newPage();
for (const path of ['/%256Cibrary','/library%E2%80%8B','/library%00','/library;x','/%EF%BD%8Cibrary','/library%2F..%2F','/', '/login','/register','/planos','/favicon.svg','/assets/','/playground','/tabs','/apps']) {
  const r = await fetch(BASE+path,{redirect:'manual'});
  await p.goto(BASE+path,{waitUntil:'networkidle'}).catch(()=>{}); await p.waitForTimeout(400);
  const txt=(await p.locator('main, h1, h2').allInnerTexts().catch(()=>[])).join(' / ').replace(/\s+/g,' ').slice(0,90);
  console.log(path, 'http', r.status, '→', p.url().replace(BASE,''), '|', txt);
}
await b.close();
