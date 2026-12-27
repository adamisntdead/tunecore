/** Carry hand corrections over when a recording is written out again with other bar lines.
 *  Notes are [first frame, last frame, pitch, length] as `sounded` in score.mjs gives them. A fix is [first, last, notes that take its place]. */

/** What changed between the notes as they were written out and as they read now. Written lengths are not compared. */
export function fixes(before,after){
 const now=after.map(n=>[...n]),out=[]
 // A note added by hand was never played: it shares the time of the note before it, or fills the gap that follows.
 for(let i=0;i<now.length;i++)if(now[i][0]==null){
  let j=i;while(j<now.length&&now[j][0]==null)j++
  const last=now[i-1],next=now[j],run=now.slice(i,j)
  if(!last&&!next)return []
  let from=last?last[1]:Math.max(0,next[0]-30*run.length),to=next?next[0]:from+30*run.length,share=run
  if(to-from<16*run.length){
   let a=last?i-1:i,b=last||!next?j:j+1
   // A note needs an eighth of a second, or it would be read as an ornament.
   while(b-a<run.length+4&&spread(now,a,b)<25&&(now[a-1]||now[b]))now[b]&&(!now[a-1]||(b-j)<=(i-a-1))?b++:a--
   share=now.slice(a,b);from=share.find(n=>n[0]!=null)[0];to=Math.max(share.findLast(n=>n[0]!=null)[1],to)
   if(now[b])to=Math.min(to,now[b][0])
  }else to=Math.min(to,from+80*run.length)
  const sum=share.reduce((v,n)=>v+n[3],0);let at=0
  for(const n of share){n[0]=Math.round(from+(to-from)*at/sum);at+=n[3];n[1]=Math.round(from+(to-from)*at/sum)}
  i=j-1
 }
 const starts=new Map(now.map(n=>[n[0],n])),old=new Map(before.map(n=>[n[0],n]))
 for(const [a,b,m] of before){const n=starts.get(a);if(!n)out.push([a,b,[]]);else if(n[2]!==m||Math.abs(n[1]-b)>2)out.push([a,Math.max(b,n[1]),[[a,n[1],n[2]]]])}
 for(const [a,b,m] of now)if(!old.has(a)&&b>a)out.push([a,b,[[a,b,m]]])
 // Deletions first, so that they never reach into a note that was made longer.
 return out.sort((x,y)=>x[2].length-y[2].length||x[0]-y[0])
}
const spread=(v,a,b)=>{const s=v.slice(a,b).filter(n=>n[0]!=null);return (s.at(-1)[1]-s[0][0])/(b-a)}
/** The detected notes with the fixes made, and with strikes only where notes still are. */
export function corrected(events,strikes,list){
 let ev=events.map(e=>e.slice(0,3)),st=strikes?.map(s=>[...s])||[]
 for(const [a,b,put] of list){
  // What is left of a longer note on either side stays, unless it is too short to be one.
  ev=ev.flatMap(([s,e,m])=>e<=a||s>=b?[[s,e,m]]:[[s,Math.min(e,a),m],[Math.max(s,b),e,m]].filter(([x,y])=>y-x>=8))
  st=st.filter(([t])=>t<a-4||t>=b-4)
  for(const [s,e,m] of put){
   ev.push([s,e,m]);ev.sort((x,y)=>x[0]-y[0])
   if(ev.some(x=>x[2]===m&&Math.abs(x[1]-s)<6)&&!st.some(([t])=>Math.abs(t-s)<6))st.push([s,3])
  }
 }
 for(let i=1;i<ev.length;i++)if(ev[i][0]<ev[i-1][1])ev[i-1][1]=ev[i][0]
 return {events:ev.filter(e=>e[1]>e[0]),strikes:st.sort((x,y)=>x[0]-y[0])}
}
