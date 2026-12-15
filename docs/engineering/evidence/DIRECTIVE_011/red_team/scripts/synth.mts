// Sintetizadores para o Red Team round 2
export const f = (m:number)=>440*2**((m-69)/12);
export type Ev = { m:number; t:number; d:number; amp?:number; decay?:number; harm?:number[]; B?:number; vib?:{rate:number;cents:number}; ks?:boolean };
// aditivo com inarmonicidade (B) e vibrato opcional
export function render(SR:number, events:Ev[], total:number, noise=0, seed=1){
  const x=new Float32Array(Math.round(total*SR));
  let s0=seed; const rnd=()=>{ s0=(s0*1103515245+12345)&0x7fffffff; return s0/0x7fffffff; };
  for(const e of events){
    const s=Math.round(e.t*SR), n=Math.round(e.d*SR); const fr=f(e.m); const amp=e.amp??0.3;
    if (e.ks) { // Karplus-Strong
      const N=Math.max(2,Math.round(SR/fr)); const buf=new Float32Array(N); for(let i=0;i<N;i++) buf[i]=rnd()*2-1;
      let idx=0; const damp=0.996;
      for(let i=0;i<n&&s+i<x.length;i++){ const a=buf[idx], b=buf[(idx+1)%N]; const v=damp*0.5*(a+b); buf[idx]=v; idx=(idx+1)%N; const rel=i>n-300?(n-i)/300:1; x[s+i]+=amp*a*rel; }
      continue;
    }
    const h=e.harm??[1,0.5,0.3,0.2]; const B=e.B??0; const phs=new Float64Array(h.length);
    for(let i=0;i<n&&s+i<x.length;i++){ const t=i/SR; const env=Math.min(1,i/60)*Math.exp(-t*(e.decay??1.5))*(i>n-200?(n-i)/200:1);
      const vf = e.vib? 2**((e.vib.cents/1200)*Math.sin(2*Math.PI*e.vib.rate*t)) : 1;
      let v=0; for(let k=0;k<h.length;k++){ const kk=k+1; const pf=fr*kk*Math.sqrt(1+B*kk*kk)*vf; phs[k]+=2*Math.PI*pf/SR; v+=h[k]*Math.sin(phs[k]); }
      x[s+i]+=amp*env*v; }
  }
  if(noise) for(let i=0;i<x.length;i++) x[i]+=noise*(rnd()*2-1);
  return x;
}
