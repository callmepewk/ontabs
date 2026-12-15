import { Client, B } from '/home/claude/redteam_d011/scripts/lib.mjs';
const u=new Client(); let t0=Date.now(); await u.register(`rt3_${Date.now()}@example.com`,'Senha!Forte123'); const reg=Date.now()-t0;
const ts=[]; for (let i=0;i<5;i++){ t0=Date.now(); const r=await u.req('POST','/api/setlists',{name:'s'+i,items:[]}); ts.push(Date.now()-t0); }
t0=Date.now(); await u.req('GET','/api/songs'); const get=Date.now()-t0;
console.log(B, 'register', reg, 'ms; 5 escritas (setlist):', ts.join(','), 'ms; leitura', get, 'ms');
