// A crude tone generator for simulated performances. It is not a recording of any instrument.
import {random} from './tunes.mjs'
export function synth(p,seed){
 const r=random(seed^0x5bd1),g=()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(2*Math.PI*r()),S=12000
 const stop=p.events.at(-1)[1]/200+.4,out=new Float32Array(Math.ceil(stop*S))
 const kind=Math.floor(r()*4),tune=(r()-.5)*.5,noise=.004+.03*r()
 // Fiddle, flute, whistle an octave up, plucked.
 const parts=[[1,.8,.55,.5,.35,.25,.2,.12],[1,.45,.2,.08,.03],[1,.18,.06],[1,.6,.45,.3,.2,.12]][kind],rise=[.018,.025,.012,.003][kind],fall=[.03,.03,.02,.05][kind],up=kind===2?12:0
 let phase=0
 for(const [a,b,m] of p.sound){
  const x=Math.round(a/200*S),y=Math.min(out.length,Math.round((b/200+fall)*S)),f=440*2**((m+up+tune-69)/12),loud=.75+.35*r()
  phase=kind===3?r()*6:phase
  for(let i=x;i<y;i++){
   const t=(i-x)/S,left=(y-i)/S
   const env=Math.min(1,t/rise)*Math.min(1,left/fall)*(kind===3?Math.exp(-t*3.2):1-.25*Math.exp(-t*30))
   phase+=2*Math.PI*f*(1+(kind?.0015:.004)*Math.sin(2*Math.PI*5.5*t))/S
   let v=0;for(let h=0;h<parts.length;h++)if(f*(h+1)<5800)v+=parts[h]*Math.sin(phase*(h+1))
   out[i]+=env*loud*v
  }
 }
 // A small room.
 for(const [d,a] of [[.023,.25],[.041,.18],[.067,.12],[.103,.07]]){const k=Math.round(d*S);for(let i=out.length-1;i>=k;i--)out[i]+=a*out[i-k]}
 let peak=0;for(const v of out)peak=Math.max(peak,Math.abs(v))
 for(let i=0;i<out.length;i++)out[i]=out[i]/peak*.5+noise*g()
 out.up=up
 return out
}
