/** Small reed voice for playing notation. Everything is scheduled on the audio clock, slightly ahead. */
const ahead=1.4
let ctx,out,wave,current,idle
export function unlock(){
 if(!ctx){
  const Context=globalThis.AudioContext||globalThis.webkitAudioContext
  if(!Context)throw Error('synth')
  ctx=new Context({latencyHint:'interactive'})
  const comp=ctx.createDynamicsCompressor();comp.threshold.value=-16;comp.ratio.value=4
  out=ctx.createGain();out.gain.value=.5;out.connect(comp);comp.connect(ctx.destination)
  const h=[0,1,.52,.34,.15,.17,.05,.07,.03,.03]
  wave=ctx.createPeriodicWave(new Float32Array(h.length),Float32Array.from(h))
 }
 clearTimeout(idle)
 return ctx.state==='running'?Promise.resolve():ctx.resume()
}
function rest(){clearTimeout(idle);idle=setTimeout(()=>{if(!current)ctx?.suspend().catch(()=>{})},4000)}
function voice(midi,at,dur,vol,to){
 const f=440*2**((midi-69)/12),env=ctx.createGain(),tone=ctx.createBiquadFilter()
 const peak=.34*vol*Math.min(1.2,Math.max(.55,2**((74-midi)/28))),end=at+Math.max(.045,dur)
 tone.type='lowpass';tone.Q.value=.4
 tone.frequency.setValueAtTime(Math.min(9000,f*7),at);tone.frequency.exponentialRampToValueAtTime(Math.min(6000,f*3.6),at+.25)
 env.gain.setValueAtTime(0,at);env.gain.linearRampToValueAtTime(peak,at+.014);env.gain.setTargetAtTime(peak*.62,at+.014,.16)
 env.gain.setTargetAtTime(0,end-.02,.018)
 const osc=[-3,3.5].map(cents=>{const o=ctx.createOscillator();o.setPeriodicWave(wave);o.frequency.value=f;o.detune.value=cents;o.connect(tone);o.start(at);o.stop(end+.13);return o})
 tone.connect(env);env.connect(to)
 const v={at,osc,env};osc[1].onended=()=>{env.disconnect();to.voices?.delete(v)}
 return v
}
const kill=v=>{for(const o of v.osc)try{o.stop()}catch{};v.env.disconnect()}
/** One short note, for feedback while editing. */
export function blip(midi,dur=.32){
 unlock().then(()=>{voice(midi,ctx.currentTime+.01,dur,.8,out);rest()}).catch(()=>{})
}
export const stop=()=>current?.stop()
/** Play `events` [{midi,t,d,vol}], sorted by t, with t and d in whole notes and `rate` in whole notes a second. */
export function play(events,{from=0,rate=.5,onend}={}){
 stop()
 const bus=ctx.createGain(),voices=bus.voices=new Set(),total=events.reduce((v,e)=>Math.max(v,e.t+e.d),0)
 bus.connect(out)
 let base=ctx.currentTime+.12,origin=from,i=0,timer,done=false
 const at=t=>base+(t-origin)/rate
 const heard=()=>origin+Math.max(0,ctx.currentTime-(ctx.outputLatency||ctx.baseLatency||0)-base)*rate
 const skip=t=>{i=0;while(i<events.length&&events[i].t<t-1e-6)i++}
 function fill(){
  if(done)return
  if(ctx.state!=='running'&&ctx.currentTime>base)return finish()
  const now=ctx.currentTime
  for(;i<events.length&&at(events[i].t)<now+ahead;i++){
   const e=events[i],when=at(e.t)
   if(when<now-.05)continue
   const v=voice(e.midi,Math.max(now,when),e.d/rate*.97-.004,e.vol??1,bus);voices.add(v)
  }
  if(i>=events.length&&heard()>total+.15*rate)finish()
 }
 function finish(){
  if(done)return
  done=true;clearInterval(timer)
  bus.gain.cancelScheduledValues(0);bus.gain.setTargetAtTime(0,ctx.currentTime,.012)
  setTimeout(()=>{voices.forEach(kill);bus.disconnect()},90)
  if(current===handle)current=null
  rest();onend?.()
 }
 const handle={stop:finish,get position(){return heard()},get voices(){return voices.size},
  set rate(r){
   const t=ctx.currentTime,now=origin+Math.max(0,t-base)*rate
   voices.forEach(v=>{if(v.at>t+.03){kill(v);voices.delete(v)}})
   origin=now;base=t;rate=r;skip(now+.03*r);fill()
  }}
 skip(from);current=handle;timer=setInterval(fill,120);fill()
 return handle
}
