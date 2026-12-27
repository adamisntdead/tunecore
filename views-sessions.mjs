/** Saved recordings, newest first, grouped by month. */
import {elsewhere,state,ready as stored} from './store.mjs'
import {$,acts,clock,esc,icon,plural,when} from './ui.mjs'
import {unsaved} from './views-session.mjs'
let query='',kind=''
const kinds={identify:'Identification',transcribe:'Transcription'}
const row=(r,loose)=>'<a class="listrow'+(loose?' loose':'')+'" href="#session/'+esc(r.id)+'"><span class="disc">'+icon(r.mode==='transcribe'?'score':'search',18)+'</span><span class="grow"><b>'+esc(r.title)+'</b><small>'+esc([when(r.date),clock(r.duration),kinds[r.mode||'identify']].filter(Boolean).join(' · '))+'</small></span>'+icon('right')+'</a>'
function list(){
 const box=$('#sessionlist');if(!box)return
 const q=query.trim().toLowerCase(),all=state.historyRows,rows=all.filter(r=>(!kind||(r.mode||'identify')===kind)&&(!q||(r.title+' '+(r.tunes||[]).join(' ')+' '+new Date(r.date).toLocaleDateString('en-IE',{day:'numeric',month:'long',year:'numeric',weekday:'long'})).toLowerCase().includes(q)))
 const open=q||kind?[]:unsaved()
 const months=Map.groupBy?Map.groupBy(rows,r=>new Date(r.date).toLocaleDateString('en-IE',{month:'long',year:'numeric'})):rows.reduce((m,r)=>{const k=new Date(r.date).toLocaleDateString('en-IE',{month:'long',year:'numeric'});m.has(k)?m.get(k).push(r):m.set(k,[r]);return m},new Map())
 box.innerHTML=(open.length?'<section><div class="row"><h2>Not saved</h2></div><div class="card list">'+open.map(r=>row(r,true)).join('')+'</div></section>':'')+
 (rows.length?[...months].map(([m,v])=>'<section><div class="row"><h2>'+esc(m)+'</h2><small>'+plural(v.length,'session')+' · '+clock(v.reduce((s,r)=>s+(r.duration||0),0))+'</small></div><div class="card list">'+v.map(r=>row(r)).join('')+'</div></section>').join(''):
 all.length?'<section class="card lone"><p>No session matches that.</p></section>':open.length?'':'<section class="card lone"><h2>No saved sessions</h2><p>Record or upload something, then save it to find it here.</p><a class="btn" href="#listen">'+icon('mic')+'Go to Listen</a></section>')
}
acts.kind=k=>{kind=k||'';document.querySelectorAll('[data-act^="kind:"]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.act==='kind:'+kind));list()}
elsewhere.addEventListener('change',list)
export async function sessions(main,arg,here){
 await stored;if(!here())return
 const some=state.historyRows.length>0
 main.innerHTML='<div class="page"><div class="head"><h1 tabindex="-1">Sessions</h1></div>'+(some?'<label class="search big">'+icon('search',22)+'<input id="find" type="search" placeholder="Search by title, tune or date" aria-label="Search sessions" autocomplete="off" value="'+esc(query)+'"></label><div class="chips" role="group" aria-label="Filter by kind">'+[['','All'],...Object.entries(kinds)].map(([k,t])=>'<button class="chip" data-act="kind:'+k+'" aria-pressed="'+(kind===k)+'">'+t+'</button>').join('')+'</div>':'')+'<div id="sessionlist"></div></div>'
 if(some)$('#find').oninput=e=>{query=e.target.value;list()}
 list()
}
