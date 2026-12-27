// Developer tool. Fits the evidence weights at the end of src/metre.bin on simulated performances of the training tunes.
// cargo build --release --lib --target wasm32-unknown-unknown --features train --target-dir DIR
// node tools/fit_notation.mjs ff.json DIR/wasm32-unknown-unknown/release/tunecore.wasm [--n 3000] [--jobs 6] [--seed 7] [--heard 0.3]
import {readFileSync,writeFileSync} from 'node:fs'
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {catalogue,read,split,perform,random,key,TICK,BAR} from './tunes.mjs'
import {open} from '../bindings/web/engine.mjs'
import {synth} from './synth.mjs'
const HEAD=14848,KEYS=528,VIEWS=20,SIZE=KEYS+12*VIEWS,BIN=new URL('../src/metre.bin',import.meta.url)
const METRE=['4/4','6/8','4/4','2/4','3/4','9/8','12/8','4/4','4/4','4/4','3/4','3/2'],MODES=['major','minor','dorian','mixolydian']
if(!isMainThread){
 const {path,wasm,stage,n,seed,heard,weights}=workerData
 const e=await open(readFileSync(wasm)),r=random(seed),pool=catalogue(path).filter(s=>split(s.tune_id)==='train'),out=[]
 e.call({op:'weights'},Float32Array.from(weights))
 const rare=new Set(['three-two','mazurka','slide','strathspey','march','slip jig','barndance','waltz','polka','hornpipe'])
 while(out.length<n){
  const s=pool[Math.floor(r()*pool.length)];if(stage==='metre'&&!rare.has(s.dance)&&r()<.35)continue
  const ref=read(s);if(!ref)continue
  const p=perform(s,ref,Math.floor(r()*2**31),{length:Math.exp(2.2+2.4*r())});if(p.events.length<12)continue
  // A share of the takes goes through audio and the tracker, to learn its mistakes too.
  if(r()<heard&&p.events.at(-1)[1]<9000){
   const x=synth(p,Math.floor(r()*2**31));e.call({op:'start'});for(let i=0;i<x.length;i+=12000)e.call({op:'push'},x.subarray(i,i+12000))
   const o=e.call({op:'finish'});if(o.events.length<12)continue
   p.events=o.events;p.pulse=o.pulse_frames;p.marks=o.ornaments;p.strikes=o.strikes
  }
  const k=key(s.mode),y=((k.tonic+p.shift+12)%12)*4+MODES.indexOf(k.mode)
  const o=e.call({op:'notate',stage,events:p.events,pulse_frames:p.pulse,...(p.marks?{ornaments:p.marks}:{}),strikes:p.strikes})
  if(stage!=='metre'){out.push({y,h:o.colours});continue}
  // The right answer has the written metre and puts most notes where the score does.
  const x=[]
  for(const {c,at,views} of o){
   const votes=new Map,B=BAR[METRE[c]];let j=0,all=0
   if(METRE[c]===s.meter)for(const [a,q] of at){
    while(j+1<p.truth.length&&Math.abs(p.truth[j+1].on-a)<=Math.abs(p.truth[j].on-a))j++
    const t=p.truth[j].t/TICK;all++
    if(Math.abs(p.truth[j].on-a)<16&&t%1===0){const v=((t-q)%B+B)%B;votes.set(v,(votes.get(v)||0)+1)}
   }
   views.forEach((f,i)=>x.push({c,f,ok:(votes.get(i)||0)>.6*all&&all>0}))
  }
  if(x.some(v=>v.ok))out.push({x,dance:s.dance})
  else out.push({miss:s.dance})
 }
 parentPort.postMessage(out)
}else{
 const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i<0?d:+process.argv[i+1]},n=arg('n',3000),jobs=arg('jobs',6),seed=arg('seed',7),heard=arg('heard',.3)
 const old=readFileSync(BIN),W=new Float64Array(SIZE)
 if(old.length===HEAD+4*SIZE)for(let i=0;i<SIZE;i++)W[i]=old.readFloatLE(HEAD+4*i)
 const save=()=>{const b=Buffer.alloc(HEAD+4*SIZE);old.copy(b,0,0,HEAD);W.forEach((x,i)=>b.writeFloatLE(x,HEAD+4*i));writeFileSync(BIN,b)}
 const gather=(stage,seed)=>Promise.all(Array.from({length:jobs},(_,i)=>new Promise((ok,no)=>{const w=new Worker(new URL(import.meta.url),{workerData:{path:process.argv[2],wasm:process.argv[3],stage,n:Math.ceil(n/jobs),seed:seed*1000+i,heard,weights:Array.from(W)}});w.on('message',ok);w.on('error',no)}))).then(v=>v.flat())
 // Softmax regression by Adam. score(sample) lists [candidate features as (index, value) pairs, correct].
 const fit=(data,from,size,l2,steps,rate)=>{
  const w=W.subarray(from,from+size),m=new Float64Array(size),v=new Float64Array(size),test=data.length*.85|0
  const pass=(rows,g)=>{let hit=0,loss=0
   for(const s of rows){
    const z=s.map(c=>{let x=0;for(let i=0;i<c.i.length;i++)x+=w[c.i[i]]*c.v[i];return x}),top=Math.max(...z),e=z.map(x=>Math.exp(x-top)),sum=e.reduce((a,b)=>a+b)
    let good=0;s.forEach((c,i)=>{if(c.ok)good+=e[i]});loss-=Math.log(Math.max(good/sum,1e-12));if(s[z.indexOf(top)].ok)hit++
    if(g)s.forEach((c,i)=>{const d=e[i]/sum-(c.ok?e[i]/good:0);if(Math.abs(d)>1e-6)for(let j=0;j<c.i.length;j++)g[c.i[j]]+=d*c.v[j]})
   }
   return [(100*hit/rows.length).toFixed(1),(loss/rows.length).toFixed(3)]}
  const train=data.slice(0,test),held=data.slice(test)
  for(let k=1;k<=steps;k++){
   const g=new Float64Array(size),b=[];for(let i=0;i<256;i++)b.push(train[Math.random()*train.length|0])
   pass(b,g)
   for(let i=0;i<size;i++){const x=g[i]/256+l2(i,w)
    m[i]=.9*m[i]+.1*x;v[i]=.999*v[i]+.001*x*x;w[i]-=rate*(1-.8*k/steps)*m[i]/(1-.9**k)/(Math.sqrt(v[i]/(1-.999**k))+1e-8)}
   if(k%(steps/4)===0)console.log('  step',k,'fit',...pass(train),'held',...pass(held))
  }
 }
 const colours=(d,kinds)=>d.map(({y,h})=>{const out=[];for(let t=0;t<12;t++)for(let m=0;m<4;m++){const i=[],v=[];for(let k=0;k<kinds;k++)for(let p=0;p<12;p++){const x=h[k][(p+t)%12];if(x){i.push((k*4+m)*12+p);v.push(x)}}out.push({i,v,ok:y===t*4+m})}return out})
 const flat=(i,w)=>3e-4*w[i]
 console.log('key before bars');fit(colours(await gather('key',seed),4),0,192,flat,1200,.05);save()
 console.log('metre and phase')
 const d=await gather('metre',seed+1),miss={};d.filter(x=>x.miss).forEach(x=>miss[x.miss]=(miss[x.miss]||0)+1);console.log('  no right candidate',miss)
 const rows=d.filter(x=>x.x).map(s=>s.x.map(({c,f,ok})=>({i:f.map((_,i)=>c*VIEWS+i),v:f,ok})))
 // Pull each class towards the mean of all, except its bias.
 fit(rows,KEYS,12*VIEWS,(i,w)=>{const k=i%VIEWS;if(k===19)return 1e-4*w[i];let a=0;for(let c=0;c<12;c++)a+=w[c*VIEWS+k];return 2e-3*(w[i]-a/12)+1e-4*w[i]},2400,.03);save()
 for(let k=0;k<VIEWS;k++)console.log('  view',k,Array.from({length:12},(_,c)=>W[KEYS+c*VIEWS+k].toFixed(2)).join(' '))
 console.log('key after bars');fit(colours(await gather('bars',seed+2),7),192,336,flat,1600,.05);save()
}
