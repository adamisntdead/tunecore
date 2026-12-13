import {landscape} from './landscape.mjs'
import {tunes,demo} from './melodies.mjs'
const $=s=>document.querySelector(s), main=$('main'), dialog=$('dialog')
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>'&#'+x.charCodeAt(0)+';')
const cap=v=>v.replace(/(^|\s)\p{L}/gu,s=>s.toUpperCase())
const tuneName=t=>cap(t.replace(/^(.+), (The|A|An)$/i,'$2 $1'))
const mode=m=>m?.replace(/^([A-G][#b]?)(major|minor|dorian|mixolydian)$/i,'$1 $2')
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
const icons={
 listen:'M3 10v4m4-8v12M12 3v18m5-15v12m4-8v4',
 sessions:'M3 5a2 2 0 012-2h5l3 3h6a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z M3 10h18',
 tunes:'M9 17V6l12-3v12M9 10l12-3M9 17a3.5 3 0 11-7 0 3.5 3 0 017 0M21 15a3.5 3 0 11-7 0 3.5 3 0 017 0',
 learn:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 settings:'M3 6h4m4 0h10M3 18h10m4 0h4M7 6a2 2 0 104 0 2 2 0 10-4 0m6 12a2 2 0 104 0 2 2 0 10-4 0M3 12h12m4 0h2m-6 0a2 2 0 104 0 2 2 0 10-4 0',
 mic:'M8 6a4 4 0 018 0v6a4 4 0 01-8 0zM5 11v1a7 7 0 0014 0v-1M12 19v3M9 22h6',
 upload:'M12 16V3M7 8l5-5 5 5M3 15v4a2 2 0 002 2h14a2 2 0 002-2v-4',
 play:'M7 4L20 12 7 20Z',stop:'M5 5h14v14H5Z',x:'M6 6l12 12M6 18L18 6',
 back:'M20 12H4M10 6l-6 6 6 6',right:'M9 5l7 7-7 7',lock:'M6 10h12v11H6zM8 10V7a4 4 0 018 0v3M12 14v3',
 tick:'M4 13l5 5L20 6',star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
 search:'M18 10a8 8 0 11-16 0 8 8 0 0116 0m-2 6 6 6',mark:'M6 3h12v18l-6-4-6 4z',
 down:'M12 3v13m-5-5l5 5 5-5M4 17v4h16v-4'}
function icon(k,n=20){return '<svg width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="'+(['play','stop'].includes(k)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>'}
const btn=(a,t,i='',cls='btn')=>'<button class="'+cls+'" data-act="'+a+'">'+(i?icon(i):'')+t+'</button>'
const close=()=>dialog.close()
function modal(t,s){dialog.innerHTML='<div class="row"><h2>'+esc(t)+'</h2><button class="icon" data-act="close" aria-label="Close">'+icon('x')+'</button></div>'+s;if(!dialog.open)dialog.showModal()}
let timer
function notice(msg){let n=$('.notice');n.textContent=msg;n.hidden=false;clearTimeout(timer);timer=setTimeout(()=>n.hidden=true,4800)}
const pages=['listen','sessions','tunes','learn']
$('nav').innerHTML=pages.map(k=>'<a href="#'+k+'">'+icon(k,18)+cap(k)+'</a>').join('')
$('#prefs').innerHTML=icon('settings',22)
$('#prefs').dataset.act='prefs'
let workerFailed=false
const worker=new Worker('./audio.mjs',{type:'module'})
let serial=0,pending=new Map(),catalogue=null,active=null,processing=false,capture=null,cancelled=false,currentURL,ctx
function call(op,args={},payload,sample=false){
 return new Promise((ok,no)=>{
  if(workerFailed)return no(Error('engine'))
  const id=++serial
  pending.set(id,{ok,no})
  worker.postMessage({id,request:{op,...args},payload,sample})
 })
}
worker.onmessage=({data:{id,error,result}})=>{const wait=pending.get(id);if(wait)error?wait.no(Error(error)):wait.ok(result);pending.delete(id)}
worker.onerror=()=>{workerFailed=true;for(const t of pending.values())t.no(Error('engine'));pending.clear();notice('The audio engine could not start. Reload to try again.')}
const ready=call('boot').then(()=>call('restore')).then(d=>catalogue=d).catch(()=>null)
let historyRows=[],lib,known={},db
const storage=new Promise(resolve=>{
 const r=indexedDB.open('tunecore-app-v1',1)
 r.onupgradeneeded=()=>{r.result.createObjectStore('local')}
 r.onsuccess=()=>{db=r.result;resolve(true)}
 r.onerror=()=>resolve(false)
}).catch(()=>false)
async function store(changes){
 if(!await storage)throw Error('storage')
 return new Promise((ok,no)=>{
 const tx=db.transaction('local','readwrite'),s=tx.objectStore('local')
 for(const [key,value] of changes)value==null?s.delete(key):s.put(value,key)
 tx.oncomplete=ok;tx.onabort=()=>no(Error('storage'))
 })
}
async function read(key){
 if(!await storage)return null
 return new Promise((ok,no)=>{const r=db.transaction('local').objectStore('local').get(key);r.onsuccess=()=>ok(r.result);r.onerror=no})
}
const memory=read('user').then(v=>{if(v){historyRows=v.historyRows;lib=v.lib;known=v.known}}).catch(()=>notice('Session storage unavailable.'))
async function update(actions,rows=historyRows,extra=[],names=known){
 const result=await call('library',{state:lib,actions})
 await store([['user',{lib:result.state,historyRows:rows,known:names}],...extra])
 lib=result.state;historyRows=rows;known=names;return result
}
function page(){return pages.includes(location.hash.slice(1))?location.hash.slice(1):'listen'}
const scene=landscape()
const wave='<span class="wave">'+Array.from({length:27},(_,j)=>'<i style="--h:'+Math.round(4+Math.pow(j/26,1.1)*(17+39*(1+Math.sin(j*1.76))/2))+'px;--delay:-'+j*0.17+'s"></i>').join('')+'</span>'
function hero(title,sub,label,action,state=''){
 return '<section class="hero '+state+'">'+scene+'<div class="intro"><h1>'+esc(title)+'</h1><p id="subtitle">'+esc(sub)+'</p></div><div class="listen">'+wave+'<button class="record" aria-label="'+esc(label)+'" data-act="'+action+'">'+(state==='busy'?'<span class="spinner"></span>':icon(state?'stop':'mic',51))+'</button>'+wave+'</div><strong id="prompt">'+esc(label)+'</strong><div class="actions">'+(state?btn('cancel','Cancel','x','ghost')+(state==='live'?btn('bookmark','Mark','mark','ghost'):''):btn('upload','Upload audio','upload','ghost')+btn('session','Record a set','sessions','ghost'))+'</div></section>'
}
function home(){
 main.innerHTML=hero('What’s that tune?','Identify Irish traditional music by ear.','Tap to listen','record')+
 '<section class="examples"><div class="row"><h2>Try a sample</h2><span class="muted privacy">'+icon('lock',15)+' Audio stays on this device</span></div><div class="grid">'+
 tunes.map(([name,type,mode],i)=>'<button data-act="sample'+i+'" class="sample"><span class="cover cover'+i+'">'+icon('play',23)+'</span><span><b>'+esc(name)+'</b><small>'+type+' · '+mode+'</small></span><span class="mini">'+[6,14,24,12,22,32,18,8,14,6].map(v=>'<i style="height:'+v+'px"></i>').join('')+'</span></button>').join('')+'</div></section>'
}
function settings(){
 modal('Settings','<h3>Tune catalogue</h3><p>'+(catalogue?catalogue.settings.toLocaleString('en-IE')+' settings loaded.':"Install the reference catalogue to identify your own recordings. Samples work without it.")+'</p>'+btn(catalogue?'remove':'install',catalogue?'Remove catalogue':'Download catalogue',catalogue?'x':'down')+
 '<h3>Privacy &amp; credits</h3><p>Audio is analysed in this browser. Only saved sessions and your repertoire are kept here. Clearing site data removes them. Get permission before recording.</p><p>TuneCore 0.9.1 · <a href="https://github.com/adamisntdead/tunecore/tree/delivery">Source</a></p><p>Catalogue from <a href="https://github.com/TomWyllie/folkfriend">FolkFriend</a> using <a href="https://github.com/adactio/TheSession-data">The Session contributors</a>. <a href="https://github.com/adactio/TheSession-data/blob/main/LICENSE.md">Contents terms and ODbL</a>. <a href="https://folkfriend-app-data.web.app/folkfriend-non-user-data.json">Source data</a>.</p>'+btn('erase','Erase local data','','text danger'))
}
let next
dialog.oncancel=()=>{next=null}
function ask(action){
 next=action
 modal('Identify your music','<p>Download the tune catalogue from FolkFriend once, about 34 MB. Your audio stays here. You can also transcribe without a catalogue.</p>'+btn('install','Download catalogue','down')+btn('skip','Transcribe only','','text'))
}
async function install(){
 dialog.innerHTML='<h2>Installing catalogue…</h2><p>Downloading and checking the local index.</p>'
 try{catalogue=await call('install');close();notice('Catalogue ready');if(next)modal('Catalogue ready','<p>Identification is available on this device.</p>'+btn('skip',next==='upload'?'Choose audio file':'Start listening',next==='upload'?'upload':'mic'));else if(!active)render()}
 catch(e){modal('Catalogue unavailable','<p>'+(e.message==='catalogue_changed'?'The source has changed and needs to be verified.':'Check your connection and try again.')+'</p>'+btn('install','Retry','down')+(next?btn('skip','Transcribe only','','text'):btn('close','Close','','text')))}
}
function resume(){
 close();const n=next;next=null
 if(n==='upload')$('#file').click()
 else if(n)record(n==='session').catch(fail)
}
function release(){
 if($('audio')?.src && $('audio').src!==currentURL)URL.revokeObjectURL($('audio').src)
 if(currentURL){URL.revokeObjectURL(currentURL);currentURL=null}
 $('audio')?.pause()
}
function heading(t,sub){return '<div class="head"><h1>'+t+'</h1><p>'+esc(sub)+'</p></div>'}
function empty(t){return '<section class="panel empty"><p>'+esc(t)+'</p><a class="btn" href="#listen">'+icon('mic')+' Listen</a></section>'}
const states={want:'Want to learn',learning:'Learning',rusty:'Rusty',recognise:'Recognise',join:'Can join',start:'Can start'}
function choices(id){
 return '<select aria-label="Playing status" data-status="'+esc(id)+'"><option value="">Add to repertoire</option>'+Object.entries(states).map(([v,n])=>'<option value="'+v+'" '+(lib?.repertoire[id]===v?'selected':'')+'>'+n+'</option>').join('')+'</select>'
}
function titleFor(id){return known[id]?.title||'Unidentified tune'}
let found={}
function entry(v,extra=''){
 const id=String(v.tid)
 found[id]=v
 return '<div class="listrow"><span><b>'+esc(tuneName(v.title))+'</b><small>'+esc(extra||[v.dance,mode(v.mode)].filter(Boolean).join(' · '))+'</small></span>'+choices(id)+'</div>'
}
async function render(){
 if(capture||processing)return
 release();active=null
 const view=page()
 document.querySelectorAll('nav a').forEach(el=>{el.classList.toggle('on',el.hash==='#'+view);if(el.classList.contains('on'))el.setAttribute('aria-current','page');else el.removeAttribute('aria-current')})
 if(view==='listen'){home();return}
 await memory
 if(page()!==view)return
 if(view==='sessions'){
 main.innerHTML=heading('Sessions','Recordings you’ve saved on this device.')+(historyRows.length?'<div class="panel">'+historyRows.map(r=>'<button class="listrow" data-act="open:'+r.id+'"><span><b>'+esc(r.title)+'</b><small>'+new Date(r.date).toLocaleDateString('en-IE')+' · '+clock(r.duration)+'</small></span>'+icon('right')+'</button>').join('')+'</div>':empty('Save a recording or sample to come back to it.'))
 }else if(view==='tunes'){
 await ready
 if(page()!==view)return
 main.innerHTML=heading('Tunes','Browse tunes and keep track of what you play.')+(catalogue?'<label class="search">'+icon('search')+'<input id="query" type="search" placeholder="Search catalogue by title" aria-label="Search catalogue"></label>':btn('install','Download catalogue','down'))+'<div id="matches"></div><h2>My repertoire</h2><div class="panel" id="repertoire"></div>'
 repertoire()
 }else{
 const result=await call('library',{state:lib,actions:[]})
 if(page()!==view)return
 let list=result.learn.map(x=>entry({tid:x.tid,title:titleFor(x.tid)},x.plays+' plays · '+x.sets_unlocked+' sets to complete')).join('')
 main.innerHTML=heading('Learn',result.complete+' of '+result.total+' saved sets in your repertoire.')+(list?'<h2>Next to learn</h2><div class="panel">'+list+'</div>':empty('Confirm tunes in a saved session to get suggestions.'))
 }
}
function repertoire(){
 $('#repertoire').innerHTML=Object.keys(lib?.repertoire||{}).map(id=>entry(known[id]||{tid:id,title:titleFor(id)})).join('')||'<p>Add a tune from search or a recording to get started.</p>'
}
window.onhashchange=()=>{if(capture||processing){history.replaceState(null,'','#listen');return}render().catch(fail)}
document.oninput=async e=>{
 if(e.target.id!=='query')return
 const q=e.target.value.trim()
 const matches=q?await call('find',{q}):[]
 if($('#query')?.value.trim()===q)$('#matches').innerHTML=q?'<div class="panel">'+(matches.map(x=>entry(x)).join('')||'<p>No matching tunes found.</p>')+'</div>':''
}
document.onchange=async e=>{
 const id=e.target.dataset.status
 if(!id)return
 const status=e.target.value
 try{await update([{type:status?'status':'forget',id,status}],historyRows,[],{...known,[id]:found[id]||known[id]})
 if(page()==='tunes')repertoire()
 if(page()==='learn')render()
 notice('Repertoire updated')}catch{notice('Could not save your changes.')}
}

function pcm16(x){
 const buf=new ArrayBuffer(x.length*2),v=new DataView(buf)
 x.forEach((s,i)=>v.setInt16(2*i,Math.min(1,Math.max(-1,s))*32767,true))
 return buf
}
function wav(x,hz){return recording([pcm16(x)],x.length,hz)}
function recording(blocks,n,hz){
 const buf=new ArrayBuffer(44),v=new DataView(buf)
 function str(at,s){for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))}
 str(0,'RIFF');str(8,'WAVEfmt ');str(36,'data')
 for(const [a,b] of [[4,36+n*2],[16,16],[24,hz],[28,hz*2],[40,n*2]])v.setUint32(a,b,true)
 for(const [a,b] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(a,b,true)
 return new Blob([buf,...blocks],{type:'audio/wav'})
}
async function decode(blob){
 const context=new OfflineAudioContext(1,1,12000)
 const buffer=await context.decodeAudioData(await blob.arrayBuffer())
 const mono=new Float32Array(buffer.length)
 for(let i=0;i<buffer.numberOfChannels;i++){
  const data=buffer.getChannelData(i)
  for(let j=0;j<data.length;j++)mono[j]+=data[j]/buffer.numberOfChannels
 }
 return mono
}
// The worker serialises start, push and finish. Keep only PCM16 playback data on the UI thread.
function pushAudio(s,block){
 s.blocks.push(pcm16(block))
 s.n+=block.length
 call('push',{},block).then(({windows})=>{
  if(capture!==s||s.ending||!windows.length)return
  const top=windows.at(-1).picks[0]
  $('#prompt').textContent=top?'Possible · '+tuneName(top.title):'Stop recording'
 }).catch(err=>{if(capture===s&&!s.ending)fail(err);else s.error=err})
}
async function record(long){
 if(capture||processing)return
 if(!navigator.mediaDevices?.getUserMedia)throw Error('mic')
 processing=true;cancelled=false
 ctx??=new AudioContext()
 await ctx.resume()
 const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:false,echoCancellation:false,autoGainControl:false}})
 const session={long,stream,blocks:[],marks:[],hz:ctx.sampleRate,n:0}
 capture=session
 await call('start',{rate:session.hz})
 if(capture!==session)return
 main.innerHTML=hero('Listening…',long?'Recording a set':'Play at least ten seconds.','Stop recording','stop','live')
 const source=ctx.createMediaStreamSource(stream)
 const take=v=>{
  if(session!==capture)return
  const room=(long?600:16)*session.hz-session.n
  if(room>0)pushAudio(session,v.subarray(0,room))
  const sec=session.n/session.hz
  const label=$('#subtitle')
  if(label)label.textContent=clock(sec)+' / '+(long?'10:00':'0:16')
  if(!session.ending&&sec>=(long?600:16))stop(false).catch(fail)
 }
 if(ctx.audioWorklet){
  await ctx.audioWorklet.addModule('./capture.mjs')
  if(capture!==session)return
  const node=new AudioWorkletNode(ctx,'capture')
  node.port.onmessage=e=>e.data?take(e.data):session.flushed?.()
  session.node=node;source.connect(node);node.connect(ctx.destination)
 }else{
  const node=ctx.createScriptProcessor(4096,1,1)
  node.onaudioprocess=e=>take(e.inputBuffer.getChannelData(0).slice())
  session.node=node;source.connect(node);node.connect(ctx.destination)
 }
 stream.getAudioTracks()[0].onended=()=>{if(capture===session)stop(false).catch(fail)}
}
async function stop(discard){
 const s=capture
 if(!s||s.ending)return
 s.ending=true
 s.stream.getTracks().forEach(t=>t.stop())
 if(s.node?.port)await new Promise(r=>{s.flushed=r;s.node.port.postMessage('stop');setTimeout(r,150)})
 s.node?.disconnect()
 capture=null
 if(discard||s.n<s.hz||s.error){
  await call('cancel')
  processing=false
  if(discard)return render()
  throw s.error||Error('short')
 }
 main.innerHTML=hero('Finishing…','Checking phrases and notes.','Cancel analysis','cancel','busy')
 const d=await call('finish')
 processing=false
 if(cancelled)return render()
 present(d,recording(s.blocks,s.n,s.hz),s.long?'Recorded set':'Recording',false,s.marks,s.n/s.hz)
}
async function analyse(blob,title,sample=false,marks=[]){
 if(processing)return
 release();processing=true;cancelled=false
 main.innerHTML=hero('Finding the tune…','Reading audio on your device.','Cancel analysis','cancel','busy')
 await ready
 const x=sample?blob:await decode(blob)
 if(x.length<12000)throw Error('short')
 await call('start',{},null,sample)
 let d
 try{
  for(let i=0;i<x.length;i+=60000){
   if(cancelled)return
   const now=await call('push',{},x.slice(i,i+60000),sample)
   const top=now.windows.at(-1)?.picks[0]
   $('#subtitle').textContent=top?'Possible match · '+tuneName(top.title):clock(now.samples/12000)+' of '+clock(x.length/12000)
  }
  if(!cancelled)d=await call('finish',{},null,sample)
 }finally{
  if(!d)await call('cancel',{},null,sample)
  processing=false
  if(cancelled)render()
 }
 if(!d||cancelled)return
 present(d,sample?wav(x,12000):blob,title,sample,marks,x.length/12000)
}
function present(d,blob,title,sample,marks,duration){
 const groups=d.groups.map(g=>({...g}))
 if(!groups.length&&d.events.length>=5){
  const best=d.windows.flatMap(w=>w.picks).sort((a,b)=>b.score-a.score)[0]
  if(best)groups.push({...best,decision:'review',start:0,end:Math.ceil(duration*200)})
 }
 if(!groups.length)groups.push({title:'Unidentified tune',start:0,end:Math.ceil(duration*200)})
 const id=crypto.randomUUID()
 active={id,title:groups[0].tid?groups.map(g=>tuneName(g.title)).join(' / '):title,doc:d,groups,sample,marks,
  catalogue:!!catalogue,blob,duration,date:Date.now()}
 show()
}
function show(){
 release()
 const {title,groups,doc,blob,marks,sample,catalogue:has,duration}=active
 currentURL=URL.createObjectURL(blob)
 const saved=historyRows.some(v=>v.id===active.id)
 const count=doc.events.length
 main.innerHTML='<div class="row bar">'+btn('return',page()==='sessions'?'Sessions':'Listen','back','text')+btn('save',saved?'Save changes':'Save session','mark')+'</div>'+
 '<section class="panel result"><div class="row"><span class="over">'+(sample?'Synthesised sample':clock(duration)+' recording')+'</span>'+btn('rename','Rename','','text')+'</div><h1>'+esc(title)+'</h1><audio controls playsinline src="'+currentURL+'"></audio><div class="row wraprow"><div class="speed">'+[.5,.75,1,1.25].map(x=>btn('speed:'+x,x+'×','','speedbtn'+(x===1?' selected':''))).join('')+'</div>'+btn('loop','Loop','','text')+btn('focus','Focus melody','','text')+'</div>'+
 (marks.length?'<div class="marks">'+marks.map(s=>btn('seek:'+s,clock(s),'mark','text')).join('')+'</div>':'')+'</section>'+
 '<h2>Matches</h2><section class="panel">'+(!sample&&!has?'<p>Transcription only. Install the catalogue in Settings to identify tunes.</p>':duration<10?'<p>Record at least ten seconds for a title suggestion.</p>':'')+
 groups.map((g,i)=>'<div class="listrow match"><button class="inline" data-act="seek:'+(g.start/200)+'">'+icon('play',17)+' '+clock(g.start/200)+'</button><span><b>'+esc(tuneName(g.title))+'</b><small>'+esc([g.confirmed?'Confirmed':g.tid?'Possible match':'No confident match',g.dance,mode(g.mode),g.shift?'Shift '+(g.shift>0?'+':'')+g.shift:''].filter(Boolean).join(' · '))+'</small></span>'+btn('edit:'+i,g.confirmed?'Change':'Review','right','text')+'</div>').join('')+
 '</section><h2>Transcription</h2><section class="panel"><div class="row wraprow"><b>'+count+' notes · '+doc.ornaments.length+' possible ornaments</b><div>'+btn('midi','MIDI','down','text')+btn('abc','ABC draft','down','text')+'</div></div>'+
 '<div class="notes">'+doc.events.slice(0,200).map(([a,b,m])=>btn('seek:'+a/200,note(m),'','note')).join('')+'</div>'+
 (doc.events.length>200?'<small>First 200 notes shown. Exports include the whole performance.</small>':'')+
 (doc.ornaments.length?'<details><summary>Ornament suggestions</summary>'+doc.ornaments.map(([k,a])=>btn('seek:'+a/200,clock(a/200)+' '+k,'','note')).join('')+'</details>':'')+
 (doc.phrases.length?'<details><summary>Repeated phrases</summary>'+doc.phrases.map(([q,a,b,c,d],i)=>'<p>Phrase '+(i+1)+' '+btn('range:'+a+':'+b,clock(a/200),'play','text')+btn('range:'+c+':'+d,clock(c/200),'play','text')+'</p>').join('')+'</details>':'')+
 '</section><div class="row wraprow">'+btn('archive','Find in my sessions','search','text')+btn('json','Session JSON','down','text')+'</div>'+(saved?btn('delete','Delete session','','text danger'):'')
 const audio=$('audio')
 audio.ontimeupdate=()=>{if(audio.range&&audio.currentTime>=audio.range[1]){audio.currentTime=audio.range[0];audio.play()}}
 window.scrollTo(0,0)
}
const note=m=>['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][m%12]+(Math.floor(m/12)-1)
let editing,options
function edit(i){
 editing=i
 const g=active.groups[i],d=active.doc
 const picks=d.windows.filter(w=>w.start<g.end&&w.start+2000>g.start).flatMap(w=>w.picks).sort((a,b)=>b.score-a.score)
 options=[g,...picks].filter((v,j,arr)=>v.tid&&arr.findIndex(u=>u.tid===v.tid)===j).slice(0,4)
 modal('Review tune',options.map((v,j)=>btn('pick:'+j,esc(tuneName(v.title))+' · '+esc(mode(v.mode)||'Local'),'tick','listrow')).join('')+'<p>Or enter your own title</p><input id="custom" maxlength="160" placeholder="Tune name" aria-label="Tune name">'+btn('custom','Confirm title')+btn('unknown','Leave unidentified','','text'))
}
function choose(v){
 const old=active.groups[editing]
 active.groups[editing]={...v,start:old.start,end:old.end,confirmed:!!v.tid}
 if(!active.renamed)active.title=active.groups.map(g=>tuneName(g.title)).join(' / ')
 close();show()
}
async function save(){
 await memory
 const {id,title,groups,date,duration,marks}=active
 const names={...known}
 const ids=groups.map((g,i)=>{
  if(g.confirmed){names[g.tid]={title:tuneName(g.title),tid:g.tid,mode:g.mode,dance:g.dance};return g.tid}
  return 'pending-'+id+'-'+i
 })
 const actions=[{type:'session',id,sets:groups.some(g=>g.confirmed)?[ids]:[]},...marks.map(t=>({type:'bookmark',id,at:Math.floor(t*200)}))]
 await update(actions,[{id,title,date,duration},...historyRows.filter(v=>v.id!==id)],[[id,active]],names)
 notice('Session saved on this device');show()
}
function download(v,ext){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([v]));a.download='tunecore.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
function fail(e){
 console.error(e)
 if(capture){call('cancel').catch(()=>{});capture.stream.getTracks().forEach(t=>t.stop());capture.node?.disconnect();capture=null}
 processing=false;cancelled=false
 const errors={engine:'Reload to restart the audio engine.',short:'Use a recording at least one second long.',storage:'Device storage unavailable. Free some space and retry.',mic:'Microphone unavailable. Try uploading an audio file.'}
 notice(errors[e.message]||(e.name==='NotAllowedError'?'Microphone permission denied. Try uploading a file.':e.name==='EncodingError'?'Unsupported audio. Try a WAV or MP3.':'Could not complete that action. Please try again.'))
 if(!active)render()
}
$('#file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)analyse(f,f.name).catch(fail)}
function original(a){
 const at=(a.offset||0)+a.currentTime
 URL.revokeObjectURL(a.src);a.src=currentURL;a.currentTime=at
 $('[data-act=focus]').textContent='Focus melody'
}
let previewURL
function releasePreview(){
 dialog.querySelector('audio')?.pause()
 if(previewURL)URL.revokeObjectURL(previewURL)
 previewURL=null
}
dialog.addEventListener('close',releasePreview)
async function archive(a){
 a.pause()
 const at=a.ended?0:a.currentTime+(a.src===currentURL?0:a.offset||0)
 const events=active.doc.events.filter(([start])=>start>=at*200).slice(0,64)
 const rows=historyRows.filter(r=>r.id!==active.id)
 modal('Find in my sessions','<p id="scanning">Comparing melodies…</p>')
 const status=$('#scanning'),current=()=>dialog.open&&status.isConnected
 const hits=[]
 try{
  for(let i=0;i<rows.length;i+=4){
   if(!current())return
   const docs=await Promise.all(rows.slice(i,i+4).map(r=>read(r.id)))
   const records=docs.filter(Boolean).map(({id,doc})=>({id,events:doc.events}))
   hits.push(...await call('archive',{events,records}))
  }
 }catch(e){
  if(current())status.textContent=e.message==='phrase'?'Move playback to the start of a longer, more varied phrase and try again.':'Unable to compare this recording.'
  return
 }
 if(!current())return
 const list=hits.sort((a,b)=>b.score-a.score).slice(0,5)
 modal('Find in my sessions',list.length?'<p>Closest melodies to the phrase at '+clock(at)+'. Listen to check each suggestion.</p>'+list.map(h=>{
  const r=rows.find(r=>r.id===h.id)
  return btn('audition:'+h.id+':'+h.start,'<span><b>'+esc(r.title)+'</b><small>'+clock(h.start/200)+' · '+(h.shift?(h.shift>0?'+':'')+h.shift+' semitones':'Same key')+'</small></span>','play','listrow')
 }).join('')+'<audio id="preview" controls hidden></audio>':'<p>No other saved sessions with enough notes to compare.</p>')
}
async function action(el){
 const [k,v,w]=el.dataset.act.split(':'),a=$('audio')
 if(k==='close'){next=null;return close()}
 if(k==='prefs'&&processing)return notice('Finish listening before opening settings.')
 if(k==='prefs'){next=null;await ready;return settings()}
 if(k==='install'){if(!dialog.open){next=null;dialog.showModal()}return install()}
 if(k==='remove'){await call('remove');catalogue=null;close();if(!active)render();return}
 if(k==='erase'){
  if(confirm('Permanently remove all TuneCore recordings, repertoire and catalogue on this device?')){
   if(await storage)await new Promise((ok,no)=>{const tx=db.transaction('local','readwrite');tx.objectStore('local').clear();tx.oncomplete=ok;tx.onabort=no})
   await call('remove');location.reload()
  }return
 }
 if(k==='skip')return resume()
 if(k==='cancel'){if(capture)return stop(true);cancelled=true;$('#prompt').textContent='Cancelling…';return}
 if(k==='stop')return stop(false)
 if(k==='bookmark'&&capture){capture.marks.push(capture.n/capture.hz);notice('Marked '+clock(capture.n/capture.hz));return}
 if(processing)return
 if(['record','session','upload'].includes(k)){
  await ready
  if(!catalogue)return ask(k)
  if(k==='upload')return $('#file').click()
  return record(k==='session')
 }
 if(k.startsWith('sample')){
  const i=+k.slice(6)
  return analyse(demo(i),tunes[i][0],true).then(()=>{if($('audio'))$('audio').play().catch(()=>{})})
 }
 if(k==='open'){active=await read(v);if(!active)throw Error('storage');return show()}
 if(k==='return')return render()
 if(!active)return
 if(k==='archive')return archive(a)
 if(k==='audition'){
  const player=$('#preview'),item=await read(v)
  if(!dialog.open||!player?.isConnected||!item?.blob)return
  releasePreview()
  player.src=previewURL=URL.createObjectURL(item.blob)
  player.hidden=false;player.currentTime=w/200
  return player.play()
 }
 if(k==='json')return download(JSON.stringify({...active,blob:undefined,format:'tunecore-web-1'}),'json')
 if(k==='save')return save()
 if(k==='delete'&&confirm('Delete this saved session and its audio?')){
  await update([{type:'delete',id:active.id}],historyRows.filter(r=>r.id!==active.id),[[active.id,null]])
  return render()
 }
 if(k==='rename'){const s=prompt('Session name',active.title)?.trim();if(s){active.title=s.slice(0,200);active.renamed=true;show()}return}
 if(k==='edit')return edit(+v)
 if(k==='pick')return choose(options[+v])
 if(k==='custom'){const name=$('#custom').value.trim();if(name)return choose({tid:'local-'+crypto.randomUUID(),title:name});return}
 if(k==='unknown')return choose({title:'Unidentified tune'})
 if(k==='seek'||k==='range'){
  if(a.src!==currentURL)original(a)
  a.range=k==='range'?[v/200,w/200]:null;a.currentTime=a.range?a.range[0]:+v
  a.loop=false;$('[data-act=loop]').textContent=a.range?'Stop loop':'Loop'
  return a.play()
 }
 if(k==='speed'){a.preservesPitch=true;a.playbackRate=+v;document.querySelectorAll('.speedbtn').forEach(t=>t.classList.toggle('selected',t===el));return}
 if(k==='loop'){if(a.range){a.range=null;a.loop=false}else a.loop=!a.loop;el.textContent=a.loop?'Stop loop':'Loop';return}
 if(k==='focus'){
  if(a.src!==currentURL){original(a);return}
  const item=active;el.disabled=true;el.textContent='Filtering…'
  try{
   const pcm=await decode(item.blob),start=Math.max(0,Math.min(Math.floor(a.currentTime*12000),pcm.length-12000))
   const y=await call('focus',{},pcm.slice(start,start+360000))
   if(active===item&&a===$('audio')){a.offset=start/12000;a.src=URL.createObjectURL(wav(new Float32Array(y.buffer),12000));a.range=null;el.textContent='Original audio';notice('Experimental preview · up to 30 seconds');await a.play()}
  }finally{el.disabled=false}
  return
 }
 const events=active.doc.events
 if(k==='midi')download(await call('midi',{events}),'mid')
 if(k==='abc')download((await call('abc',{events,pulse:Math.round(active.doc.pulse_frames[0]||32)})).abc,'abc')
}
document.onclick=e=>{
 const el=e.target.closest('[data-act]')
 if(el)action(el).catch(fail)
}
window.onbeforeunload=e=>{if(capture||processing){e.preventDefault();e.returnValue=true}}
window.onpagehide=()=>{if(capture)stop(true)}
render()
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})

