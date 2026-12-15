import { Client } from './lib.mjs';
const u=new Client(); let r=await u.register(`rt5_${Date.now()}@example.com`,'Senha!Forte123'); console.log('reg', r.status, r.setCookie);
const tok=u.cookies.ontabs_session;
r=await u.req('POST','/api/setlists',{name:'a',items:[]},{'x-csrf-token':''}); console.log('no csrf', r.status);
r=await u.req('POST','/api/setlists',{name:'a',items:[]},{'x-csrf-token':'0'.repeat(64)}); console.log('wrong csrf', r.status);
r=await u.req('POST','/api/setlists',{name:'a',items:[]},{origin:'https://evil.com'}); console.log('evil origin', r.status);
r=await u.req('POST','/api/setlists',{name:'a',items:[]}); console.log('ok csrf', r.status);
r=await u.req('DELETE','/api/setlists/'+r.json?.id,undefined,{'x-csrf-token':''}); console.log('delete no csrf', r.status);
r=await u.req('GET','/api/songs',undefined,{authorization:'Bearer '+tok, cookie:''}); console.log('bearer only', r.status);
r=await u.req('POST','/api/auth/logout',{}); console.log('logout', r.status, r.setCookie);
const old=new Client(); old.cookies.ontabs_session=tok; r=await old.req('GET','/api/songs'); console.log('old token after logout', r.status);
r=await old.req('GET','/library'); console.log('page with old token', r.status, r.headers.get('location'));
// logout without csrf? (state change)
const v=new Client(); await v.register(`rt5b_${Date.now()}@example.com`,'Senha!Forte123'); r=await v.req('POST','/api/auth/logout',{},{'x-csrf-token':''}); console.log('logout no csrf', r.status);
r=await v.req('GET','/library'); console.log('library with session', r.status);
r=await v.req('GET','/Library'); console.log('/Library with session', r.status);
