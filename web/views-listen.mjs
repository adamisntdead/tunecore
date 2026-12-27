/** Listen: mode switch, record button, live staff and the running shortlist or notation. */
import {call} from './client.mjs'
import {record,analyse,drafts,recover,discard} from './recorder.mjs'
import {rank} from './evidence.mjs'
import {createViewer} from './score.mjs'
import {landscape} from './landscape.mjs'
import {tunes,demo} from './melodies.mjs'
import {elsewhere,state,ready as stored} from './store.mjs'
import {$,acts,btn,clock,esc,facts,go,icon,notice,pitch,sure,tuneName,when} from './ui.mjs'
import {book,offer} from './views-catalogue.mjs'
import {staff} from './views-staff.mjs'
import {create,held,unsaved} from './views-session.mjs'
const hills=landscape(),limit=3600
const keep=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch{}}
let kind=keep('tunecore-mode')==='transcribe'?'transcribe':'identify',live=null,problem='',found=[],wanted=null
export const busy=()=>!!live
const words={
 identify:['Tap to identify','Play ten seconds or more, or a whole session. It records for up to 60 minutes.'],
 transcribe:['Tap to transcribe','Play a tune to see its notes. It records for up to 60 minutes.']
}
const errors={
 denied:'The microphone is blocked. Allow it for this site in your browser settings, then tap again. You can also upload a recording.',
 missing:'No microphone found. Connect one, or upload a recording.',taken:'Another app is using the microphone. Close it and tap again.',
 mic:'The microphone did not start. Tap to try again, or upload a recording.',busy:'Something else is still being analysed. Wait a moment and tap again.',
 short:'That was too short. Record at least one second.',storage:'This recording could not be opened from this device’s storage.',
 engine:'The audio engine stopped. Reload the page to restart it.',decode:'That file could not be read as audio. Try a WAV, MP3 or M4A.',
 session_limit:'That recording is longer than six hours, the most that can be read at once. Split it and upload the parts.'
}
const warnings={engine:'Live results have stopped. Recording goes on, and is analysed when you stop.',storage:'This device is short of storage, so the recording is only held in memory. Keep this page open.'}
const explain=e=>errors[e.message]||(e.name==='EncodingError'?errors.decode:'Something went wrong and the recording was not analysed. Try again.')
const alertBox=()=>problem?'<p class="alert" role="alert">'+icon('warn',18)+'<span>'+esc(problem)+'</span></p>':''
const modes=()=>'<fieldset class="switch"><legend class="sr">What to do with the music</legend>'+[['identify','Identify','search'],['transcribe','Transcribe','score']].map(([v,t,i])=>
 '<label><input type="radio" name="mode" value="'+v+'"'+(kind===v?' checked':'')+'><span>'+icon(i,18)+t+'</span></label>').join('')+'</fieldset>'

function idle(){
 const [a,b]=words[kind]
 return '<section class="stage idle">'+hills+modes()+
 '<div class="dial"><button class="record" data-act="record" aria-describedby="prompt">'+icon('mic',50)+'<span class="sr">Start recording</span></button></div>'+
 '<div class="prompt" id="prompt"><strong>'+a+'</strong><span>'+b+'</span></div>'+alertBox()+
 (kind==='identify'&&!book.info?offer('Naming tunes needs the tune catalogue, downloaded once. You can record now and name it after.'):'')+
 '<div class="under">'+btn('upload','Upload audio','upload','ghost')+'</div></section>'
}
const row=(href,name,sub)=>'<a class="listrow" href="'+href+'"><span class="grow"><b>'+esc(name)+'</b><small>'+esc(sub)+'</small></span>'+icon('right')+'</a>'
function side(){
 const open=unsaved(),rows=state.historyRows.filter(r=>!open.some(o=>o.id===r.id)).slice(0,open.length?2:3)
 return (found.length?'<section class="card rescue"><h2>'+(found.length>1?'Unsaved recordings':'Unsaved recording')+'</h2><p>The page closed before '+(found.length>1?'these were':'this was')+' saved.</p>'+found.map(d=>
  '<div class="listrow"><span class="grow"><b>'+esc(when(d.date))+'</b><small>'+clock(d.seconds)+' · '+(d.mode==='transcribe'?'Transcribe':'Identify')+'</small></span>'+btn('recover:'+esc(d.id),'Recover','','btn small')+'<button class="icon" data-act="discard:'+esc(d.id)+'" aria-label="Delete this recording">'+icon('bin')+'</button></div>').join('')+'</section>':'')+
 '<section class="card"><h2>Try a sample</h2>'+tunes.map(([name,type,key],i)=>'<button data-act="sample:'+i+'" class="listrow sample"><span class="disc">'+icon('play',16)+'</span><span class="grow"><b>'+esc(name)+'</b><small>'+type+' · '+key+'</small></span></button>').join('')+'</section>'+
 (open.length||rows.length?'<section class="card"><div class="row"><h2>Recent</h2><a class="text" href="#sessions">All sessions</a></div>'+open.map(o=>row('#session/'+o.id,o.title,'Not saved · '+clock(o.duration))).join('')+rows.map(r=>row('#session/'+r.id,r.title,when(r.date)+' · '+clock(r.duration))).join('')+'</section>':'')
}
let root
const refresh=()=>{const el=root?.querySelector('.side');if(el&&!live)el.innerHTML=side()}
function paint(){
 if(!root?.isConnected||live)return
 root.className='listen';root.innerHTML='<h1 class="sr">Listen</h1>'+idle()+'<aside class="side">'+side()+'</aside>'
}
function stage(title,file){
 root.className='listen live '+kind+(file?' file':'')
 root.innerHTML='<h1 class="sr" tabindex="-1">'+esc(title)+'</h1><section class="stage on">'+hills+
 '<div class="topline"><span class="over" id="doing"><i class="lamp"></i><span>'+(file?'Reading':'Recording')+'</span></span>'+btn('cancel','Cancel','','ghost small')+'</div>'+
 '<div class="readout"><time class="clock" id="clock">0:00</time>'+(file?'':'<div class="hear" id="hear"><span class="sr">Note</span><span class="pitch" id="pitch">–</span></div>')+'</div>'+
 (file?'':'<canvas class="stave" id="stave" role="img" aria-label="Live pitch on a staff"></canvas>')+
 '<p class="hint" id="hint" role="status"></p>'+
 (file?'<progress class="reading" id="reading" aria-label="Reading the recording"></progress>':
 '<div class="deck">'+btn('pause','Pause','pause','ghost')+'<button class="record stop" id="stop" data-act="stop">'+icon('stop',34)+'<span class="sr">Stop recording</span></button>'+btn('bookmark','Mark','mark','ghost')+'</div>')+'</section>'+
 (kind==='identify'?'<section class="card shortlist"><h2 id="listhead">Suggestions</h2><p class="wait" id="wait"></p><ol class="ranks" id="ranks"></ol></section>':
  '<section class="card live-sheet"><h2>Notes so far</h2><p class="wait" id="wait"></p><div id="sheet"></div></section>')
 if(kind==='identify')waiting(0);else $('#wait').textContent=file?'The notes appear here as the recording is read. Long ones are written out at the end.':'Notation appears here as notes settle.'
 live.staff=file?{}:staff($('#stave'))
 $('h1').focus({preventScroll:true});scrollTo(0,0)
}
function waiting(s){
 const el=$('#wait');if(!el||live.ranked)return
 el.textContent=book.waiting?'The catalogue is downloaded and is used when you stop.':!book.info&&!live.sample?'No catalogue on this device yet. Your recording will be kept, and you can name it when you stop.':
  s<10?'The first suggestions come after ten seconds.':'Listening for a phrase that matches…'
 el.style.setProperty('--part',Math.min(1,s/10));el.classList.toggle('fill',s<10&&(!!book.info||!!live.sample))
}
function level(v){
 const s=live;if(!s?.staff)return
 s.staff.level(v);s.seconds=v.seconds
 $('#clock').textContent=clock(v.seconds)
 $('#stop')?.style.setProperty('--level',v.level.toFixed(3))
 if(v.midi!=null){
  const [n,o]=pitch(Math.round(v.midi))
  $('#pitch').innerHTML=n.replace(/[♭♯]/,'<i>$&</i>')+'<sub>'+o+'</sub>';s.heard=v.seconds;$('#hear').classList.add('on')
 }else if(v.seconds-(s.heard||0)>.6)$('#hear').classList.remove('on')
 if(v.level>.15)s.loud=v.seconds
 if(s.state==='recording')hint(v.seconds-(s.loud||0)>4?'Nothing is coming through. Move closer, or check which microphone is in use.':
  v.seconds-(s.heard||0)>9?'No clear notes. Try moving closer to the music.':s.say||'')
 if(kind==='identify')waiting(v.seconds)
 if(!s.warned&&v.seconds>limit-120){s.warned=true;notice('Recording stops at 60 minutes')}
}
const hint=t=>{const s=live;t=s.held||t;if(s.hint===t)return;s.hint=t;$('#hint').textContent=t}
/** Reflect pauses and interruptions, which can also come from the system. */
function status(v){
 const s=live;s.state=v
 root.classList.toggle('paused',v!=='recording')
 $('#doing span').textContent={recording:'Recording',paused:'Paused',interrupted:'Interrupted'}[v]
 const b=$('[data-act=pause]');b.innerHTML=icon(v==='paused'?'mic':'pause')+(v==='paused'?'Resume':'Pause')
 if(v==='interrupted')hint('Something else is using the microphone. Recording carries on when it is free.');else if(v==='paused')hint('')
}
/** Rows keep their identity between updates so a change of order can be followed by eye. */
function ranks(list){
 const box=$('#ranks');if(!box)return
 const old=new Map([...box.children].map(li=>[li.dataset.tid,li.getBoundingClientRect().top]))
 box.innerHTML=list.candidates.map((c,i)=>'<li data-tid="'+esc(c.tid)+'" class="rank'+(i?'':' first')+'"><span class="grow"><b>'+esc(tuneName(c.title))+'</b><small>'+esc((live.heardTunes||[]).slice(0,-1).includes(String(c.tid))?'Heard earlier':facts(c))+'</small></span>'+sure(c)+'</li>').join('')
 if(!matchMedia('(prefers-reduced-motion:reduce)').matches)for(const li of box.children){
  const from=old.get(li.dataset.tid),to=li.getBoundingClientRect().top
  if(from==null)li.animate([{opacity:0},{opacity:1}],240);else if(from!==to)li.animate([{transform:'translateY('+(from-to)+'px)'},{transform:'none'}],{duration:320,easing:'cubic-bezier(.2,.8,.2,1)'})
 }
}
const heads={match:'Sounds like',unsure:'Possibly',none:'Nothing convincing yet. Closest so far'}
function updated({windows=[],notes=[],seconds,duration}){
 const s=live;if(!s?.staff)return
 if(!s.file)s.staff.notes(notes);else{
  $('#clock').innerHTML=clock(seconds)+(duration?'<small> of '+clock(duration)+'</small>':'')
  if(duration)$('#reading').value=seconds/duration
 }
 if(kind==='transcribe')return engrave(notes)
 const key=windows.length+':'+(windows.at(-1)?.start??'');if(key===s.key)return
 s.key=key
 // In a set, the tune being played now matters more than the longest so far.
 const all=rank(windows),now=s.file?all:rank(windows.slice(-6)),list=now.state==='match'?now:all
 if(!list.candidates.length){if(!s.ranked)waiting(seconds);return}
 const top=list.candidates[0],past=s.heardTunes??=[]
 if(list.state==='match'&&past.at(-1)!==String(top.tid)){past.includes(String(top.tid))&&past.splice(past.indexOf(String(top.tid)),1);past.push(String(top.tid))}
 s.ranked=true;$('#wait').textContent='';$('#wait').classList.remove('fill')
 $('#listhead').textContent=list.state==='match'&&past.length>1&&!s.file?'Now playing':heads[list.state]
 ranks(list)
 s.say=list.state==='match'&&!s.file?(past.length>1?'Now: ':'')+tuneName(top.title)+'. Stop now, or keep playing.':''
}
/** Engrave the settled notes at a pace the worker can afford. Long takes show the latest bars. */
async function engrave(notes){
 const s=live
 if(s.drawing||notes.length<6||notes.length===s.drawn||performance.now()<(s.next||0))return
 s.drawing=true;s.drawn=notes.length
 const began=performance.now(),from=notes.length>160?Math.floor((notes.length-80)/80)*80:0
 try{
  const out=await call('notate',{events:notes.slice(from),title:''},undefined,!!s.sample)
  if(live!==s||!$('#sheet'))return
  const next=document.createElement('div');next.className='bare';$('#sheet').append(next)
  const view=await createViewer(next,{abc:out.abc,title:''})
  s.view?.destroy();s.view=view
  for(const el of [...$('#sheet')?.children||[]])if(el!==next)el.remove()
  root.classList.add('written');$('#sheet').scrollTop=$('#sheet').scrollHeight
  $('#wait').textContent=from?'Latest bars. The whole tune is kept.':''
 }catch(e){console.warn(e)}
 finally{s.drawing=false;s.next=performance.now()+Math.max(1800,(performance.now()-began)*6)}
}
function done(){live?.staff?.destroy?.();live?.view?.destroy();live=null;document.body.classList.remove('taping')}
function fail(e){console.error(e);done();problem=explain(e);paint();$('.alert')?.scrollIntoView({block:'nearest'})}
const open=(out,extra)=>{const id=create(out,{mode:kind,...extra});done();go('#session/'+id)}
/** The same button starts, and backs out while the browser is still asking for permission. */
acts.record=async()=>{
 if(live)return live.handle||live.file?null:acts.cancel()
 problem='';const s=live={mode:kind,state:'recording',abort:new AbortController()},on=f=>v=>{if(live===s&&s.staff&&!s.ending)f(v)}
 document.body.classList.add('taping')
 $('.record').classList.add('asking');$('.alert')?.remove()
 const allowed=navigator.permissions?.query({name:'microphone'}).then(p=>p.state==='granted').catch(()=>false)
 s.ask=setTimeout(async()=>{const ok=await allowed;if(live===s&&!s.staff)$('#prompt').innerHTML=ok?'<strong>Starting the microphone</strong><span>Tap again to cancel.</span>':'<strong>Allow the microphone</strong><span>Your browser is asking for permission. Tap again to cancel.</span>'},350)
 try{
  s.handle=await record({mode:kind,signal:s.abort.signal,limit,onlevel:on(level),onupdate:on(updated),onstate:on(status),
   onwarn:on(e=>{s.held=warnings[e.message]||warnings.storage;hint('')}),
   onend:r=>{if(live===s){notice(r==='limit'?'Stopped at 60 minutes':'The microphone was disconnected, so recording stopped');acts.stop()}}})
 }catch(e){if(live===s&&e.name!=='AbortError')fail(e);return}
 if(live!==s)return s.handle.cancel()
 stage('Recording')
}
acts.stop=async()=>{
 const s=live;if(!s?.handle||s.ending)return
 s.ending=true;root.classList.add('ending');$('#doing span').textContent='Finishing';$('#hint').textContent='Working out the notes and phrases…'
 for(const b of root.querySelectorAll('.deck button'))b.disabled=true
 try{const out=await s.handle.stop();if(live===s)open(out,{draft:out.id})}
 catch(e){
  if(live!==s)return
  if(!e.blob)return fail(e)
  console.error(e);open({blob:e.blob,duration:e.duration,marks:e.marks},{failed:true,draft:e.id})
 }
}
acts.cancel=async()=>{
 const s=live;if(!s)return
 if(s.handle&&s.handle.seconds>20&&!confirm('Throw away this recording?'))return
 if(live!==s)return
 done();s.abort.abort()
 paint();$('.record')?.focus()
 try{await s.handle?.cancel()}catch(e){console.warn(e)}
}
acts.pause=()=>{const h=live?.handle;if(h&&!live.ending)h.state==='paused'?h.resume():h.pause()}
acts.bookmark=()=>{const s=live;if(s?.handle&&!s.ending)notice('Marked '+clock(s.handle.mark()))}
export async function read(blob,{marks,...extra}={}){
 if(live)return
 if(extra.mode)kind=extra.mode
 problem='';const s=live={mode:kind,file:true,sample:extra.sample,abort:new AbortController()}
 document.body.classList.add('taping')
 stage(extra.sample?'Reading the sample':'Reading your recording',true)
 try{
  const out=await analyse(blob,{sample:!!extra.sample,mode:kind,signal:s.abort.signal,onupdate:v=>{if(live===s)updated(v)}})
  if(live===s)open(marks?{...out,marks}:out,extra)
 }catch(e){if(live===s&&e.name!=='AbortError')fail(e)}
}
acts.sample=i=>read(demo(+i),{title:tunes[i][0],sample:true})
acts.upload=()=>$('#file').click()
$('#file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)read(f,{title:f.name.replace(/\.[^.]+$/,'')})}
const pickDraft=id=>found.find(d=>String(d.id)===id)
acts.recover=async id=>{
 if(!root?.isConnected){wanted=id;return go('#listen')}
 const d=pickDraft(id);let blob
 if(!d)return
 try{blob=await recover(d.id)}catch(e){return fail(e)}
 await read(blob,{mode:d.mode,date:d.date,marks:d.marks,draft:d.id})
}
acts.discard=async id=>{
 if(!confirm('Delete this recording?'))return
 await discard(pickDraft(id).id);found=found.filter(d=>String(d.id)!==id);paint()
}
document.addEventListener('change',e=>{
 if(e.target.name!=='mode'||live)return
 kind=e.target.value;keep('tunecore-mode',kind);problem=''
 const old=$('.stage'),box=document.createElement('div');box.innerHTML=idle()
 old.querySelector('.prompt').replaceWith(box.querySelector('.prompt'))
 old.querySelector('.offer,.ready')?.remove();old.querySelector('.alert')?.remove()
 const o=box.querySelector('.offer');if(o)old.querySelector('.under').before(o)
})
book.addEventListener('change',()=>{const o=$('.stage .offer');if(o&&book.info)o.outerHTML='<p class="offer-text ready" role="status">'+icon('tick',16)+'Catalogue ready</p>'})
elsewhere.addEventListener('change',()=>refresh())
export async function listen(main,arg,here){
 root=document.createElement('div');main.replaceChildren(root);paint()
 const list=await drafts();await stored
 if(!here())return
 const next=list.filter(d=>!held(d.id)),changed=next.length||found.length
 found=next
 if(changed||state.historyRows.length)refresh()
 const id=wanted;wanted=null;if(id)acts.recover(id)
 return ()=>{problem=''}
}
