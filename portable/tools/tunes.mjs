// Shared by the notation trainer and benchmark. Reads catalogue ABC with abcjs and plays it back like a person.
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
const abc=createRequire(import.meta.url)('../../src/tradcore/_dsp/abcjs-basic-min.js')
export const parse=abc.parseOnly
export const BAR={'6/8':6,'9/8':9,'12/8':12,'4/4':8,'2/4':4,'3/4':6,'3/2':12}
export const TICK=48 // ticks in a quaver
export function catalogue(path){
 const d=JSON.parse(readFileSync(path,'utf8'))
 return Object.entries(d.settings).map(([sid,s])=>({sid,...s,title:d.aliases[s.tune_id]?.[0]??'?'}))
}
// One split per tune, so settings of a tune never straddle training and testing.
export const split=tid=>{let h=2166136261;for(const c of 'notate'+tid)h=Math.imul(h^c.charCodeAt(0),16777619);h=(h>>>8)%100;return h<70?'train':h<85?'dev':'test'}
export function voice(text){
 const t=parse(text)[0]
 t.setUpAudio()
 return [t,t.lines.flatMap(l=>l.staff?.[0]?.voices?.[0]||[])]
}
/** Unrolled notes on an absolute grid as {t,d,m}. Null if the bars do not add up. */
export function read(s){
 const full=BAR[s.meter]*TICK
 const body=s.abc.replace(/\{[^}]*\}/g,'').replace(/"[^"]*"/g,'')
 const head='X:1\nM:'+s.meter+'\nL:1/8\nK:'+s.mode+'\n'
 let els
 try{els=voice(head+body)[1]}catch{return null}
 const bars=[];let bar={notes:[],len:0},from=0,end=null
 const close=e=>{
  if(bar.len)bars.push({...bar,ending:end,open:from})
  from=0
  if(e.endEnding||e.type==='bar_right_repeat'||e.type==='bar_dbl_repeat')end=null
  if(e.startEnding)end=String(e.startEnding)
  if(bars.length&&(e.type==='bar_right_repeat'||e.type==='bar_dbl_repeat'))bars.at(-1).back=true
  if(e.type==='bar_left_repeat'||e.type==='bar_dbl_repeat'||e.type==='bar_right_repeat')from=1
  if(e.type!=='bar_thin')from=from||2
  bar={notes:[],len:0}
 }
 let mult=1,pend=0
 for(const e of els){
  if(e.el_type==='bar'){close(e);continue}
  if(e.el_type!=='note')continue
  if(e.startTriplet)mult=e.tripletMultiplier
  const d=Math.round(e.duration*mult*8*TICK)
  if(e.endTriplet)mult=1
  const p=e.midiPitches?.length?Math.max(...e.midiPitches.map(v=>v.pitch)):null
  if(p!==null)bar.notes.push([bar.len,d,p])
  else if(e.pitches?.[0]?.endTie)bar.notes.push([bar.len,d,-1])
  else if(e.pitches)return null
  bar.len+=d
 }
 close({type:'bar_thin'})
 if(bars.length<6)return null
 // Unroll repeats, honouring first and second endings.
 let order=[],start=0,pass=1,i=0,guard=0
 while(i<bars.length&&guard++<2000){
  const b=bars[i]
  if(b.open&&pass===1)start=i
  if(b.ending&&!b.ending.startsWith(String(pass))&&(pass>1||!b.ending.startsWith('1'))&&bars[i].ending){i++;continue}
  order.push(b)
  if(b.back&&pass===1){pass=2;i=start;continue}
  if(b.back||pass===2&&!bars[i+1]?.ending)if(pass===2&&(b.back||bars[i+1]?.open||b.ending)){pass=1;if(bars[i+1])start=i+1}
  i++
 }
 const notes=[],starts=[];let base=0,odd=0,room=full
 order.forEach((b,k)=>{
  let at=0
  if(b.len>full*1.01){odd++;}
  if(b.len<full*.99){
   if(k===0)at=full-b.len
   else if(b.open||room<full){at=full-b.len;if(room>=b.len&&room<full)base-=full}
   else if(k<order.length-1&&!order[k+1].open&&!b.back)odd++
  }
  if(room===full||at===0)starts.push([base,b.open])
  for(const [t,d,m] of b.notes){
   if(m<0){const v=notes.at(-1);if(v)v.d=base+at+t+d-v.t}
   else notes.push({t:base+at+t,d,m})
  }
  room=at?full:b.len<full*.99?full-b.len:full
  if(at&&k===0)room=full
  base+=Math.max(full,Math.ceil(b.len/full-.02)*full)
 })
 if(odd>1||notes.length<24)return null
 for(let k=1;k<notes.length;k++)if(notes[k].t<=notes[k-1].t)return null
 return {notes,full,parts:starts.filter(s=>s[1]).map(s=>s[0])}
}
export function random(seed){let a=seed>>>0;return()=>{a=a+0x6D2B79F5>>>0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
// Quaver length range in seconds and swing range by dance. Assumptions, not measurements.
const FEEL={reel:[.125,.185,0,.14],jig:[.15,.215,0,0],hornpipe:[.15,.23,.05,.4],polka:[.175,.26,0,.1],waltz:[.16,.3,0,.12],'slip jig':[.15,.21,0,0],slide:[.125,.185,0,0],march:[.18,.3,0,.2],barndance:[.15,.23,.05,.36],strathspey:[.17,.25,0,.1],mazurka:[.16,.25,0,.2],'three-two':[.14,.22,0,.1]}
/** Play a tune with drifting tempo, swing, jitter, ornaments and note-tracker mistakes. Times are 5 ms frames. */
export function perform(s,ref,seed,{clean=false,length}={}){
 const r=random(seed),g=()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(2*Math.PI*r()),u=(a,b)=>a+(b-a)*r()
 const [lo,hi,s0,s1]=FEEL[s.dance]||FEEL.reel,compound=s.meter.endsWith('/8')
 let q=Math.exp(u(Math.log(lo),Math.log(hi)))*200*(r()<.15?u(1.1,1.5):1)
 const swing=u(s0,s1),lilt=compound?[0,u(0,.16),u(0,.08)]:null,dot=u(-.2,.02)
 const accel=u(-.05,.08),wob=u(0,.05),per=u(60,240),ph=u(0,6.3),jitter=u(1,3.2),legato=r()
 const shift=Math.floor(u(-5,7)),mid=r()<.25
 const wait=length||u(25,70)
 const time=x=>{let t=0;for(let i=0;i<=Math.floor(x);i++){const w=i<Math.floor(x)?1:x-Math.floor(x);t+=w*q*(1+accel*i/300+wob*Math.sin(ph+i*6.283/per))}return t}
 const all=ref.notes;let a=mid?Math.floor(r()*all.length*.6):0
 const zero=Math.floor(all[a].t/TICK)*TICK
 const at=t=>{const x=(t-zero)/TICK,k=Math.floor(x+1e-6),f=x-k,bar=((t%ref.full)+ref.full)%ref.full/TICK,j=Math.floor(bar+1e-6);let o=0
  if(f<1e-6)o=compound?lilt[j%3]:(j%2?swing:0)
  else if(Math.abs(f-.5)<1e-6)o=j%2?dot:-dot
  return x+o*(f?1:1)}
 const truth=[],cum=[0]
 {let t=0;for(let i=0;i<4000;i++){t+=q*(1+accel*Math.min(i,400)/300+wob*Math.sin(ph+i*6.283/per));cum.push(t)}}
 const clock=x=>{const k=Math.max(0,Math.floor(x));return cum[k]+(x-k)*(cum[k+1]-cum[k])}
 const lead=clean?u(0,400):u(0,2e3)
 let i=a
 for(;i<all.length;i++){const n=all[i];const on=clock(at(n.t));if(on/200>wait)break;truth.push({...n,m:n.m+shift,on:lead+on+(clean?0:g()*jitter)})}
 if(truth.length>8)truth.length-=1
 // Half the takes stop where a part does, often on a held note.
 let hold=1
 if(r()<.5){let best=0
  for(const p of [...ref.parts,1/0]){let k=truth.findIndex(n=>n.t>=p);if(k<0){if(p<1/0||i<all.length)continue;k=truth.length}
   for(let b=0;b<5&&k>0&&truth[k-1].d<1.5*TICK;b++)k--
   if(k>best&&truth[k-1].d>=1.5*TICK)best=k}
  if(best>.4*truth.length&&best>8){truth.length=best;hold=u(1,1.8)}}
 let last=truth.at(-1);const stop=last.on+q*last.d/TICK*hold
 // Sounding notes, before mistakes.
 const sound=[],marks=[],busy=u(.02,.16)
 truth.forEach((n,i)=>{const end=truth[i+1]?.on??stop,len=end-n.on,up=n.m+2,dn=n.m-2,x=u(7,12)
  if(!clean||1){
   if(len>1.8*q&&len<3.6*q&&r()<busy*2.5&&!clean){const p=len/3;sound.push([n.on,n.on+p,n.m],[n.on+p,n.on+p+x,up],[n.on+p+x,n.on+2*p,n.m],[n.on+2*p,n.on+2*p+x,dn],[n.on+2*p+x,end,n.m]);marks.push(['roll',n.on,end,n.m]);return}
   if(len>.8*q&&r()<(truth[i-1]?.m===n.m?.4:busy)){sound.push([n.on,n.on+x,up],[n.on+x,end,n.m]);return}
  }
  sound.push([n.on,end,n.m])})
 if(clean)return {sound,truth,shift,q,swing,seed,lead}
 let ev=[]
 for(let [x,y,m] of sound){
  const len=y-x
  if(r()<.012&&len>12)continue
  if(ev.length&&ev.at(-1)[2]===m&&r()<.22){ev.at(-1)[1]=y;continue}
  let off=y-(r()<legato?0:u(0,.16)*len)
  if(r()<.03&&len>40){const c=x+len*u(.3,.7);ev.push([x,c,m],[c,off,m]);continue}
  if(r()<.02&&len>24){const c=x+len*u(.2,.6),w=u(5,9),o=m+(r()<.5?12:-12);ev.push([x,c,m],[c,c+w,o],[c+w,off,m]);continue}
  if(r()<.02&&len>20){const w=u(5,9);ev.push([x,x+w,m+Math.round(u(-4,4))],[x+w,off,m]);continue}
  ev.push([x,off,m+(r()<.006?(r()<.5?12:-12):0)])
 }
 const events=[];let e=0
 for(let [x,y,m] of ev){x=Math.max(e,Math.round(x));y=Math.round(y);if(y-x<3)continue;events.push([x,y,Math.min(126,Math.max(1,m))]);e=y}
 const factor=r()<.8?1:r()<.5?.5:2,pulse=[]
 for(let i=0;i<events.at(-1)[1]/200;i++)pulse.push(Math.min(64.5,Math.max(18,q*factor*(1+.04*g()))))
 return {events,truth,sound,shift,q,swing,seed,pulse,marks:r()<.5?marks.map(([k,x,y,m])=>[k,Math.round(x),Math.round(y),m]):undefined}
}
const TON={C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11,Cb:11}
export function key(name){const m=/^([A-G][b#]?)(.*)$/.exec(name);const off={major:0,mixolydian:7,dorian:2,minor:9,phrygian:4,lydian:5}[m[2]];return {tonic:TON[m[1]],mode:m[2],sig:(TON[m[1]]-off+12)%12}}
/** Read an engine transcription back through abcjs. */
export function written(text){
 const [t,els]=voice(text),notes=[],spans=[];let x=0,base=0,mult=1,full=0,bars=0,rests=0,bad=0
 const m=t.getMeterFraction?.()||{num:4,den:4};full=Math.round(8*m.num/m.den*TICK)
 let len=0
 const seq=[];let bar=[]
 for(const e of els){
  if(e.el_type==='bar'){seq.push(bar);bar=[];continue}
  if(e.el_type!=='note')continue
  if(e.startTriplet)mult=e.tripletMultiplier
  bar.push([Math.round(e.duration*mult*8*TICK),e]);if(e.endTriplet)mult=1
 }
 if(bar.length)seq.push(bar)
 seq.forEach((b,i)=>{const sum=b.reduce((v,n)=>v+n[0],0);let at=i===0?full-sum:0;if(i&&i<seq.length-1&&sum!==full)bad++;if(sum>full)bad++
  for(const [d,e] of b){
   if(e.rest)rests++
   else if(e.midiPitches?.length){notes.push({t:i*full+at,d,m:e.midiPitches[0].pitch});spans.push([e.startChar,e.endChar,e.midiPitches[0].pitch])}
   else if(notes.length){notes.at(-1).d=i*full+at+d-notes.at(-1).t;spans.push([e.startChar,e.endChar,null])}
   at+=d}})
 return {notes,full,bad,rests,bars:seq.length,warnings:t.warnings||[],spans}
}
const even=v=>v.map(n=>({...n,t:Math.abs(n.t%(2*TICK)-1.5*TICK)<1?n.t-TICK/2:Math.abs(n.t%(2*TICK)-TICK/2)<1?n.t+TICK/2:n.t})).filter((n,i,a)=>!i||n.t>a[i-1].t)
const ioi=v=>v.map((n,i)=>({...n,d:i+1<v.length?v[i+1].t-n.t:n.d}))
/** Token edit distance, needing pitch and length. loose ignores how a swung pair is spelled. */
export function compare(ref,out,full,loose=false){
 const a=ioi(loose?even(ref):ref),b=ioi(loose?even(out):out),n=a.length,m=b.length,w=m+1
 const c=new Float64Array((n+1)*w),k=new Uint8Array((n+1)*w)
 for(let j=1;j<=m;j++){c[j]=j;k[j]=2}
 for(let i=1;i<=n;i++){c[i*w]=i;k[i*w]=1
  for(let j=1;j<=m;j++){const p=a[i-1].m===b[j-1].m,d=a[i-1].d===b[j-1].d
   let v=c[(i-1)*w+j-1]+(p?(d?0:1):1.001),z=0
   if(c[(i-1)*w+j]+1<v){v=c[(i-1)*w+j]+1;z=1}
   if(c[i*w+j-1]+1<v){v=c[i*w+j-1]+1;z=2}
   c[i*w+j]=v;k[i*w+j]=z}}
 let i=n,j=m,pitch=0,hits=0,err=Math.floor(c[n*w+m]+1e-6)
 const pos={}
 while(i||j){const z=k[i*w+j];if(z===1){i--;pitch++}else if(z===2){j--;pitch++}else{i--;j--;if(a[i].m!==b[j].m)pitch++;else{hits++;const o=((b[j].t-a[i].t)%full+full)%full;pos[o]=(pos[o]||0)+1}}}
 return {n,err:err/n,pitch:pitch/n,phase:hits?(pos[0]||0)/hits:0,offset:Object.entries(pos).sort((x,y)=>y[1]-x[1])[0]?.[0]/TICK}
}
