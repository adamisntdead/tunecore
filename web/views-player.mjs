/** Playback bar for a recording: scrub, marks, speed, loop between two points and melody focus. */
import {call} from './client.mjs'
import {decode,wav} from './wav.mjs'
import {clock,icon,notice} from './ui.mjs'
const speeds=[.5,.6,.75,.9,1,1.25]
export function player(el,item,changed){
 const url=URL.createObjectURL(item.blob),total=item.duration
 el.innerHTML='<audio src="'+url+'" preload="auto" playsinline></audio><button class="play" data-p="play" aria-label="Play">'+icon('play',22)+'</button>'+
 '<div class="track"><div class="pins"></div><input type="range" min="0" max="'+total+'" step="0.01" value="0" aria-label="Position in the recording"></div><span class="time"><b>0:00</b> / '+clock(total)+'</span><button class="chip practise" data-p="practise" aria-expanded="false">Practise</button>'+
 '<div class="tools"><label class="speed"><span class="sr">Speed</span><select aria-label="Speed">'+speeds.map(v=>'<option value="'+v+'"'+(v===1?' selected':'')+'>'+v+'×</option>').join('')+'</select></label>'+
 [['loop','<span class="wide">Loop</span>','Loop','loop'],['from','<span class="wide">Loop f</span><span class="slim">F</span>rom','Loop from here'],['to','<span class="wide">Loop t</span><span class="slim">T</span>o','Loop to here'],['mark','<span class="wide">Mark</span>','Mark this place','mark'],['focus','Focus<span class="wide">&nbsp;melody</span>','Focus melody']].map(([k,t,l,i])=>'<button class="chip" data-p="'+k+'" aria-label="'+l+'"'+(['loop','focus'].includes(k)?' aria-pressed="false"':'')+'>'+(i?icon(i,16):'')+'<span>'+t+'</span></button>').join('')+'</div>'
 const q=s=>el.querySelector(s),audio=q('audio'),bar=q('input'),pins=q('.pins'),time=q('.time b')
 let range=null,held=null,frame,solo=null,soloAt=0
 const at=()=>solo?soloAt+solo.currentTime:audio.currentTime
 const playing=()=>!(solo||audio).paused
 function pin(){
  const x=s=>(100*Math.min(1,s/total)).toFixed(2)+'%'
  pins.innerHTML=(range?'<i class="band" style="left:'+x(range[0])+';width:'+x(range[1]-range[0])+'"></i>':held!=null?'<i class="edge" style="left:'+x(held)+'"></i>':'')+
  item.sections.slice(1).map(s=>'<i class="cut" style="left:'+x(s.start/200)+'"></i>').join('')+
  item.marks.map(m=>'<button data-seek="'+m+'" style="left:'+x(m)+'" aria-label="Go to mark at '+clock(m)+'" title="Mark '+clock(m)+'"></button>').join('')
  q('[data-p=loop]').setAttribute('aria-pressed',!!range||audio.loop)
 }
 function show(){
  const t=at();bar.value=t;bar.style.setProperty('--at',100*Math.min(1,t/total)+'%');time.textContent=clock(t)
  bar.setAttribute('aria-valuetext',clock(t)+' of '+clock(total))
 }
 function run(){cancelAnimationFrame(frame);show();if(range&&!solo&&!audio.paused&&audio.currentTime>=range[1])audio.currentTime=range[0];if(playing())frame=requestAnimationFrame(run)}
 function face(){const on=playing(),b=q('.play');b.innerHTML=icon(on?'pause':'play',22);b.setAttribute('aria-label',on?'Pause':'Play');run()}
 function drop(){
  if(!solo)return
  solo.pause();URL.revokeObjectURL(solo.src);const t=at();solo=null;audio.currentTime=t
  const f=q('[data-p=focus]');f.setAttribute('aria-pressed','false');face()
 }
 audio.onpause=audio.onended=face;audio.onplay=()=>{if(solo&&!solo.paused)solo.pause();face()}
 audio.ontimeupdate=()=>{if(document.hidden&&range&&audio.currentTime>=range[1])audio.currentTime=range[0]}
 audio.onseeked=()=>{if(audio.paused)show()}
 function seek(t,play=true){drop();audio.currentTime=t;show();if(play)return audio.play()}
 function setRange(a,b,play=true){range=b-a>.2?[a,b]:null;held=null;audio.loop=false;pin();if(range&&play)seek(a)}
 bar.oninput=()=>{const t=+bar.value;if(range&&(t<range[0]||t>range[1])){range=null;pin()}seek(t,false)}
 q('select').onchange=e=>{audio.preservesPitch=true;audio.playbackRate=+e.target.value;if(solo)solo.playbackRate=+e.target.value}
 async function focus(b){
  if(solo)return drop()
  b.disabled=true
  try{
   const from=Math.max(0,Math.min(at(),total-1)),pcm=await decode(item.blob,from,30)
   if(!el.isConnected)return
   if(pcm.length<12000)return notice('Move back a little: focus needs a second of music.')
   const y=await call('focus',{},pcm);if(!el.isConnected)return
   audio.pause();soloAt=from;solo=new Audio(URL.createObjectURL(wav(new Float32Array(y.buffer,y.byteOffset,y.byteLength/4),12000)))
   solo.playbackRate=audio.playbackRate;solo.onplay=solo.onpause=face;solo.onended=drop
   b.setAttribute('aria-pressed','true');notice('Playing 30 seconds with the melody brought forward. Experimental.')
   await solo.play()
  }finally{b.disabled=false}
 }
 el.onclick=async e=>{
  const s=e.target.closest('[data-seek]'),b=e.target.closest('[data-p]')
  if(s)return seek(+s.dataset.seek)
  if(!b)return
  const k=b.dataset.p,t=at()
  if(k==='practise')return b.setAttribute('aria-expanded',el.classList.toggle('open'))
  try{
   if(k==='play'){const a=solo||audio;return a.paused?await a.play():a.pause()}
   if(k==='focus')return await focus(b)
   if(k==='mark'){if(!item.marks.some(m=>Math.abs(m-t)<.3)){item.marks.push(t);item.marks.sort((a,b)=>a-b);changed?.()}pin();return notice('Marked '+clock(t))}
   if(k==='loop'){if(range||audio.loop){range=held=null;audio.loop=false}else audio.loop=true;pin();return}
   if(k==='from'){if(range)setRange(t,range[1],false);else{held=t;pin()}return}
   if(k==='to'){const a=range?range[0]:held??0;if(t-a>.2)setRange(a,t);else notice('Choose an end point after '+clock(a)+'.')}
  }catch(err){console.warn(err);if(err.name!=='AbortError')notice('Playback did not start. Tap play again.')}
 }
 pin();show()
 return {audio,seek:t=>Promise.resolve(seek(t)).catch(()=>{}),range:setRange,pin,at,destroy(){cancelAnimationFrame(frame);audio.pause();solo?.pause();if(solo)URL.revokeObjectURL(solo.src);URL.revokeObjectURL(url)}}
}
