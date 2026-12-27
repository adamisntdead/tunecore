/** Turns window picks into ranked tunes and sections. Pure, no DOM, no engine. */
const floor=.72,gap=.12,frame=1000
/* Logistic fit and cuts from portable/tools/calibrate.mjs on 385 generated clips and checked on 385
   others, split by tune, plus 50 made-up sets. They came from an earlier build of the engine; a refit on the current one
   gives nearly the same words, so they stand.
   No real recording was used. Slopes are shrunk by a fifth to stay on the cautious side, and the result is a ranking
   aid with a word attached, so never show it as a percentage. Results: portable/tests/results/evidence.txt */
export const model={bias:-8.37,w:[3.96,2.13,8.66,1.37,.79,.49,-1.04]}
export const bands={match:.75,none:.2,Strong:.9,Likely:.6,Possible:.25}
const label=c=>['Strong','Likely','Possible'].find(k=>c>=bands[k])||'Weak'
/** Worth of one pick: how far it clears an unrelated tune, and the next different one. */
const worth=(s,rival)=>s-floor+.5*Math.max(-.4,Math.min(.4,s-rival))
const rival=(picks,tid)=>{let v=.5;for(const p of picks)if(p.tid!==tid&&p.score>v)v=p.score;return v}
/** Best stretch of windows for every tune heard. Elsewhere in a set it may be absent without losing ground. */
function stretches(windows){
 const by=new Map()
 windows.forEach((w,i)=>{for(const p of w.picks){
  const e=worth(p.score,rival(w.picks,p.tid));let t=by.get(p.tid)
  if(!t)by.set(p.tid,t={tid:p.tid,run:0,from:i,last:i,sum:-9,a:i,b:i})
  t.run-=gap*Math.max(0,i-t.last-1)
  if(t.run<=0){t.run=0;t.from=i}
  t.run+=e;t.last=i
  if(t.run>t.sum){t.sum=t.run;t.a=t.from;t.b=i}
 }})
 return [...by.values()].sort((x,y)=>y.sum-x.sum)
}
/** Evidence for one tune over its stretch: peak, mean, mean lead, share of firsts, length, hold of one key, and
 *  neighbouring windows that heard a melody but not this tune. Windows overlap by half, so a real tune seldom stops dead. */
function measure(windows,{tid,a,b}){
 const n=b-a+1,starts=[],votes=new Map(),keys=new Map()
 let peak=0,mean=0,lead=0,first=0,hits=0
 for(let i=a;i<=b;i++){
  const w=windows[i],p=w.picks.find(p=>p.tid===tid)
  if(!p){mean+=.5;lead-=.1;continue}
  const d=p.score-rival(w.picks,tid)
  hits++;starts.push(w.start);peak=Math.max(peak,p.score);mean+=p.score;lead+=Math.max(-.4,Math.min(.4,d));first+=d>0
  const k=p.sid+' '+p.shift,v=votes.get(k)||{n:0,p};v.n+=p.score;votes.set(k,v)
  keys.set(p.shift,(keys.get(p.shift)||0)+1)
 }
 const held=Math.max(...keys.values()),alone=!!windows[a-1]?.picks.length+!!windows[b+1]?.picks.length
 return {x:[peak,mean/n,lead/n,first/n,Math.log2(1+n),held>1?1:0,alone],starts,pick:[...votes.values()].reduce((m,v)=>v.n>m.n?v:m).p,score:peak}
}
export const chance=x=>1/(1+Math.exp(-model.bias-x.reduce((s,v,i)=>s+v*model.w[i],0)))
export function rows(windows,limit=6){
 return stretches(windows).slice(0,2*limit).map(t=>({...t,...measure(windows,t)}))
}
/** Ranked tunes for the windows so far, best first, one per tune id. Cheap enough for every update of a long recording. */
export function rank(windows,{limit=6}={}){
 const list=rows(windows??[],limit).map(({pick:{tid,sid,title,mode,meter,dance,shift},...r})=>({tid,sid,title,mode,meter,dance,shift,score:r.score,confidence:chance(r.x),starts:r.starts,sum:r.sum,a:r.a,b:r.b}))
 list.sort((x,y)=>y.confidence-x.confidence||y.sum-x.sum)
 // Two tunes heard over the same stretch cannot both be likely.
 list.forEach((y,i)=>{for(const x of list.slice(0,i))if(x.a<=y.b&&y.a<=x.b&&Math.min(x.b,y.b)-Math.max(x.a,y.a)>=(y.b-y.a)/2)y.confidence=Math.min(y.confidence,1-x.confidence)})
 const candidates=list.sort((x,y)=>y.confidence-x.confidence||y.sum-x.sum).slice(0,limit).map(({sum,a,b,...c})=>({...c,label:label(c.confidence)}))
 const top=candidates[0]?.confidence??0
 return {state:top>=bands.match?'match':top>=bands.none?'unsure':'none',candidates}
}
/** Most likely run of tunes: [first window, last window, tid or null]. */
function runs(windows){
 const change=.45,alive=new Map([[null,{v:0,path:null}]]),n=windows.length
 let best=null
 for(let i=0;i<n;i++){
  const {picks}=windows[i],top=[...alive].reduce((m,x)=>x[1].v>m[1].v?x:m),here=new Map(picks.map(p=>[p.tid,worth(p.score,rival(picks,p.tid))]))
  for(const tid of here.keys())if(!alive.has(tid))alive.set(tid,{v:-1e9})
  for(const [tid,s] of alive){
   const gain=tid===null?0:here.get(tid)??-gap,jump=top[1].v-change
   if(top[0]!==tid&&jump>s.v){s.path={tid,from:i,prev:top[1].path};s.v=jump}
   s.path??={tid,from:i,prev:null}
   s.v+=gain
  }
  best=[...alive].reduce((m,x)=>x[1].v>m[1].v?x:m)[1]
  // Anything this far behind can start again through a change.
  for(const [tid,s] of alive)if(tid!==null&&s.v<best.v-2*change)alive.delete(tid)
 }
 const out=[];let end=n-1
 for(let p=best?.path;p;p=p.prev){out.unshift([p.from,end,p.tid]);end=p.from-1}
 return out
}
/** Sections of a finished document: tunes in a set, with untitled music between them kept as its own section. */
export function sections(doc,{limit=6}={}){
 const windows=doc.windows??[],end=Math.max(1,Math.ceil((doc.samples??0)/60)||windows.at(-1)?.start+2*frame||1)
 const whole=()=>[{start:0,end,...rank(windows,{limit})}]
 if(!doc.groups?.length)return whole()
 let list=runs(windows).map(([a,b,tid])=>({a,b,tid,heard:windows.slice(a,b+1).filter(w=>w.picks.length).length}))
 // A lone window between two tunes is the change itself. Longer stretches count if most of them held a melody.
 list=list.filter(s=>s.tid!==null?s.b>s.a||rank(windows.slice(s.a,s.b+1)).state==='match':s.b-s.a>=3&&s.heard*2>s.b-s.a+1)
 list=list.reduce((out,s)=>{const p=out.at(-1);if(p&&s.tid!==null&&p.tid===s.tid&&s.a-p.b<=8)p.b=s.b;else out.push(s);return out},[])
 if(list.length<2)return whole()
 const onset=t=>{let best=t,d=101;for(const e of doc.events??[]){const v=Math.abs(e[0]-t);if(v<d){d=v;best=e[0]}else if(e[0]>t+100)break}return best}
 const edge=i=>onset(i*frame+frame/2)
 return list.map((s,i)=>{
  const p=list[i-1],q=list[i+1]
  const start=!p?s.a<=3?0:edge(s.a):s.a-p.b<=4?edge((s.a+p.b+1)/2):edge(s.a)
  const stop=!q?windows.length-1-s.b<=3?end:edge(s.b+1):q.a-s.b<=4?edge((q.a+s.b+1)/2):edge(s.b+1)
  return {start,end:Math.max(start+1,stop),...rank(windows.slice(s.a,s.b+1),{limit})}
 })
}
