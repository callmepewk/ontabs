export const B = process.env.B || 'http://127.0.0.1:3290';
export class Client {
  constructor(name){ this.name=name; this.cookies={}; }
  get csrf(){ return this.cookies.ontabs_csrf; }
  async req(method, path, body, extraHeaders={}) {
    const h = { ...extraHeaders };
    const ck = Object.entries(this.cookies).map(([k,v])=>`${k}=${v}`).join('; ');
    if (ck) h.cookie = ck;
    if (this.csrf && !('x-csrf-token' in h)) h['x-csrf-token'] = this.csrf;
    let payload;
    if (body !== undefined) { h['content-type']='application/json'; payload = JSON.stringify(body); }
    const r = await fetch(B+path, { method, headers: h, body: payload, redirect: 'manual' });
    for (const sc of r.headers.getSetCookie?.() || []) {
      const [kv] = sc.split(';'); const i = kv.indexOf('='); const k=kv.slice(0,i), v=kv.slice(i+1);
      if (v === '' || /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(sc)) delete this.cookies[k]; else this.cookies[k]=v;
    }
    const text = await r.text(); let json; try { json = JSON.parse(text);} catch {}
    return { status: r.status, json, text, headers: r.headers, setCookie: r.headers.getSetCookie?.() };
  }
  login(email,password){ return this.req('POST','/api/auth/login',{email,password}); }
  register(email,password,name='rt'){ return this.req('POST','/api/auth/register',{email,password,name}); }
}
