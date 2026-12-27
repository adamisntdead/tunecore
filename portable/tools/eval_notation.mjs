// Round trip benchmark. Catalogue tune, simulated performance, notate, abcjs, score.
// node tools/eval_notation.mjs ff.json [--split dev|test] [--n 300] [--seed 1] [--audio] [--each] [--dump dir] [--wasm file]
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {catalogue,read,split,perform,written,compare,key,random,TICK} from './tunes.mjs'
import {open} from '../bindings/web/engine.mjs'
import {synth} from './synth.mjs'
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i<0?d:process.argv[i+1]},flag=k=>process.argv.includes('--'+k)
const which=arg('split','dev'),N=+arg('n',300),seed=+arg('seed',1),audio=flag('audio')
const e=await open(readFileSync(arg('wasm',new URL('../target/wasm32-unknown-unknown/release/tunecore.wasm',import.meta.url))))
// Try constants on a build with the train feature: --knobs 6,8,0.2
if(arg('knobs')){const b=readFileSync(new URL('../src/metre.bin',import.meta.url)),w=new Float32Array(b.buffer.slice(b.byteOffset+14848,b.byteOffset+b.length));e.call({op:'weights'},Float32Array.from([...w,...arg('knobs').split(',').map(Number)]))}
const r=random(seed),pool=catalogue(process.argv[2]).filter(s=>split(s.tune_id)===which)
const sets={},add=(name,o)=>{(sets[name]||=[]).push(o)}
const mean=(v,f)=>v.reduce((a,x)=>a+f(x),0)/v.length,pc=x=>(100*x).toFixed(1).padStart(5)
const same=(a,b)=>a===b||[a,b].sort().join()==='12/8,6/8'
let done=0,ms=0,worst=0,warn=0,mis=0,checked=0,bad=0,crash=0
// Tracking is slow, so --keep file saves its results between runs.
const keep=arg('keep'),kept=keep&&existsSync(keep)?JSON.parse(readFileSync(keep)):{}
const track=x=>{const up=x.up;e.call({op:'start'});for(let i=0;i<x.length;i+=12000)e.call({op:'push'},x.subarray(i,i+12000));const {events,pulse_frames,ornaments,strikes}=e.call({op:'finish'});return {events,pulse_frames,ornaments,strikes,up}}
const seen=new Set()
while(done<N&&pool.length){
 const s=pool.splice(Math.floor(r()*pool.length),1)[0]
 if(seen.has(s.tune_id))continue
 const ref=read(s);if(!ref)continue
 seen.add(s.tune_id);done++
 const p=perform(s,ref,seed*1e6+done,{length:audio?35:0})
 let ev=p.events,pulse=p.pulse,marks=p.marks,strikes=null,tracked=null
 if(audio){
  const d=kept[s.sid]||={...track(synth(p,seed*1e6+done))}
  ev=d.events;pulse=d.pulse_frames;marks=d.ornaments;strikes=d.strikes;p.truth.forEach(n=>n.m+=d.up)
 }
 const k=key(s.mode),tonic=(k.tonic+p.shift+12)%12,sig=(k.sig+p.shift+12)%12
 const runs={blind:{},hint:{hint:{meter:s.meter,dance:s.dance,mode:'C Db D Eb E F F# G Ab A Bb B'.split(' ')[tonic]+k.mode}},forced:{meter:s.meter}}
 for(const [name,o] of Object.entries(runs)){
  if(arg('only',name)!==name)continue
  const t=performance.now();let out
  try{out=e.call({op:'notate',events:ev,pulse_frames:pulse,...(marks?{ornaments:marks}:{}),strikes,title:'Sé '+s.title+' 🎻',...o})}catch(x){crash++;console.error('FAIL',s.sid,x.message);if(!/^[a-z_]+$/.test(x.message))throw x;continue}
  const dt=performance.now()-t;ms+=dt;worst=Math.max(worst,dt)
  const w=written(out.abc),g=key(out.mode),c=compare(p.truth,w.notes,ref.full),l=compare(p.truth,w.notes,ref.full,true)
  warn+=w.warnings.length>0;bad+=w.bad>0
  if(w.warnings.length&&flag('each'))console.log(w.warnings[0],out.abc)
  // Offsets must select the same written notes as abcjs does.
  const spans=w.spans;checked+=spans.length
  if(spans.length!==out.notes.length)mis+=Math.abs(spans.length-out.notes.length)
  spans.forEach(([a,b,m],i)=>{const n=out.notes[i];if(!n||n[0]<a||n[1]>b||(m!==null&&(m-n[4])%12)||!/^~?[_^=]*[A-Ga-g][,']*[\d/]*$/.test(out.abc.slice(n[0],n[1])))mis++})
  const oct=w.notes.length&&out.octave?out.octave*12:0
  const row={dance:s.dance,sid:s.sid,metre:out.meter===s.meter,like:same(out.meter,s.meter),got:out.meter,key:g.tonic===tonic&&g.mode===k.mode,sig:g.sig===sig,tonic:g.tonic===tonic,phase:c.phase>=.7,share:c.phase,offset:c.offset,err:c.err,loose:l.err,pitch:c.pitch,rests:w.rests/w.notes.length,ratio:out.pulse/(p.q),mode:out.mode,want:s.mode+(p.shift<0?'':'+')+p.shift}
  add(name,row)
  if(flag('each'))console.log(name,JSON.stringify(row))
  if(arg('dump')&&name==='blind'){mkdirSync(arg('dump'),{recursive:true});writeFileSync(arg('dump')+'/'+done+'.json',JSON.stringify({s,ref:p.truth,ev,pulse,marks,out,row,q:p.q}))}
 }
}
if(keep)writeFileSync(keep,JSON.stringify(kept))
console.log(`${which} n=${done} seed=${seed} ${audio?'audio':'events'} calls=${checked?Object.values(sets).flat().length:0} mean ${(ms/done/3).toFixed(1)} ms, worst ${worst.toFixed(0)} ms, warnings ${warn}, uneven bars ${bad}, offset faults ${mis}/${checked}, errors ${crash}`)
console.log('                metre  (6=12) key  signat phase  NER   NER*  pitch  rest')
const line=(n,v)=>console.log(n.padEnd(15),pc(mean(v,x=>x.metre)),pc(mean(v,x=>x.like)),pc(mean(v,x=>x.key)),pc(mean(v,x=>x.sig)),pc(mean(v,x=>x.phase)),pc(mean(v,x=>x.err)),pc(mean(v,x=>x.loose)),pc(mean(v,x=>x.pitch)),pc(mean(v,x=>x.rests)),v.length)
for(const [n,v] of Object.entries(sets)){line(n,v)
 if(!flag('brief')&&n!=='forced')for(const d of [...new Set(v.map(x=>x.dance))])line('  '+d,v.filter(x=>x.dance===d))}
const conf={};for(const x of sets.blind)if(!x.metre)conf[x.dance+' → '+x.got]=(conf[x.dance+' → '+x.got]||0)+1
console.log('metre errors',conf)
const off={};for(const x of sets.blind)if(x.metre&&!x.phase)off[x.dance+' '+x.offset]=(off[x.dance+' '+x.offset]||0)+1
console.log('phase errors',off)
