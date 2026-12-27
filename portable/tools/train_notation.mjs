// Developer tool. Counts rhythm and melody by position in the bar over the training tunes and starts src/metre.bin.
// node tools/train_notation.mjs ff.json
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {catalogue,read,split,key,TICK,BAR} from './tunes.mjs'
export const CLASS=['reel','jig','hornpipe','polka','waltz','slip jig','slide','march','barndance','strathspey','mazurka','three-two']
const METRE=['4/4','6/8','4/4','2/4','3/4','9/8','12/8','4/4','4/4','4/4','3/4','3/2']
const R=25,step=TICK/6
const new3=(n,m,v)=>Array.from({length:12},()=>Array.from({length:n},()=>new Float64Array(m).fill(v)))
const rhythm=new3(12,R,0),degree=new3(12,12,0),leap=new3(12,7,0),first=new3(1,12,0)
const pcs=Array.from({length:4},()=>new Float64Array(12).fill(1)),finals=Array.from({length:4},()=>new Float64Array(12).fill(1)),down=Array.from({length:4},()=>new Float64Array(12).fill(1))
const modes=['major','minor','dorian','mixolydian'],prior=new Float64Array(12),keys=new Float64Array(4)
const bucket=x=>x===0?0:Math.abs(x)<3?(x>0?1:2):Math.abs(x)<6?(x>0?3:4):x>0?5:6
const LAGS=[2,4,8,16],cube=(...n)=>n.length===1?new Float64Array(n[0]):Array.from({length:n[0]},()=>cube(...n.slice(1)))
const phraseR=cube(12,12,8,3),phraseD=cube(12,12,8,3),turnA=cube(12,4,12),turnB=cube(12,4,12),final=cube(12,1,12)
const seen={};let used=0,odd=0
for(const s of catalogue(process.argv[2])){
 if(split(s.tune_id)!=='train')continue
 seen[s.tune_id]=(seen[s.tune_id]||0)+1
 if(seen[s.tune_id]>8)continue
 const r=read(s),c=CLASS.indexOf(s.dance);if(!r||c<0)continue
 const k=key(s.mode),mo=modes.indexOf(k.mode),n=r.notes,w=1/Math.sqrt(1+seen[s.tune_id])
 if(n.some(v=>v.t%step)){odd++;continue}
 used++;prior[c]+=w/ n.length*200;keys[mo]+=w
 first[c][0][Math.floor((n[0].t%r.full)/TICK)]+=w
 for(let i=0;i+1<n.length;i++){
  const t=n[i].t,p=(t%r.full)/step,q=Math.floor(p/6),f=p%6,d=(n[i+1].t-t)/step,pc=(n[i].m-k.tonic+144)%12
  pcs[mo][pc]+=w*Math.min(n[i].d/TICK,4)
  if(p===0)down[mo][pc]+=w
  if(f===0){
   if(i)leap[c][q][bucket(n[i].m-n[i-1].m)]+=w
   degree[c][q][pc]+=w
   let z
   if(d%6===0)z=Math.min(16,d/6)-1
   else if(d===3)z=16;else if(d===9)z=17;else if(d%6===3)z=18;else if(d===4)z=19;else if(d===2)z=20;else continue
   rhythm[c][q][z]+=w
  }else if(f===3)rhythm[c][q][d===3?21:d===6?22:d===9?23:24]+=w
 }
 // Where in an eight bar part long notes and tonics fall.
 let at=0
 for(let i=0;i<n.length;i++){
  while(r.parts[at+1]<=n[i].t)at++
  const t=n[i].t,q=(t%r.full)/TICK;if(q%1)continue
  const b=((Math.floor(t/r.full)-Math.floor((r.parts[at]||0)/r.full))%8+8)%8,d=((n[i+1]?.t??t+n[i].d)-t)/TICK,pc=(n[i].m-k.tonic+144)%12
  phraseR[c][q][b][d>2?2:d>1?1:0]+=w;phraseD[c][q][b][pc===0?0:pc===7?1:2]+=w
 }
 // Where repeated material starts and stops.
 const cells=[];for(let i=0,t=0;t<n.at(-1).t;t+=TICK){while(n[i+1]?.t<=t)i++;cells.push(n[i].t<=t?n[i].m:0)}
 const B=r.full/TICK
 LAGS.forEach((lag,l)=>{let run=0;for(let t=0;t+lag*B<cells.length;t++){if(cells[t]&&cells[t]===cells[t+lag*B]){run++;if(run===5&&t>4)turnA[c][l][(t-4)%B]+=w}else{if(run>4)turnB[c][l][t%B]+=w;run=0}}})
 final[c][0][Math.floor(n.at(-1).t%r.full/TICK)]+=w
 finals[mo][(n.at(-1).m-k.tonic+144)%12]+=w
}
const out=[],byte=v=>out.push(Math.max(0,Math.min(255,Math.round(v))))
const norm=(v,a)=>{const t=v.reduce((x,y)=>x+y,0)+a*v.length;return Array.from(v,x=>(x+a)/t)}
// Costs are −20 ln p. Lifts are 128 + 40 ln(p / mean p).
{const p=norm(prior,.1);p.forEach(x=>byte(-20*Math.log(x)))}
for(let c=0;c<12;c++)for(let q=0;q<12;q++){
 norm(rhythm[c][q].slice(0,21),.05).forEach(x=>byte(-20*Math.log(x)))
 norm(rhythm[c][q].slice(21),.5).forEach(x=>byte(-20*Math.log(x)))
}
for(const [tab,m] of [[degree,12],[leap,7]])for(let c=0;c<12;c++){
 const all=norm(tab[c].reduce((a,v)=>a.map((x,i)=>x+v[i]),new Float64Array(m)),1)
 for(let q=0;q<12;q++){const t=tab[c][q].reduce((x,y)=>x+y,0);tab[c][q].forEach((x,i)=>byte(128+40*Math.log((x+60*all[i])/(t+60)/all[i])))}
}
for(let c=0;c<12;c++)norm(first[c][0],.2).forEach(x=>byte(-20*Math.log(x)))
for(const t of [pcs,finals,down])for(const v of t)norm(v,.5).forEach(x=>byte(-20*Math.log(x)))
norm(keys,1).forEach(x=>byte(-20*Math.log(x)))
for(const tab of [phraseR,phraseD])for(let c=0;c<12;c++)for(let q=0;q<12;q++){
 const all=norm(tab[c][q].reduce((a,v)=>a.map((x,i)=>x+v[i]),new Float64Array(3)),1)
 for(let b=0;b<8;b++){const t=tab[c][q][b].reduce((x,y)=>x+y,0);tab[c][q][b].forEach((x,i)=>byte(128+40*Math.log((x+40*all[i])/(t+40)/all[i])))}
}
for(const tab of [turnA,turnB,final])for(let c=0;c<12;c++)for(const v of tab[c]){const B=BAR[METRE[c]];const t=v.reduce((x,y)=>x+y,0);v.forEach((x,q)=>byte(q<B?128+40*Math.log((x+3)/(t+3*B)*B):0))}
// Fitted weights follow the counts. tools/fit_notation.mjs refreshes them.
{const f=new URL('../src/metre.bin',import.meta.url),b=Buffer.alloc(out.length+3072);b.set(out);if(existsSync(f)&&readFileSync(f).length===b.length)readFileSync(f).copy(b,out.length,out.length);writeFileSync(f,b)}
console.log({used,odd,bytes:out.length})
const show=(v)=>Array.from(v,x=>x.toFixed(2)).join(' ')
console.log('prior',show(norm(prior,0)),'modes',show(norm(keys,0)))
for(let c=0;c<12;c++)console.log(CLASS[c],'first',show(norm(first[c][0],0)))
for(let i=0;i<4;i++)console.log(modes[i],'final',show(norm(finals[i],0)),'\n pcs',show(norm(pcs[i],0)))
