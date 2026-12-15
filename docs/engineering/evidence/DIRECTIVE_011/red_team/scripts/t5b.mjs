import { Client, B } from './lib.mjs';
const u=new Client(); await u.register(`rt5c_${Date.now()}@example.com`,'Senha!Forte123');
const r = await fetch(B+'/api/songs',{headers:{authorization:'Bearer '+u.cookies.ontabs_session}}); console.log('bearer only', r.status);
