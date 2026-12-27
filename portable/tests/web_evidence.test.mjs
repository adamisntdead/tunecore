/** Ranking and sections. Real engine picks for synthetic sets, plus hand-made windows. Run with node --test. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rank,sections,bands} from '../../web/evidence.mjs'
const data=JSON.parse(readFileSync(new URL('evidence.json',import.meta.url)))
const pick=([tid,sid,shift,score])=>({tid,sid,shift,score,title:'tune '+tid,mode:'Dmajor',meter:'4/4',dance:'reel'})
const windows=list=>list.map((w,i)=>({start:i*1000,picks:w.map(pick)}))
const doc=c=>({windows:windows(c.windows),groups:Array.from({length:c.groups},()=>({})),events:c.events,samples:c.samples})
const flat=(n,...picks)=>Array.from({length:n},()=>picks)
/** n windows of unrelated picks, a different tune each time. */
let serial=5000
const stray=n=>Array.from({length:n},()=>[.74,.68,.66].map(s=>[String(serial++),String(serial),0,s]))

test('nothing heard',()=>{
 for(const v of [undefined,[],windows([[],[],[]])])assert.deepEqual(rank(v),{state:'none',candidates:[]})
 for(const v of [{},{windows:[],groups:[],samples:0}]){const s=sections(v);assert.equal(s.length,1);assert.equal(s[0].state,'none');assert.ok(s[0].end>s[0].start)}
})
test('a tune that keeps leading is a match, listed once with every start',()=>{
 const r=rank(windows(flat(4,['1','11',2,1.05],['2','22',0,.7],['3','33',5,.66])))
 assert.equal(r.state,'match');assert.equal(r.candidates[0].tid,'1');assert.equal(r.candidates[0].label,'Strong')
 assert.deepEqual(r.candidates[0].starts,[0,1000,2000,3000])
 assert.equal(new Set(r.candidates.map(t=>t.tid)).size,r.candidates.length)
 assert.deepEqual(Object.keys(r.candidates[0]).sort(),['confidence','dance','label','meter','mode','score','shift','sid','starts','tid','title'].sort())
})
test('confidence is bounded, ordered and agrees with its label and state',()=>{
 for(const c of [data.three,data.two]){const w=windows(c.windows)
  for(let k=1;k<=w.length;k++){const {state,candidates:t}=rank(w.slice(0,k))
   t.forEach((x,i)=>{assert.ok(x.confidence>=0&&x.confidence<=1);if(i)assert.ok(x.confidence<=t[i-1].confidence)
    assert.equal(x.label,['Strong','Likely','Possible'].find(l=>x.confidence>=bands[l])||'Weak')})
   assert.equal(state,!t[0]||t[0].confidence<bands.none?'none':t[0].confidence>=bands.match?'match':'unsure')}}
})
test('more agreeing windows never lower a clear lead',()=>{
 let last=0;for(let n=1;n<9;n++){const c=rank(windows(flat(n,['1','11',0,.95],['2','22',0,.7]))).candidates[0].confidence;assert.ok(c>=last);last=c}
})
test('two tunes level on the same music are not both likely',()=>{
 const r=rank(windows(flat(5,['1','11',0,.98],['2','22',0,.97])))
 assert.ok(r.candidates[0].confidence+r.candidates[1].confidence<=1+1e-9);assert.notEqual(r.candidates[1].label,'Strong')
})
test('the setting and key come from the same pick, by vote',()=>{
 const t=rank(windows([[['1','11',2,.9]],[['1','12',3,.99]],[['1','11',2,.95]]])).candidates[0]
 assert.equal(t.sid,'11');assert.equal(t.shift,2);assert.equal(t.score,.99)
})
test('unrelated picks do not become a match, even over an hour',()=>assert.notEqual(rank(windows(stray(719))).state,'match'))
test('a tune in the middle of an hour of strays is still found',()=>{
 const w=[...stray(300),...flat(6,['1','11',0,1.05],['2','22',0,.7]),...stray(300)]
 const r=rank(windows(w));assert.equal(r.candidates[0].tid,'1');assert.equal(r.state,'match');assert.equal(r.candidates[0].starts[0],300000)
})
test('limit and input are respected',()=>{
 const w=windows(data.three.windows),copy=JSON.stringify(w);assert.equal(rank(w,{limit:2}).candidates.length,2);sections(doc(data.three));assert.equal(JSON.stringify(w),copy)
})
test('an hour ranks quickly enough for every update',()=>{
 const w=windows(Array.from({length:719},(_,i)=>i%9<6?data.three.windows[i%23]:stray(1)[0]))
 rank(w);const t=performance.now();for(let i=0;i<20;i++)rank(w)
 assert.ok((performance.now()-t)/20<50)
})
for(const name of ['two','three'])test('real picks: a set of '+name+' is split near each change',()=>{
 const c=data[name],s=sections(doc(c));assert.deepEqual(s.map(v=>v.candidates[0].tid),c.parts.map(p=>p[0]))
 assert.equal(s[0].start,0);assert.equal(s.at(-1).end,Math.ceil(c.samples/60))
 s.forEach((v,i)=>{assert.ok(v.end>v.start);if(i){assert.ok(v.start>=s[i-1].end);assert.ok(Math.abs(v.start-c.parts[i][1])<=1000,'change '+i+' off by '+(v.start-c.parts[i][1]))}})
})
const A=['1','11',0,1],B=['2','22',0,1],x=['9','99',0,.66],groups=[{}],set=w=>sections({windows:windows(w),groups,samples:(w.length+1)*60000,events:[]})
test('fragments of one tune are joined',()=>{
 const s=set([...flat(5,A,x),...stray(2),...flat(5,A,x),...flat(5,B,x)]);assert.deepEqual(s.map(v=>v.candidates[0].tid),['1','2'])
})
test('an unknown tune between two known ones keeps its place',()=>{
 const s=set([...flat(6,A,x),...stray(7),...flat(6,B,x)]);assert.equal(s.length,3);assert.equal(s[0].candidates[0].tid,'1');assert.notEqual(s[1].state,'match');assert.equal(s[2].candidates[0].tid,'2')
})
test('without groups the whole recording still has candidates',()=>{
 const s=sections({windows:windows([[['1','11',0,.8]]]),groups:[],samples:600000});assert.equal(s.length,1);assert.equal(s[0].start,0);assert.equal(s[0].end,10000);assert.equal(s[0].candidates[0].tid,'1')
})
