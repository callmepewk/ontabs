import { Client } from './lib.mjs';
const codes={}; let first429=null;
for (let i=0;i<35;i++){ const c=new Client(); const r=await c.login('demo@ontabs.local','1234'); codes[r.status]=(codes[r.status]||0)+1; if(r.status===429&&first429===null) first429=i;}
console.log('demo logins x35', codes, 'first429 at', first429);
// wrong password attempts on demo — brute force irrelevant (public) but check generic limiter
const c=new Client(); const r=await c.login('DEMO@ONTABS.LOCAL','1234'); console.log('uppercase after limit', r.status);
// non-demo login still ok from same IP?
const u=new Client(); await u.register(`rt_${Date.now()}@example.com`,'Senha!Forte123'); console.log('normal user me', (await u.req('GET','/api/auth/me')).status);
