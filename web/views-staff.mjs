/** Live staff. The sung or played pitch runs across five lines and settles into note heads. */
const step=[0,.5,1,1.5,2,3,3.5,4,4.5,5,5.5,6]
const place=m=>{const r=Math.round(m),f=m-r;return (Math.floor(r/12)-1)*7+step[r%12]+f*.58}
const still=matchMedia('(prefers-reduced-motion:reduce)')
export function staff(canvas){
 const g=canvas.getContext('2d')
 let trace=[],notes=[],clock=0,at=performance.now(),shift=0,frame,w=0,h=0,ink,hot,soft
 const size=()=>{
  const r=canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,3)
  w=r.width;h=r.height;canvas.width=w*d;canvas.height=h*d;g.setTransform(d,0,0,d,0,0)
  const s=getComputedStyle(canvas);ink=s.getPropertyValue('--stave-ink');hot=s.getPropertyValue('--trace');soft=s.getPropertyValue('--stave')
 }
 const watch=new ResizeObserver(size);watch.observe(canvas);size()
 addEventListener('look',size)
 function octave(){
  const v=trace.slice(-90).map(t=>t[1]).filter(Boolean).sort((a,b)=>a-b)
  if(v.length<12)return
  const mid=v[v.length>>1]+shift
  if(mid>83)shift-=12;else if(mid<60)shift+=12
 }
 function draw(){
  frame=requestAnimationFrame(draw)
  if(!w)return
  const now=clock+Math.min(.12,(performance.now()-at)/1000),gap=Math.min(15,h/11),base=h/2+gap*2
  const wide=w>600,rate=Math.max(130,Math.min(170,w/5.5)),head=gap*(wide?.62:.48),edge=w*(wide?.86:.82),span=w/rate
  const x=still.matches?t=>(t-Math.floor(now/span)*span)*rate:t=>edge-(now-t)*rate
  const y=m=>base-(place(m+shift)-30)*gap/2
  g.clearRect(0,0,w,h);g.lineWidth=1;g.strokeStyle=soft
  g.beginPath();for(let i=0;i<5;i++){const q=Math.round(base-i*gap)+.5;g.moveTo(0,q);g.lineTo(w,q)}g.stroke()
  g.lineCap=g.lineJoin='round'
  for(const [a,b,m] of notes){
   const l=x(a/200),r=x(b/200);if(r<-20||l>w)continue
   const q=y(m),p=place(m+shift),up=p<34
   g.globalAlpha=Math.min(1,Math.max(.12,(l+10)/90));g.strokeStyle=soft;g.lineWidth=1
   g.beginPath();for(let k=28;k>=p-.25;k-=2){const z=base-(k-30)*gap/2;g.moveTo(l-4,z);g.lineTo(l+gap*1.5,z)}for(let k=40;k<=p+.25;k+=2){const z=base-(k-30)*gap/2;g.moveTo(l-4,z);g.lineTo(l+gap*1.5,z)}g.stroke()
   g.fillStyle=g.strokeStyle=ink;g.lineWidth=1.6
   g.beginPath();g.ellipse(l+gap*.55,q,head,head*.72,-.35,0,7);g.fill()
   // Stems only add clutter where notes sit this close.
   if(wide){g.beginPath();g.moveTo(l+(up?gap*1.1:0),q);g.lineTo(l+(up?gap*1.1:0),q+(up?-3:3)*gap);g.stroke()}
   if([1,3,6,8,10].includes(m%12)){g.font='600 '+gap*1.25+'px DM,sans-serif';g.textAlign='right';g.fillText([3,8,10].includes(m%12)?'♭':'♯',l-2,q+gap*.42)}
  }
  g.globalAlpha=1;g.strokeStyle=hot;g.lineWidth=3.2
  // The line runs only where no note has settled yet.
  const from=(notes.at(-1)?.[1]??-1)/200
  let last
  for(const [t,m] of trace){
   const l=x(t);if(!m||l<0||t<from){last=null;continue}
   const q=y(m)
   if(last&&Math.abs(last[2]-m)<9&&t-last[3]<.2){g.globalAlpha=Math.max(.06,1-(now-t)/6);g.beginPath();g.moveTo(last[0],last[1]);g.lineTo(l,q);g.stroke()}
   last=[l,q,m,t]
  }
  if(last&&now-last[3]<.25){g.globalAlpha=1;g.fillStyle=hot;g.beginPath();g.arc(last[0],last[1],5.5,0,7);g.fill()}
  g.globalAlpha=1
  if(shift){g.fillStyle=ink;g.font='italic 600 13px DM,sans-serif';g.textAlign='left';g.fillText(shift<0?(shift<-12?'15ma':'8va'):'8vb',14,shift<0?16:h-6)}
 }
 draw()
 return {
  level({midi,seconds}){clock=seconds;at=performance.now();trace.push([seconds,midi]);if(trace.length>400)trace=trace.slice(-300);octave()},
  notes(v){notes=v.length>80?v.slice(-80):v},
  destroy(){cancelAnimationFrame(frame);watch.disconnect();removeEventListener('look',size)}
 }
}
