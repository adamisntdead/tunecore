/** One recording: matches, transcription and phrases. Items stay in memory until saved. */
import {call} from './client.mjs'
import {analyse,discard,drafts} from './recorder.mjs'
import {rank,sections} from './evidence.mjs'
import {corrected,fixes} from './corrections.mjs'
import {createEditor,sounded} from './score.mjs'
import {elsewhere,state,ready as stored,read,rowOf,update} from './store.mjs'
import {$,acts,btn,close,clock,dialog,esc,facts,icon,lit,modal,notice,pitch,plural,signed,sure,tuneName,when} from './ui.mjs'
import {book,offer} from './views-catalogue.mjs'
import {player} from './views-player.mjs'
import {sheet,status,transposed} from './views-sheet.mjs'
const items=new Map(),dirty=new Set(),origins=new Map()
/** True while an unfinished recording is open here as a session that is not saved yet. */
export const held=draft=>[...origins.values()].includes(draft)
const release=id=>{const d=origins.get(id);origins.delete(id);if(d)discard(d).catch(()=>{})}
export const unsaved=()=>[...items.values()].filter(v=>dirty.has(v.id)&&!isSaved(v)).reverse()
/** True while a microphone recording would be lost by closing the page. */
export const atRisk=()=>[...items.values()].some(v=>dirty.has(v.id)&&!v.sample)
const isSaved=v=>state.historyRows.some(r=>r.id===v.id)
/** What was opened in this tab, so that a page reloaded before saving can say what is missing. */
const jotted=()=>{try{return JSON.parse(sessionStorage.getItem('tunecore-open'))||{}}catch{return {}}}
const jot=(id,v)=>{try{sessionStorage.setItem('tunecore-open',JSON.stringify(Object.fromEntries([...Object.entries(jotted()),[id,v]].slice(-20))))}catch{}}
const blank=()=>({events:[],ornaments:[],windows:[],groups:[],phrases:[],pulse_frames:[]})
const silent=v=>!v.failed&&!v.doc.events.length&&!v.sections.some(s=>s.chosen||s.candidates.length)
function naming(v){
 const names=v.sections.map(s=>s.chosen||s.state==='match'&&s.candidates[0]).filter(Boolean).map(c=>tuneName(c.title))
 const day=', '+new Date(v.date).toLocaleDateString('en-IE',{day:'numeric',month:'short'})
 // A whole evening of names is no title.
 return names.length>3?plural(names.length,'tune')+day:names.length?names.join(' / '):v.fallback||(silent(v)?'Nothing heard':v.mode==='identify'?'Unidentified tune':'Untitled tune')+day
}
export function create({doc,blob,duration,marks=[]},{mode,title,sample=false,date=Date.now(),failed=false,draft}){
 // A recording keeps the id of its draft, so its address still works after a reload.
 const id=draft||crypto.randomUUID?.()||date+'-'+Math.random().toString(36).slice(2)
 const v={id,mode,sample,date,duration,marks:[...marks].sort((a,b)=>a-b),blob,doc:doc||blank(),catalogue:sample||!!book.info,fallback:title,scores:{},failed,format:2}
 split(v);v.title=sample&&title?title:naming(v)
 items.set(id,v);dirty.add(id);if(draft)origins.set(id,draft);else jot(id,{title:v.title,sample})
 return id
}
const whole=v=>Math.ceil(v.duration*200)
function split(v){
 v.sections=sections(v.doc).map(s=>({...s}))
 if(!v.sections.length)v.sections=[{start:0,end:whole(v),state:'none',candidates:[]}]
}
/** Records saved by earlier versions hold groups instead of ranked sections. */
function modern(v){
 v.scores??={};v.marks??=[];v.sample??=false;v.doc={...blank(),...v.doc}
 v.mode??=v.catalogue||v.sample||v.groups?.some(g=>g.tid)?'identify':'transcribe'
 if(!v.sections){
  v.renamed=true
  v.sections=(v.groups?.length?v.groups:[{start:0,end:whole(v)}]).map(g=>{
   const r=rank(v.doc.windows.filter(w=>w.start<g.end&&w.start+2000>g.start))
   const {tid,sid,title,mode,meter,dance,shift}=g
   return {start:g.start,end:g.end,state:r.state,candidates:r.candidates,chosen:g.confirmed?{tid,sid,title,mode,meter,dance,shift}:null}
  })
 }
 return v
}
let cur=null
const touch=()=>{if(!cur)return;dirty.add(cur.item.id);items.set(cur.item.id,cur.item);head()}
const retitle=()=>{const v=cur.item;if(!v.renamed)v.title=naming(v)}

function head(){
 const v=cur.item,saved=isSaved(v),d=dirty.has(v.id)
 lit(saved?'sessions':'listen')
 $('#head').innerHTML='<div class="row"><button class="text back" data-act="back">'+icon('back',18)+'Back</button><div class="row"><small class="saved" role="status">'+(saved?d?'Unsaved changes':'Saved on this device':'Not saved')+'</small>'+(d||!saved?btn('save',saved?'Save changes':'Save','','btn'):'')+'</div></div>'+
 (cur.naming?'<form class="rename" id="rename"><input id="newname" maxlength="200" aria-label="Session name" value="'+esc(v.title)+'"><button class="btn">Done</button></form>':
 '<h1 tabindex="-1"'+(v.title.length>34?' class="long"':'')+'>'+esc(v.title)+' <button class="icon pen" data-act="rename" aria-label="Rename">'+icon('edit',18)+'</button></h1>')+
 '<p class="meta">'+esc([v.sample?'Synthesised sample':v.mode==='transcribe'?'Transcription':'Identification',when(v.date),clock(v.duration),v.sections.length>1?plural(v.sections.length,'tune'):''].filter(Boolean).join(' · '))+'</p>'
 const f=$('#rename')
 if(f){const i=$('#newname');i.focus();i.select();f.onsubmit=e=>{e.preventDefault();const s=i.value.trim();cur.naming=false;if(s&&s!==v.title){v.title=s;v.renamed=true;if(v.scores.all&&!v.scores.all.edited)delete v.scores.all;touch();if(cur.tab==='notes')tab('notes')}else head();$('.pen')?.focus()};i.onkeydown=e=>{if(e.key==='Escape'){cur.naming=false;head();$('.pen').focus()}}}
}
const tabs=[['matches','Matches'],['notes','Transcription'],['phrases','Phrases']]
function tab(k,focus){
 cur.view?.destroy();cur.view=null;cur.job?.abort();cur.job=null;shut()
 cur.tab=k;cur.item.tab=k
 $('#tabs').innerHTML=tabs.map(([v,t])=>'<button role="tab" id="tab-'+v+'" data-act="tab:'+v+'" aria-controls="panel" aria-selected="'+(v===k)+'" tabindex="'+(v===k?0:-1)+'">'+t+'</button>').join('')
 if(focus)$('#tab-'+k).focus()
 const p=$('#panel');p.setAttribute('aria-labelledby','tab-'+k);p.innerHTML=''
 return {matches,notes,phrases}[k](p)
}
const span=s=>clock(s.start/200)+' – '+clock(s.end/200)
const wide=()=>matchMedia('(min-width:1000px)').matches,many=3
/** On a phone every tune on the list has to stay in view, so its sheet music waits for a tap. */
const openState=v=>v.sections.map(s=>!s.chosen&&s.state==='match'&&wide()&&v.sections.length<=many?0:-1)
const title=(s,i,n)=>s.chosen?'Confirmed':s.state==='match'?'Sounds like':s.candidates.length?s.state==='unsure'?'Not certain. The closest tunes':'No convincing match. The closest tunes':n>1?'Unidentified':'No match'
function matches(p){
 const v=cur.item,n=v.sections.length
 if(v.failed)return p.innerHTML='<section class="card"><h2>Not analysed yet</h2><p>The recording is safe, but reading it did not finish.</p>'+btn('identify','Try again')+'</section>'
 if(!v.catalogue&&!v.sections.some(s=>s.chosen)){
  p.innerHTML='<section class="card ask"><h2>Which tune is this?</h2>'+(book.info?'<p>Compare this recording with the tune catalogue on your device.</p>'+btn('identify','Find the tune','search'):offer('Download the tune catalogue once, then this recording is named straight away. Your audio stays on this device.'))+'</section>'
  cur.wants=true
  return
 }
 if(silent(v))return p.innerHTML='<section class="card"><h2>Nothing was heard</h2><p>'+(v.duration<10?'This recording is '+clock(v.duration)+' long. Naming a tune needs at least ten seconds of music.':'There is no melody in this recording. Listen back to check that the microphone picked it up.')+'</p></section>'
 p.innerHTML=n>many?'<div class="card list setlist">'+v.sections.map((s,i)=>'<section class="folded" id="sec-'+i+'">'+folded(s,i)+'<div class="section secbody" id="set-'+i+'" hidden></div></section>').join('')+'</div>':v.sections.map((s,i)=>'<section class="card section" id="sec-'+i+'">'+section(s,i,n)+'</section>').join('')
 if(n>many)[...cur.unfolded].forEach(i=>fold(i,true))
 v.sections.forEach((s,i)=>{if(cur.open[i]>=0)unfold(i,cur.open[i],true)})
}
/** One line of a long set: time, best name and how sure it is. */
function folded(s,i){
 const c=s.chosen||s.candidates[0]
 return '<button class="listrow" data-act="fold:'+i+'" aria-expanded="false" aria-controls="set-'+i+'"><time>'+clock(s.start/200)+'</time><span class="grow"><b>'+esc(c&&(s.chosen||s.state!=='none')?tuneName(c.title):'Unidentified')+'</b><small>'+esc(c&&(s.chosen||s.state!=='none')?facts(c)||'Your own title':c?'Closest: '+tuneName(c.title):'No match')+'</small></span>'+(s.chosen?'<span class="tag good">'+icon('tick',15)+'<span class="wide">Confirmed</span></span>':c?sure(c):'')+icon('open',20)+'</button>'
}
function fold(i,on){
 const box=$('#set-'+i);if(!box)return
 box.querySelectorAll('.candbody').forEach(drop)
 box.hidden=!on;box.previousElementSibling.setAttribute('aria-expanded',!!on);cur.unfolded[on?'add':'delete'](i)
 box.innerHTML=on?section(cur.item.sections[i],i,cur.item.sections.length):''
}
acts.fold=i=>{cur.open[i]=-1;fold(+i,$('#set-'+i).hidden)}
function section(s,i,n){
 const v=cur.item,c=s.chosen
 let list=s.candidates
 if(c&&!list.some(x=>String(x.tid)===String(c.tid)))list=[{...c,mine:true},...list]
 return (n>1?'<div class="row"><span class="over">Tune '+(i+1)+' of '+n+'</span><button class="chip" data-act="part:'+i+'">'+icon('play',14)+span(s)+'</button></div>':'')+
 '<div class="row wraprow"><h2'+(s.state==='match'||c?' class="lead"':'')+'>'+esc(title(s,i,n))+'</h2>'+(list.length?'<small class="cue">Tap a tune to see its notes</small>':'')+'</div>'+
 (list.length?'<ol class="cands">'+list.map((x,j)=>'<li class="cand'+(!j&&(s.state==='match'||c)?' first':'')+'" data-tid="'+esc(x.tid)+'"><button class="candhead" data-act="cand:'+i+':'+j+'" aria-expanded="false" aria-controls="body-'+i+'-'+j+'"><span class="grow"><b>'+esc(tuneName(x.title))+'</b><small>'+esc(facts(x)||'Your own title')+'</small></span>'+
  (c&&String(c.tid)===String(x.tid)?'<span class="tag good">'+icon('tick',15)+'<span class="wide">Confirmed</span></span>':x.mine?'':sure(x))+icon('open',20)+'</button><div class="candbody" id="body-'+i+'-'+j+'" hidden></div></li>').join('')+'</ol>':
 v.duration<10&&!c?'<p>Naming a tune needs at least ten seconds of music. This recording is '+clock(v.duration)+' long.</p>':c?'':'<p>Nothing in the catalogue came close. Try a longer or clearer recording, or name it yourself.</p>')+
 (!c&&s.state==='match'&&list.length===1?'<p class="only">No other tune made the shortlist.</p>':'')+
 (c?'<div class="learnrow"><span>Do you play it?</span>'+status(c)+'</div>':'')+
 '<div class="acts">'+btn('other:'+i,c?'Change tune':list.length?'It’s another tune':'Name it','search','text')+'</div>'
}
const listed=(s)=>s.chosen&&!s.candidates.some(x=>String(x.tid)===String(s.chosen.tid))?[s.chosen,...s.candidates]:s.candidates
/** End a tune's sheet music and its playback, also when it is still being opened. */
const drop=b=>{b.job=null;b.view?.destroy();b.view=null}
const shut=()=>document.querySelectorAll('.candbody').forEach(drop)
async function unfold(i,j,quiet){
 const body=$('#body-'+i+'-'+j);if(!body)return
 const headEl=body.previousElementSibling,opened=headEl.getAttribute('aria-expanded')==='true'
 if(opened&&!quiet){headEl.setAttribute('aria-expanded','false');body.hidden=true;drop(body);body.innerHTML='';cur.open[i]=-1;return}
 for(const el of document.querySelectorAll('#sec-'+i+' .candbody'))if(el!==body&&!el.hidden){el.hidden=true;drop(el);el.innerHTML='';el.previousElementSibling.setAttribute('aria-expanded','false')}
 drop(body);const job=body.job={}
 headEl.setAttribute('aria-expanded','true');body.hidden=false;cur.open[i]=j
 const v=cur.item,s=v.sections[i],c=listed(s)[j],at=c.starts?.find(f=>f>=s.start)??c.starts?.[0]??s.start,mine=s.chosen&&String(s.chosen.tid)===String(c.tid)
 body.innerHTML='<div class="candacts">'+(mine?'':btn('pick:'+i+':'+j,'This is it','tick'))+'<button class="quiet" data-act="hear:'+at/200+'" aria-label="Play your recording from '+clock(at/200)+'">'+icon('play',16)+'Hear '+clock(at/200)+'</button>'+(String(c.tid).startsWith('local-')?'':'<a class="text" href="#tune/'+esc(c.tid)+'">Tune page'+icon('right',16)+'</a>')+'</div><div class="sheetbox"></div>'
 if(String(c.tid).startsWith('local-'))return
 const view=await sheet(body.querySelector('.sheetbox'),c,{shift:c.shift||0,played:true})
 if(body.job===job&&body.isConnected)body.view=view;else view?.destroy()
}
acts.cand=(i,j)=>unfold(+i,+j)
acts.hear=t=>cur.player.seek(+t)
acts.part=i=>cur.player.seek(cur.item.sections[i].start/200)
acts.pick=(i,j)=>choose(+i,listed(cur.item.sections[i])[j])
function choose(i,c){
 const v=cur.item,s=v.sections[i]
 if(c){const {tid,sid,title,mode,meter,dance,shift,starts}=c;s.chosen={tid,sid,title,mode,meter,dance,shift,starts}}else{s.chosen=null;s.state='none'}
 for(const k of [key(s),'all'])if(v.scores[k]&&!v.scores[k].edited)delete v.scores[k]
 cur.open[i]=-1;cur.unfolded.delete(i)
 retitle();touch();tab('matches')
 notice(c?'Confirmed: '+tuneName(c.title):'Left unidentified')
 $('#sec-'+i)?.scrollIntoView({block:'nearest'})
}
let field=0,hits=[]
acts.other=i=>{
 field=+i;hits=[]
 modal('Name this tune',(book.info?'<label class="search">'+icon('search')+'<input id="namequery" type="search" placeholder="Search the catalogue" aria-label="Search the catalogue" autocomplete="off"></label><div id="namehits" class="hits"></div><h3>Not listed?</h3>':'')+
 '<form id="ownname" class="rename"><input id="custom" maxlength="160" placeholder="Your own title" aria-label="Your own title"><button class="btn">Use title</button></form>'+btn('unknown','Leave unidentified','','text'))
 $('#ownname').onsubmit=e=>{e.preventDefault();const t=$('#custom').value.trim();if(t){close();choose(field,{tid:'local-'+crypto.randomUUID(),title:t})}}
 const q=$('#namequery')
 if(q){q.focus();q.oninput=async()=>{
  const s=q.value.trim(),r=s?await call('query',{q:s,limit:20}).catch(()=>[]):[]
  if(q.value.trim()!==s||!q.isConnected)return
  hits=r;$('#namehits').innerHTML=r.map((t,j)=>'<button class="listrow" data-act="named:'+j+'"><span class="grow"><b>'+esc(tuneName(t.title))+'</b><small>'+esc([t.alias&&'also '+tuneName(t.alias),facts(t)].filter(Boolean).join(' · '))+'</small></span></button>').join('')||(s?'<p>No tune with that name.</p>':'')
 }}
}
acts.named=j=>{const c=hits[j],s=cur.item.sections[field],same=s.candidates.find(x=>String(x.tid)===String(c.tid));close();choose(field,same||{...c,shift:c.shift||0})}
acts.unknown=()=>{close();choose(field,null)}
/** Listen back to the stored audio, now that names are available. */
acts.identify=async()=>{
 const c=cur,v=c.item,p=$('#panel')
 if(c.job)return
 shut()
 const job=c.job=new AbortController()
 p.innerHTML='<section class="card"><h2>Finding the tune…</h2><p id="part">Reading the recording.</p><progress max="1" value="0" aria-label="Progress"></progress>'+btn('halt','Cancel','','text')+'</section>'
 try{
  await stored
  const out=await analyse(v.blob,{sample:v.sample,mode:'identify',signal:job.signal,onupdate({seconds,duration}){
   if(cur!==c||c.job!==job)return
   p.querySelector('progress').value=seconds/(duration||v.duration);$('#part').textContent=clock(seconds)+' of '+clock(v.duration)}})
  if(cur!==c||c.job!==job)return
  c.job=null;v.doc=out.doc;v.catalogue=v.sample||!!book.info;v.failed=false;split(v);retitle()
  for(const k in v.scores)if(!v.scores[k].edited)delete v.scores[k]
  c.open=openState(v);c.unfolded.clear();touch();c.player.pin();tab('matches')
 }catch(e){
  if(cur!==c||e.name==='AbortError')return
  console.error(e);c.job=null
  p.innerHTML='<section class="card"><h2>That did not finish</h2><p>The recording is safe.</p>'+btn('identify','Try again')+'</section>'
 }
}
acts.halt=()=>{cur.job?.abort();cur.job=null;tab(cur.tab)}
const key=s=>s.start+':'+s.end
/** The part of the recording that is written out under a section. Together they cover all of it. */
const reach=(v,s)=>{const i=v.sections.indexOf(s);return [i?s.start:0,v.sections[i+1]?.start??Infinity]}
function request(v,k){
 const s=k==='all'?v.sections.length===1?v.sections[0]:null:v.sections.find(s=>key(s)===k)
 const c=s&&(s.chosen||s.state==='match'&&s.candidates[0]),[from,to]=s?reach(v,s):[0,Infinity],within=t=>t>=from&&t<to,events=v.doc.events.filter(e=>within(e[0]))
 if(events.length<2)return null
 const args={events,pulse_frames:v.doc.pulse_frames,ornaments:v.doc.ornaments.filter(o=>within(o[1])),strikes:v.doc.strikes?.filter(x=>within(x[0])),title:c?tuneName(c.title):k==='all'?v.title:'Tune '+(v.sections.indexOf(s)+1)}
 if(c?.meter&&c.mode)args.hint={meter:c.meter,mode:transposed(c.mode,c.shift||0),dance:c.dance||''}
 return args
}
/** Every tune of a set in one piece of sheet music, each in its own metre and key. */
async function joined(v){
 const out={abc:'',notes:[],joined:true}
 for(const s of v.sections){
  const p=await score(v,key(s));if(!p)continue
  if(!out.abc){out.abc=p.abc.trimEnd();out.notes=p.notes.map(r=>[...r]);continue}
  const at=/^K:.*\n?/m.exec(p.abc),cut=at?at.index+at[0].length:0,field=n=>p.abc.slice(0,cut).match(RegExp('^'+n+':.*','m'))?.[0]
  const head='\n'+['T','M','Q','K'].map(field).filter(Boolean).join('\n')+'\n',move=out.abc.length+head.length-cut
  out.abc+=head+p.abc.slice(cut).trimEnd()
  for(const [a,b,...r] of p.notes)out.notes.push([a+move,b+move,...r])
 }
 return out.abc?out:null
}
async function score(v,k){
 const old=v.scores[k],set=k==='all'&&v.sections.length>1
 if(old&&(!set||old.edited||old.joined))return old
 if(set)return v.scores.all=await joined(v)
 const args=request(v,k)
 return args&&(v.scores[k]=await call('notate',args))
}
/** Take in edits the editor has not reported yet. */
function settle(){cur.view?.flush()}
/** Write a part out again with other bar lines. What was changed by hand since it was last written out is worked into the detected notes first. */
async function renotate(args,{abc,notes,made,...rest}){
 const fresh=fixes(sounded(made.abc,made.notes),sounded(abc,notes)),all=[...made.fixes||[],...fresh]
 const r=await call('notate',{...args,...all.length?corrected(args.events,args.strikes,all):{},...rest})
 const now=sounded(r.abc,r.notes),kept=([s,e,m])=>now.some(n=>n[0]<=(s+e)/2&&n[1]>=(s+e)/2&&n[2]===m)
 return {...r,fixes:all,lost:fresh.filter(f=>!f[2].every(kept)).length}
}
/** Noise and talking also give notes, but far more of them, far shorter, and in no key. Checked on generated audio only. */
function quality(events,seconds){
 if(events.length<12)return 'ok'
 const long=events.map(e=>e[1]-e[0]).sort((a,b)=>a-b)[events.length>>1],rate=events.length/seconds,weight=Array(12).fill(0)
 let sum=0;for(const [a,b,m] of events){weight[m%12]+=b-a;sum+=b-a}
 const inKey=Math.max(...weight.map((_,i)=>[0,2,4,5,7,9,11].reduce((v,d)=>v+weight[(i+d)%12],0)))/sum
 return inKey<.8&&rate>8.5||long<=16&&rate>9?'none':inKey<.86||rate>9||long<18?'doubt':'ok'
}
acts.anyway=()=>{cur.item.anyway=true;touch();cur.view?.destroy();cur.view=null;return notes($('#panel'),cur.part)}
async function notes(p,k){
 const c=cur,v=c.item,many=v.sections.length>1
 k??=c.part??(many?key(v.sections[0]):'all')
 if(k!=='all'&&!v.sections.some(s=>key(s)===k))k='all'
 c.part=k
 const chosen=v.sections.every(s=>s.chosen),heard=v.sections.filter(s=>!s.chosen&&s.state==='match').map(s=>tuneName(s.candidates[0].title))
 const which=v.mode==='transcribe'&&!v.sample&&!chosen?'<div class="which"><span>'+(heard.length?'Sounds like <b>'+esc(heard.join(' / '))+'</b>':book.info||v.catalogue?'Want its name?':'Naming a tune needs the catalogue.')+'</span>'+btn('which',heard.length?'See the match'+(heard.length>1?'es':''):'Which tune is this?','search','quiet')+'</div>':''
 p.innerHTML=(many?'<div class="chips strip" role="group" aria-label="Part of the recording">'+[...v.sections.map((s,i)=>[key(s),(i+1)+' '+(s.chosen||s.state==='match'?tuneName((s.chosen||s.candidates[0]).title):span(s))]),['all','Whole recording']].map(([q,t])=>'<button class="chip" data-act="piece:'+q.replace(':','-')+'" aria-pressed="'+(q===k)+'">'+esc(t)+'</button>').join('')+'</div>':'')+
 (heard.length?which:'')+
 '<div id="editor" class="editorcard"><p class="wait">Writing out the notes…</p></div>'+(heard.length?'':which)
 const strip=p.querySelector('.strip'),on=strip?.querySelector('[aria-pressed=true]');if(on)strip.scrollLeft=on.offsetLeft-strip.offsetLeft-40
 const host=$('#editor'),ask=request(v,k),near=v.sections.filter(s=>k==='all'||key(s)===k)
 // Sheet music that has a name, or that someone has worked on, is never held back.
 const grade=!ask||v.sample||v.scores[k]?.edited||near.some(s=>s.chosen||s.state==='match')?'ok':quality(ask.events,k==='all'?v.duration:(Math.min(whole(v),reach(v,near[0])[1])-reach(v,near[0])[0])/200)
 if(grade==='none'&&!v.anyway){host.classList.add('card');return host.innerHTML='<h2>No clear melody</h2><p>This sounds like talking or background noise, not a tune. A recording closer to the instrument may help.</p>'+btn('anyway','Show the notes anyway','','quiet')}
 let s
 try{
  s=await score(v,k)
  // Sheet music edited in an earlier version does not say what it was like before.
  if(s?.edited&&!s.made&&!s.joined&&ask){const {abc,notes}=await call('notate',ask);s.made={abc,notes}}
 }catch(e){
  console.error(e)
  if(cur!==c||!host.isConnected)return
  host.classList.add('card');host.innerHTML='<h2>No notation</h2><p>These notes could not be written out. The recording itself is fine.</p>'+btn('tab:notes','Try again')
  return
 }
 if(cur!==c||!host.isConnected)return
 if(!s){host.classList.add('card');return host.innerHTML='<h2>No clear notes</h2><p>'+(v.failed?'This recording was not analysed. Open Matches to try again.':'Nothing here sounded like a melody. A recording closer to the instrument may help.')+'</p>'}
 host.innerHTML=grade==='ok'?'':'<p class="doubtful">These notes are uncertain. The recording may be noisy, or hold more than one melody.</p>'
 c.view=createEditor(host,{abc:s.abc,notes:s.notes,audio:c.player.audio,title:v.title,made:s.made,guesses:ask?.hint?null:s.guesses===undefined?s.mode_guesses:s.guesses,
  onchange(t){if(t.abc===s.abc){if(String(t.notes)!==String(s.notes)||t.guesses===null&&s.guesses!==null){s.notes=t.notes;s.guesses=t.guesses;touch()}return}Object.assign(s,t);s.edited=true;if(k!=='all'&&v.scores.all&&!v.scores.all.edited)delete v.scores.all;if(t.title&&(k==='all'||!many)&&t.title!==v.title){v.title=t.title;v.renamed=true}touch()},
  ...!s.joined&&{onrenotate:o=>renotate(request(v,k),o)}})
}
acts.piece=k=>{cur.view?.destroy();cur.view=null;return notes($('#panel'),k.replace('-',':'))}
acts.which=async()=>{await tab('matches');if(cur.wants&&book.info)acts.identify()}
function phrases(p){
 const v=cur.item,d=v.doc
 const play=(a,b)=>'<button class="chip" data-act="range:'+a+':'+b+'">'+icon('loop',15)+clock(a/200)+' – '+clock(b/200)+'</button>'
 p.innerHTML='<section class="card"><h2>Repeated phrases</h2>'+(d.phrases.length?'<p>Tap to loop one playing, then the other.</p><ol class="phrases">'+d.phrases.map(([,a,b,x,y])=>'<li>'+play(a,b)+play(x,y)+'</li>').join('')+'</ol>':'<p>No phrase was clearly played twice.</p>')+'</section>'+
 '<section class="card"><h2>Ornaments</h2>'+(d.ornaments.length?'<p>Estimated from timing. Tap to hear each one.</p><div class="chips">'+d.ornaments.map(([k,a,,m])=>'<button class="chip" data-act="hear:'+Math.max(0,a/200-.4)+'">'+esc(k[0].toUpperCase()+k.slice(1))+(m?' on '+pitch(m)[0]:'')+' <small>'+clock(a/200)+'</small></button>').join('')+'</div>':'<p>None found.</p>')+'</section>'+
 '<section class="card"><h2>Find in my sessions</h2><p>Looks for the phrase at the current playing position in your other recordings, in any key.</p>'+btn('archive','Find this phrase','search','quiet')+'</section>'
}
acts.range=(a,b)=>cur.player.range(a/200,b/200)
acts.tab=k=>tab(k,true)
acts.rename=()=>{cur.naming=true;head()}
acts.save=async()=>{
 settle();const v=cur.item;await stored
 const names={}
 const ids=v.sections.map((s,i)=>{const g=s.chosen;if(g?.tid){names[g.tid]={title:tuneName(g.title),tid:g.tid,mode:g.mode,dance:g.dance,meter:g.meter};return String(g.tid)}return 'pending-'+v.id+'-'+i})
 const actions=[{type:'session',id:v.id,sets:v.sections.some(s=>s.chosen)?[ids]:[]},...v.marks.map(t=>({type:'bookmark',id:v.id,at:Math.floor(t*200)}))]
 try{await update(actions,{put:rowOf(v),names,extra:[[v.id,v]]})}
 catch(e){console.error(e);return notice(e.name==='QuotaExceededError'?'This device is out of space. Delete an old session, then save again.':'This browser would not store the session. Download the notes and recording instead.')}
 dirty.delete(v.id);items.delete(v.id);release(v.id);if(cur?.item===v)head();notice('Saved on this device')
}
export function download(v,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(v instanceof Blob?v:new Blob([v]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000)
}
const file=v=>v.title.replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,60)||'tunecore'
acts.json=()=>{settle();const {tab,blob,...v}=cur.item;download(JSON.stringify({...v,format:'tunecore-web-2'}),file(v)+'.json')}
acts.wav=()=>{const b=cur.item.blob;download(b,file(cur.item)+'.'+({'audio/wav':'wav','audio/x-wav':'wav','audio/mpeg':'mp3','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/ogg':'ogg','audio/flac':'flac','audio/webm':'webm'}[b.type]||'audio'))}
acts.delete=async()=>{
 const v=cur.item,saved=isSaved(v)
 if(!confirm(saved?'Delete this session and its recording?':'Discard this recording?'))return
 if(saved)await update([{type:'delete',id:v.id}],{drop:v.id,extra:[[v.id,null]]})
 items.delete(v.id);dirty.delete(v.id);release(v.id);acts.up(saved?'sessions':'listen');notice('Deleted')
}
let preview
function hush(){dialog.querySelector('#preview')?.pause();if(preview)URL.revokeObjectURL(preview);preview=null}
dialog.addEventListener('close',hush)
acts.archive=async()=>{
 const c=cur,v=c.item,at=c.player.audio.ended?0:c.player.at();c.player.audio.pause()
 const events=v.doc.events.filter(e=>e[0]>=at*200).slice(0,64),rows=state.historyRows.filter(r=>r.id!==v.id)
 modal('Find in my sessions','<p id="scanning">Comparing melodies…</p>')
 const line=$('#scanning'),here=()=>dialog.open&&line.isConnected,out=[]
 try{for(let i=0;i<rows.length;i+=4){
  if(!here())return
  const docs=await Promise.all(rows.slice(i,i+4).map(r=>read(r.id)))
  out.push(...await call('archive',{events,records:docs.filter(d=>d?.doc?.events?.length).map(({id,doc})=>({id,events:doc.events}))}))
 }}catch(e){
  if(here())line.textContent=e.message==='phrase'?'This phrase is too short or plain to search for. Move playback to the start of a longer one.':'Your sessions could not be compared.'
  return
 }
 if(!here())return
 const list=out.sort((a,b)=>b.score-a.score).slice(0,5)
 modal('Find in my sessions',list.length?'<p>Closest to the phrase at '+clock(at)+'. Tap to listen.</p>'+list.map(h=>{const r=rows.find(r=>r.id===h.id);return '<button class="listrow" data-act="audition:'+esc(h.id)+':'+h.start+'"><span class="disc">'+icon('play',16)+'</span><span class="grow"><b>'+esc(r.title)+'</b><small>'+clock(h.start/200)+' · '+(h.shift?signed(h.shift)+' semitones':'same key')+'</small></span></button>'}).join('')+'<audio id="preview" controls hidden></audio>':'<p>'+(rows.length?'Nothing similar in your other sessions.':'Save other sessions first, then search across them here.')+'</p>')
}
acts.audition=async(id,start)=>{
 const el=$('#preview'),v=await read(id);if(!dialog.open||!el?.isConnected||!v?.blob)return
 hush();el.src=preview=URL.createObjectURL(v.blob);el.hidden=false;el.currentTime=start/200;await el.play()
}
book.addEventListener('change',()=>{
 if(!cur||!book.info||!$('#panel'))return
 if(cur.tab==='matches'&&cur.wants&&!cur.item.catalogue)acts.identify()
 else if(cur.tab==='matches')document.querySelectorAll('.candbody:not([hidden])').forEach(b=>{const [,i,j]=b.id.split('-');if(!b.view)unfold(+i,+j,true)})
})
elsewhere.addEventListener('change',()=>{if(cur&&$('#head'))head()})
export async function session(main,id,here){
 await stored
 let v=items.get(id)
 if(!v)try{v=await read(id)}catch{}
 if(!here())return
 if(!v){
  const d=(await drafts().catch(()=>[])).find(d=>String(d.id)===id),was=jotted()[id]
  if(!here())return
  lit(d||was?'listen':'sessions')
  main.innerHTML='<section class="card lone"><h1 tabindex="-1">'+(d?'Not saved yet':was?'This was not saved':'Session not found')+'</h1>'+
  (d?'<p>The page closed before this recording was saved. It is still on this device: '+esc(when(d.date))+', '+clock(d.seconds)+'.</p>'+btn('recover:'+esc(d.id),'Open the recording'):
  was?'<p>“'+esc(was.title)+'” was open here, but the page closed before you saved it. '+(was.sample?'Play the sample again':'Open the file again')+' from Listen.</p><a class="btn" href="#listen">Go to Listen</a>':
  '<p>It was not saved, or it was deleted from this device.</p><a class="btn" href="#sessions">All sessions</a>')+'</section>'
  return
 }
 modern(v)
 cur={item:v,open:openState(v),unfolded:new Set(),tab:null}
 main.innerHTML='<article class="session"><div id="head"></div><div class="player" id="player" role="group" aria-label="Recording"></div><div class="tabs" id="tabs" role="tablist" aria-label="Views"></div><div id="panel" role="tabpanel"></div>'+
 '<footer class="foot">'+btn('wav','Download recording','down','text')+btn('json','Backup file','down','text')+btn('delete',isSaved(v)?'Delete session':'Discard','bin','text danger')+'</footer></article>'
 head()
 const own=cur
 cur.player=player($('#player'),v,touch)
 // Sheet music and the recording never sound together.
 $('#panel').addEventListener('click',e=>{if(e.target.closest('.sc-view [data-do=play]'))own.player.audio.pause()})
 own.player.audio.addEventListener('play',()=>document.querySelectorAll('.sc-view .sc-live').forEach(b=>b.click()))
 tab(v.tab||(v.mode==='transcribe'?'notes':'matches'))
 return ()=>{own.player.destroy();own.view?.destroy();own.job?.abort();shut();if(cur===own)cur=null}
}
