/** Synthetic calibration for web/evidence.mjs. Developer tool, no network.
 *
 *  node tools/calibrate.mjs run FF_JSON ENGINE_WASM OUT_DIR [--jobs 4] [--scale 1]
 *  node tools/calibrate.mjs fit OUT_DIR [shipped]     shipped scores the model now in evidence.mjs
 *  node tools/calibrate.mjs wav FF_JSON OUT_DIR KIND SEED
 *
 *  run builds one catalogue with the "missing" tunes removed, then streams generated clips through
 *  the WebAssembly engine with picks:6 and stores the windows. PYTHON names a Python with numpy.
 *  Every sound here is generated. The figures say nothing certain about real instruments or rooms. */
import {readFileSync as read,writeFileSync as write,mkdirSync,appendFileSync,rmSync} from 'node:fs'
import {Worker,isMainThread,threadId,workerData,parentPort} from 'node:worker_threads'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {dirname,join} from 'node:path'
import {open} from '../bindings/web/engine.mjs'
const here=dirname(fileURLToPath(import.meta.url)),SR=12000
const abcjs=createRequire(import.meta.url)('../../src/tradcore/_dsp/abcjs-basic-min.js')

export function random(seed){
 let a=seed>>>0
 const u=(lo=0,hi=1)=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return lo+(hi-lo)*(((t^(t>>>14))>>>0)/4294967296)}
 const n=()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u())
 return {u,n,i:(a,b)=>Math.floor(u(a,b+1)),pick:v=>v[Math.floor(u()*v.length)],p:q=>u()<q}
}
const quaver={reel:[.115,.185],jig:[.13,.205],'slip jig':[.13,.205],slide:[.11,.17],hornpipe:[.14,.22],barndance:[.14,.22],strathspey:[.15,.24],polka:[.16,.26],waltz:[.19,.3],mazurka:[.18,.27],march:[.16,.26],'three-two':[.14,.22]}
/** [start,duration,midi] in quavers, repeats unrolled. */
export function notes(s){
 const t=abcjs.parseOnly('X:1\nM:'+s.meter+'\nL:1/8\nK:'+s.mode+'\n'+s.abc.replace(/\{[^}]*\}/g,''))[0]
 return t.setUpAudio().tracks[0].filter(e=>e.cmd==='note'&&e.duration>0).map(e=>[e.start*8,e.duration*8,e.pitch])
}
const scales={major:[0,2,4,5,7,9,11],dorian:[0,2,3,5,7,9,10],mixolydian:[0,2,4,5,7,9,10],minor:[0,2,3,5,7,8,10]}
/** A made-up tune with the outline of a real one: AABB, mostly steps, cadences on the tonic. */
function invented(r){
 const dance=r.pick(['reel','jig','reel','jig','polka','hornpipe','waltz']),bar={reel:8,jig:6,polka:4,hornpipe:8,waltz:6}[dance]
 const scale=scales[r.pick(Object.keys(scales))],root=r.pick([62,67,69,64,57]),out=[]
 const pitch=d=>root+12*Math.floor(d/7)+scale[(d%7+7)%7]
 let at=0
 for(let part=0;part<2;part++){
  let d=part?r.i(4,9):r.i(0,4)
  const bars=[]
  for(let b=0;b<8;b++){
   if(b>=4&&b<6&&r.p(.6)){bars.push(bars[b-4]);continue}
   const v=[];let n=0
   while(n<bar){
    const l=b===7&&n>=bar-2?bar-n:n%2===0&&bar-n>=2&&r.p(.18)?2:1
    if(b===7&&n>=bar-2)d=0;else d=Math.max(-3,Math.min(11,d+r.pick([-2,-1,-1,-1,1,1,1,2,-3,3,0,4,-4])))
    v.push([l,pitch(d)]);n+=l
   }
   bars.push(v)
  }
  for(let k=0;k<2;k++)for(const v of bars)for(const [l,m] of v){out.push([at,l,m]);at+=l}
 }
 return {notes:out,dance}
}
/** Play notes for some seconds from a point in the middle, as a person might. */
function play(r,score,dance,seconds,o={}){
 const [lo,hi]=quaver[dance]||[.13,.22],q=o.q??r.u(lo,hi),shift=o.shift??r.i(-5,6),octave=r.p(.2)?-12:r.p(.12)?12:0
 const total=score.at(-1)[0]+score.at(-1)[1],cents=r.u(-.45,.45),lilt=['jig','hornpipe','slip jig','slide'].includes(dance)?r.u(0,.22):r.u(0,.08)
 const wander=r.u(0,.05),phase=r.u(0,6.28),change=r.u(0,.18),orn=r.u(0,.35),out=[]
 let i=o.whole?0:r.i(0,score.length-1),t=r.u(0,.4)
 while(t<seconds){
  let [s,d,m]=score[i]
  const speed=q*(1+wander*Math.sin(phase+t*.35)),next=i+1<score.length?score[i+1][0]:total,span=Math.max(.2,next-s)
  let l=span*speed
  // Alternate long and short quavers for jigs and hornpipes.
  if(span===1&&lilt)l*=1+(Math.round(s)%2?-lilt:lilt)
  l*=1+r.n()*.05;d=Math.min(d/span,1)*l*r.u(.82,1)
  if(r.p(change))m+=r.pick([-2,2,-1,1,-3,3,5,-5,7])
  if(r.p(change*.4)&&out.length)out.at(-1)[1]+=l
  else if(span>=2&&r.p(orn)){
   if(r.p(.5)){const k=d/5;out.push([t,k*1.4,m,1],[t+k*1.4,k*.5,m+r.pick([2,3,5]),0],[t+k*1.9,k*1.1,m,0],[t+k*3,k*.5,m-r.pick([1,2,3]),0],[t+k*3.5,k*1.5,m,0])}
   else{const k=d/2;out.push([t,k*.9,m,1],[t+k,k*.95,m,1])}
  }else if(r.p(orn*.6)){out.push([t,.035,m+r.pick([2,3,4]),0],[t+.035,Math.max(.03,d-.035),m,0])}
  else if(r.p(orn*.15)){const k=d/3;out.push([t,k,m,1],[t+k,k,m+2,1],[t+2*k,k,m+4,1])}
  else out.push([t,d,m,1])
  t+=l;if(++i===score.length)i=0
 }
 return {events:out.map(([a,b,m,h])=>[a,b,m+shift+octave+cents,h]),shift,q}
}
/** Additive voices: fiddle, flute, whistle, reeds, plucked strings. */
function render(r,events,seconds,o={}){
 const x=new Float32Array(Math.round(seconds*SR)),kind=o.kind??r.pick(['fiddle','fiddle','flute','whistle','reeds','reeds','plucked'])
 const roll={fiddle:r.u(.6,1.3),flute:r.u(1.4,2.4),whistle:r.u(2,3),reeds:r.u(.4,1),plucked:r.u(.8,1.6)}[kind]
 const w=Array.from({length:14},(_,j)=>r.u(.3,1.4)/(j+1)**roll),norm=Math.hypot(...w)
 const breath=kind==='flute'?r.u(.02,.12):kind==='fiddle'?r.u(.01,.06):.005,vib=kind==='reeds'||kind==='plucked'?0:r.u(0,.25),rate=r.u(28,40)
 const attack={fiddle:.02,flute:.025,whistle:.012,reeds:.015,plucked:.003}[kind],decay=kind==='plucked'?r.u(3,7):r.u(0,1.2),beat=kind==='reeds'?r.u(0,.12):0
 for(const [t,d,m] of events){
  const a=Math.round(t*SR),n=Math.min(Math.round(d*SR),x.length-a),g=r.u(.65,1.15)
  if(n<=0)continue
  for(const off of beat?[0,beat]:[0]){
   const f=440*2**((m+r.n()*.06+off-69)/12),step=2*Math.PI*f/SR,start=r.u(0,6.28)
   const cap=w.filter((_,j)=>(j+1)*f<5700)
   for(let i=0;i<n;i++){
    const s=i/SR,p=start+step*i+vib*Math.sin(rate*s)
    let y=0;for(let j=0;j<cap.length;j++)y+=cap[j]*Math.sin((j+1)*p)
    x[a+i]+=g/norm*(y+breath*norm*r.n())*Math.min(1,s/attack,(d-s)/.012)*Math.exp(-decay*s)
   }
  }
 }
 return x
}
const level=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length)||1
function room(r,x){
 for(const [ms,g] of [[r.u(23,41),r.u(0,.3)],[r.u(60,97),r.u(0,.22)],[r.u(130,190),r.u(0,.15)]]){const k=Math.round(ms*SR/1000);for(let i=k;i<x.length;i++)x[i]+=g*x[i-k]}
 return x
}
function hiss(r,n,colour){
 const x=new Float32Array(n);let a=0,b=0,c=0
 for(let i=0;i<n;i++){const w=r.n();if(colour==='white')x[i]=w;else if(colour==='brown')x[i]=a=.985*a+w*.17;else{a=.997*a+w*.1;b=.96*b+w*.3;c=.55*c+w*.55;x[i]=a+b+c+w*.2}}
 return x
}
/** Voiced and unvoiced syllables through moving formants. */
function speech(r,seconds){
 const n=Math.round(seconds*SR),x=new Float32Array(n),voices=r.i(1,3)
 for(let v=0;v<voices;v++){
  const base=r.u(85,240);let i=Math.round(r.u(0,.5)*SR)
  while(i<n){
   if(r.p(.12)){i+=Math.round(r.u(.2,.9)*SR);continue}
   const len=Math.round(r.u(.09,.3)*SR),f0=base*r.u(.8,1.35),glide=r.u(-.25,.2),voiced=r.p(.8),z=[r.u(280,800),r.u(900,2300),r.u(2300,3200)],z2=z.map(f=>f*r.u(.75,1.3))
   const st=[0,0,0,0,0,0];let p=0
   for(let k=0;k<len&&i+k<n;k++){
    const u=k/len;p+=f0*(1+glide*u)*(1+.01*r.n())/SR
    let e=voiced?(p>=1?(p-=1,1):0)+.02*r.n():.25*r.n(),y=0
    for(let j=0;j<3;j++){const f=z[j]+(z2[j]-z[j])*u,R=Math.exp(-Math.PI*(60+50*j)/SR),q=e*(1-R)+2*R*Math.cos(2*Math.PI*f/SR)*st[2*j]-R*R*st[2*j+1];st[2*j+1]=st[2*j];st[2*j]=q;y+=q/(j+1)}
    x[i+k]+=y*Math.sin(Math.PI*u)**.6*r.u(.9,1.1)
   }
   i+=len
  }
 }
 return x
}
/** The system voice where there is one (macOS say), else the formant voices above. */
const lines='When we got to the hall the band had already started and nobody could find the piano player. I said to her, you will want to tune that again before the second half. What was the name of that one? I think it came from a fiddler in the county, but I would not swear to it. Two pints and a glass of water please. The bus does not go on Sundays any more, so we walked the whole way back along the river.'.split(/(?<=[.?]) /)
function voices(r,seconds){
 const file=join(tmpdir(),'calibrate-'+process.pid+'-'+threadId+'.wav')
 try{
  const said=Array.from({length:14},()=>r.pick(lines)).join(' ')
  execFileSync('say',['-v',r.pick(['Samantha','Daniel','Moira','Karen','Fred']),'-r',String(r.i(140,230)),'-o',file,'--data-format=LEI16@12000',said],{stdio:'ignore'})
  const b=read(file),at=b.indexOf('data')+8,x=new Float32Array(Math.round(seconds*SR))
  for(let i=0;i<x.length&&at+2*i+1<b.length;i++)x[i]=b.readInt16LE(at+2*i)/32768
  if(level(x)>.001)return x
 }catch{}finally{rmSync(file,{force:true})}
 return speech(r,seconds)
}
function backing(r,x,seconds,root,q){
 const events=[];for(let t=r.u(0,.3);t<seconds;t+=q*2){const c=root-24+r.pick([0,0,5,7,-2]);for(const n of [0,7,12,16])events.push([t,q*2.2,c+n+12])}
 const y=render(r,events,seconds,{kind:'plucked'}),g=level(x)/level(y)*10**(-r.u(5,18)/20)
 for(let i=0;i<x.length;i++)x[i]+=g*y[i]
}
function finish(r,x,snr){
 room(r,x)
 const y=hiss(r,x.length,r.pick(['white','pink','pink','brown'])),g=level(x)/level(y)*10**(-snr/20)
 for(let i=0;i<x.length;i++)x[i]+=g*y[i]
 const top=x.reduce((m,v)=>Math.max(m,Math.abs(v)),0)||1,gain=r.u(.08,.9)/top
 return x.map(v=>v*gain)
}
export function clip(job,settings){
 const r=random(job.seed),{kind}=job
 let seconds=job.seconds??r.u(10.2,40)
 if(kind==='noise')return {x:finish(r,hiss(r,Math.round(seconds*SR),'pink'),r.u(-6,6)),seconds}
 if(kind==='speech')return {x:finish(r,job.id%2?speech(r,seconds):voices(r,seconds),r.u(5,30)),seconds}
 const snr=r.u(0,30),parts=[]
 if(kind==='set'){
  let all=[],t=0
  const tone=r.pick(['fiddle','flute','whistle','reeds','plucked'])
  for(const sid of job.sids){
   const s=settings[sid],d=r.u(25,60),v=play(r,notes(s),s.dance,d,{whole:true})
   parts.push({tid:s.tune_id,start:Math.round(t*200),end:Math.round((t+d)*200),shift:v.shift})
   all.push(...v.events.filter(e=>e[0]<d).map(([a,b,m,h])=>[a+t,b,m,h]));t+=d
  }
  return {x:finish(r,render(r,all,t,{kind:tone}),snr),seconds:t,parts}
 }
 const made=kind==='random'?invented(r):null,s=settings[job.sid]
 const v=play(r,made?made.notes:notes(s),made?made.dance:s.dance,seconds)
 const x=render(r,v.events,seconds)
 if(r.p(.35))backing(r,x,seconds,v.events[0][2],v.q)
 if(r.p(.25)){const y=speech(r,seconds),g=level(x)/level(y)*10**(-r.u(3,18)/20);for(let i=0;i<x.length;i++)x[i]+=g*y[i]}
 return {x:finish(r,x,snr),seconds,shift:v.shift,snr,q:v.q}
}
function plan(data,scale){
 const r=random(20261),by=new Map()
 for(const [sid,s] of Object.entries(data.settings)){if(!by.has(s.tune_id))by.set(s.tune_id,[]);by.get(s.tune_id).push(sid)}
 const usable=sid=>{try{const s=data.settings[sid],v=notes(s);return s.contour.length>=48&&v.length>=40&&v.at(-1)[0]>=48}catch{return false}}
 const tids=[...by.keys()],weighted=tids.flatMap(t=>by.get(t).map(()=>t)),used=new Set(),n=v=>Math.round(v*scale)
 const draw=()=>{for(;;){const t=r.pick(r.p(.5)?weighted:tids);if(used.has(t))continue;const sid=r.pick(by.get(t));if(!usable(sid))continue;used.add(t);return sid}}
 const jobs=[],drop=new Set(),add=(kind,extra)=>jobs.push({id:jobs.length,kind,seed:90000+jobs.length,split:jobs.length%2?'test':'fit',...extra})
 // Half of the present tunes are played from a setting that the catalogue does not hold.
 for(let i=0;i<n(420);i++){const sid=draw(),all=by.get(data.settings[sid].tune_id),variant=(i>>1)%2===0&&all.length>1;if(variant)drop.add(sid);add('present',{sid,tid:data.settings[sid].tune_id,variant})}
 for(let i=0;i<n(200);i++){const sid=draw(),tid=data.settings[sid].tune_id;by.get(tid).forEach(k=>drop.add(k));add('missing',{sid,tid})}
 for(let i=0;i<n(80);i++)add('random')
 for(let i=0;i<n(20);i++)add('noise')
 for(let i=0;i<n(50);i++)add('speech')
 for(let i=0;i<n(50);i++)add('set',{sids:Array.from({length:r.i(1,3)},draw)})
 for(let i=jobs.length-1;i>0;i--){const j=r.i(0,i);[jobs[i],jobs[j]]=[jobs[j],jobs[i]]}
 return {jobs,drop}
}
/** Share of a tune's five-note interval shapes that a candidate also has. Above about .5 they are versions of one tune. */
const shapes=s=>{const c=[...s.contour].filter((v,i,a)=>v!==a[i-1]).map(v=>v.charCodeAt(0)-(v>'Z'?97:39)),o=new Set();for(let i=0;i+6<=c.length;i++)o.add([1,2,3,4,5].map(j=>(c[i+j]-c[i]+120)%12).join());return o}
const kin=(a,b)=>{let n=0;for(const v of a)n+=b.has(v);return n/(a.size||1)}
const args=process.argv.slice(2),flag=(k,d)=>{const i=args.indexOf('--'+k);return i<0?d:+args.splice(i,2)[1]}
if(!isMainThread&&workerData?.calibrate){
 const {source,wasm,pack}=workerData,{settings}=JSON.parse(read(source,'utf8'))
 const e=await open(read(wasm));e.call({op:'load'},read(pack))
 const held=new Set(workerData.drop),by=new Map()
 for(const [sid,s] of Object.entries(settings))if(!held.has(sid)){if(!by.has(s.tune_id))by.set(s.tune_id,[]);by.get(s.tune_id).push(s)}
 parentPort.on('message',job=>{
  if(!job)return process.exit(0)
  const {x,...truth}=clip(job,settings),t0=Date.now(),windows=[]
  e.call({op:'start',picks:6})
  let d
  for(let i=0;i<x.length;i+=60000)windows.push(...e.call({op:'push'},x.subarray(i,i+60000)).windows)
  d=e.call({op:'finish'})
  const near={}
  if(job.sid){const a=shapes(settings[job.sid]);for(const w of windows)for(const p of w.picks)near[p.tid]??=+Math.max(...by.get(p.tid).map(s=>kin(a,shapes(s)))).toFixed(2)}
  parentPort.postMessage({near,...job,...truth,samples:d.samples,windows:d.windows,groups:d.groups.map(({tid,start,end,decision})=>({tid,start,end,decision})),events:d.events.map(e=>e.slice(0,2)),ms:Date.now()-t0})
 })
 parentPort.postMessage(null)
}else if(args[0]==='run'){
 const jobs=Math.min(4,flag('jobs',4)),scale=flag('scale',1),[,source,wasm,out]=args
 mkdirSync(out,{recursive:true})
 const data=JSON.parse(read(source,'utf8')),p=plan(data,scale)
 for(const sid of p.drop)delete data.settings[sid]
 write(join(out,'held.json'),JSON.stringify(data))
 execFileSync(process.env.PYTHON||'python3',[join(here,'compile.py'),join(out,'held.json'),join(out,'held.tcd')],{stdio:'inherit'})
 rmSync(join(out,'held.json'));write(join(out,'runs.jsonl'),'')
 let k=0,done=0;const t0=Date.now()
 await Promise.all(Array.from({length:jobs},()=>new Promise((ok,no)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:{calibrate:true,drop:[...p.drop],source,wasm,pack:join(out,'held.tcd')}})
  w.on('error',no);w.on('exit',ok)
  w.on('message',row=>{
   if(row){appendFileSync(join(out,'runs.jsonl'),JSON.stringify(row)+'\n');if(++done%50===0)console.log(done+'/'+p.jobs.length,Math.round((Date.now()-t0)/1000)+' s')}
   w.postMessage(p.jobs[k++]??null)
  })
 })))
 console.log('clips',done,'seconds',Math.round((Date.now()-t0)/1000))
}else if(args[0]==='wav'){
 const [,source,out,kind,seed]=args,{settings}=JSON.parse(read(source,'utf8')),r=random(+seed),sid=r.pick(Object.keys(settings))
 const {x,...truth}=clip({kind,sid,sids:[sid],seed:+seed},settings),b=Buffer.alloc(44+x.length*2)
 b.write('RIFF');b.writeUInt32LE(36+x.length*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(SR,24);b.writeUInt32LE(SR*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(x.length*2,40)
 x.forEach((v,i)=>b.writeInt16LE(Math.round(v*32767),44+2*i))
 write(join(out,kind+seed+'.wav'),b);console.log(kind,settings[sid].tune_id,truth)
}else if(args[0]==='fit'){
 const {rows:evidence,rank,sections,model,bands}=await import('../../web/evidence.mjs')
 const all=read(join(args[1],'runs.jsonl'),'utf8').trim().split('\n').map(l=>JSON.parse(l)).sort((a,b)=>a.id-b.id),clips=all.filter(c=>c.kind!=='set'),sets=all.filter(c=>c.kind==='set')
 const right=(c,t)=>c.kind==='present'&&t.tid===c.tid,pct=(a,b)=>b?(100*a/b).toFixed(1)+'% ('+a+'/'+b+')':'-'
 // Live use sees every prefix, so train on prefixes. Each clip counts once however long it is.
 const examples=split=>clips.filter(c=>c.split===split).flatMap(c=>c.windows.flatMap((_,k)=>evidence(c.windows.slice(0,k+1)).slice(0,6).map(t=>({x:t.x,y:+right(c,t),w:1/c.windows.length}))))
 const train=examples('fit'),m=train[0].x.length
 const mean=Array.from({length:m},(_,j)=>train.reduce((s,r)=>s+r.x[j],0)/train.length),sd=mean.map((u,j)=>Math.sqrt(train.reduce((s,r)=>s+(r.x[j]-u)**2,0)/train.length)||1)
 const w=new Array(m+1).fill(0),z=train.map(r=>[1,...r.x.map((v,j)=>(v-mean[j])/sd[j])]),total=train.reduce((s,r)=>s+r.w,0)
 for(let it=0;it<6000;it++){
  const g=new Array(m+1).fill(0)
  z.forEach((v,i)=>{const e=train[i].w*(1/(1+Math.exp(-v.reduce((s,a,j)=>s+a*w[j],0)))-train[i].y);v.forEach((a,j)=>g[j]+=e*a)})
  w.forEach((_,j)=>w[j]-=1.5*(g[j]/total+(j?.002*w[j]:0)))
 }
 // Real rooms are harder than these clips, so pull every chance a fifth of the way back to even odds.
 const cool=.8,raw=w.slice(1).map((v,j)=>+(cool*v/sd[j]).toFixed(2)),bias=+(cool*(w[0]-w.slice(1).reduce((s,v,j)=>s+v*mean[j]/sd[j],0))).toFixed(2)
 console.log('clips',clips.length,'sets',sets.length,'\nfitted ',JSON.stringify({bias,w:raw}),'\nshipped',JSON.stringify(model))
 if(args[2]!=='shipped')Object.assign(model,{bias,w:raw})
 for(const split of ['fit','test']){
  const part=clips.filter(c=>c.split===split),here=part.filter(c=>c.kind==='present'),absent=part.filter(c=>c.kind!=='present')
  console.log('\n== '+split+' split, whole clips ==')
  for(const [name,v] of [['all',here],['exact setting',here.filter(c=>!c.variant)],['other setting',here.filter(c=>c.variant)]]){
   const at=n=>v.filter(c=>rank(c.windows).candidates.slice(0,n).some(t=>t.tid===c.tid)).length
   const st=s=>v.filter(c=>rank(c.windows).state===s).length
   console.log(name.padEnd(14),'top1',pct(at(1),v.length),'top3',pct(at(3),v.length),'top6',pct(at(6),v.length),'| match',st('match'),'unsure',st('unsure'),'none',st('none'))
  }
  for(const kind of ['missing','random','noise','speech']){
   const v=absent.filter(c=>c.kind===kind),s=v.map(c=>rank(c.windows)),f=v.filter((_,i)=>s[i].state==='match')
   console.log(kind.padEnd(14),'false match',pct(f.length,v.length),'unsure',s.filter(x=>x.state==='unsure').length,'none',s.filter(x=>x.state==='none').length,kind==='missing'?'| of the false matches, versions or relatives '+f.filter(c=>c.near[rank(c.windows).candidates[0].tid]>=.25).length:'')
  }
  const wrong=here.filter(c=>{const r=rank(c.windows);return r.state==='match'&&r.candidates[0].tid!==c.tid})
  console.log('present, but matched to another tune',pct(wrong.length,here.length))
  for(const [name,take] of [['whole clips',c=>[c.windows]],['every prefix',c=>c.windows.map((_,k)=>c.windows.slice(0,k+1))]]){
   const tops=part.flatMap(c=>take(c).map(v=>rank(v).candidates[0]).filter(Boolean).map(t=>[t.confidence,+right(c,t),t.label]))
   const base=tops.reduce((s,t)=>s+t[1],0)/tops.length
   console.log(name+': Brier',(tops.reduce((s,[p,y])=>s+(p-y)**2,0)/tops.length).toFixed(4),'(always the base rate:',(base*(1-base)).toFixed(4)+')')
   for(const l of ['Strong','Likely','Possible','Weak']){const v=tops.filter(t=>t[2]===l);console.log(' ',l.padEnd(9),'right',pct(v.reduce((s,t)=>s+t[1],0),v.length),'mean confidence',v.length?(v.reduce((s,t)=>s+t[0],0)/v.length).toFixed(2):'-')}
   console.log('  tenths:',Array.from({length:10},(_,i)=>{const v=tops.filter(t=>Math.min(9,Math.floor(t[0]*10))===i);return '.'+i+' '+v.reduce((s,t)=>s+t[1],0)+'/'+v.length}).join('  '))
  }
  for(const cut of [.5,.6,.7,.8,.9]){const s=part.map(c=>[c,rank(c.windows).candidates[0]]).filter(([,t])=>t&&t.confidence>=cut),ok=s.filter(([c,t])=>right(c,t)).length;console.log('cut',cut,'precision',pct(ok,s.length),'found',pct(ok,here.length),'false alarms',pct(s.filter(([c])=>c.kind!=='present').length,absent.length))}
  const lens=here.map(c=>c.windows.length),max=Math.max(...lens)
  console.log('match by number of windows:',Array.from({length:max},(_,k)=>{const v=here.filter(c=>c.windows.length>k);return (k+1)+': '+v.filter(c=>{const r=rank(c.windows.slice(0,k+1));return r.state==='match'&&r.candidates[0].tid===c.tid}).length+'/'+v.length}).join('  '))
  // An hour with no known tune has many more chances of a fluke.
  const long=absent.flatMap(c=>c.windows).map((w,i)=>({...w,start:i*1000})),r=rank(long)
  console.log('one stream of',long.length,'windows with nothing to find:',r.state,r.candidates.map(t=>t.label+' '+t.confidence.toFixed(2)).join(', '))
  // Ten-minute sessions of clips in random order, so every tune has neighbours. Clips repeat between sessions.
  const g=random(5),pool=part.filter(c=>c.windows.length);let tunes=0,hit=0,said=0,bad=0
  for(let i=0;i<100;i++){
   const w=[],who=[];while(w.length<120){const c=g.pick(pool);for(const x of c.windows){w.push({...x,start:w.length*1000});who.push(c)}}
   const list=rank(w,{limit:60}).candidates.filter(t=>t.confidence>=bands.match),live=new Set(who.filter(c=>c.kind==='present').map(c=>c.tid))
   tunes+=live.size;hit+=list.filter(t=>live.has(t.tid)).length;said+=list.length;bad+=list.filter(t=>!live.has(t.tid)).length
  }
  console.log('sessions of 120 windows: tunes found at the match level',pct(hit,tunes),'wrong among those named',pct(bad,said))
 }
 let count=0,order=0,found=0,many=0,errors=[]
 for(const c of sets){
  const s=sections({windows:c.windows,groups:c.groups,events:c.events,samples:c.samples}),ids=s.map(v=>v.candidates[0]?.tid)
  count+=s.length===c.parts.length;order+=ids.join()===c.parts.map(p=>p.tid).join();many+=c.parts.length
  for(const p of c.parts){const v=s.find(v=>v.candidates[0]?.tid===p.tid&&v.start<p.end&&v.end>p.start);if(v){found++;if(p.start)errors.push(Math.abs(v.start-p.start)/200)}}
 }
 errors.sort((a,b)=>a-b)
 console.log('\nsets: section count right',pct(count,sets.length),'tunes right and in order',pct(order,sets.length),'tunes found',pct(found,many),'start error s: median',errors[errors.length>>1],'worst',errors.at(-1))
}
