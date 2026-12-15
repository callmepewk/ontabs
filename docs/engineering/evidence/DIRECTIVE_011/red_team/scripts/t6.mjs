import { Client } from './lib.mjs';
const c=new Client(); let r=await c.login('demo@ontabs.local','1234'); console.log('login with public demo pw on real account', r.status, r.text.slice(0,100));
r=await c.login('demo@ontabs.local','RealPass!2026'); console.log('real login', r.status);
r=await c.req('GET','/api/auth/me'); console.log('me', r.json?.user?.id, r.json?.user?.role);
r=await c.req('POST','/api/account/delete',{confirm:'EXCLUIR MINHA CONTA',password:'RealPass!2026'}); console.log('real user delete own account', r.status, r.text.slice(0,140));
r=await c.req('POST','/api/plans/select',{planCode:'free'}); console.log('real user plan', r.status);
r=await c.req('POST','/api/auth/email/request-verification',{}); console.log('real user verify', r.status);
