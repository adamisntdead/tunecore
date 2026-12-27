/** Tune library: search, repertoire by status, what to learn next, and a page for each tune. */
import {call} from './client.mjs'
import {state,ready as stored} from './store.mjs'
import {$,acts,clock,esc,facts,icon,plural,tuneName,when} from './ui.mjs'
import {book,booted,offer} from './views-catalogue.mjs'
import {sheet,status,states,changes} from './views-sheet.mjs'
let query='',filter='',root
const nameOf=id=>state.known[id]?.title||'Untitled tune'
const row=(t,sub)=>'<div class="tunerow"><a class="listrow" href="#tune/'+esc(t.tid)+'"><span class="grow"><b>'+esc(tuneName(t.title))+'</b><small>'+esc(sub??facts(t))+'</small></span></a>'+status(t,true)+'</div>'
const known=id=>({...state.known[id],tid:id,title:nameOf(id)})
async function results(){
 const box=$('#results'),q=query.trim(),lib=$('#library');if(!box)return
 lib.hidden=!!q
 if(!q)return box.innerHTML=''
 const mine=Object.keys(state.lib?.repertoire||{}).filter(id=>nameOf(id).toLowerCase().includes(q.toLowerCase()))
 let list=mine.map(known),bad=false
 if(book.info)try{const r=await call('query',{q,limit:50});list=[...list.filter(t=>!r.some(x=>String(x.tid)===String(t.tid))),...r]}catch(e){console.error(e);bad=true}
 if(query.trim()!==q||!box.isConnected)return
 box.innerHTML=list.length?'<p class="count" role="status">'+(list.length>=50?'First 50 matches':plural(list.length,'tune'))+'</p><section class="card list">'+list.map(t=>row(t,[t.alias&&'also '+tuneName(t.alias),facts(t)].filter(Boolean).join(' · '))).join('')+'</section>':
 '<section class="card lone"><h2>'+(bad?'Search did not work':'No tune called “'+esc(q)+'”')+'</h2><p>'+(bad?'Reload the page and try again.':book.info?'Try part of the name, or another name for it.':'Only your own repertoire is searched until the catalogue is downloaded.')+'</p></section>'
}
async function library(){
 const rep=state.lib?.repertoire||{},ids=Object.keys(rep).sort((a,b)=>nameOf(a).localeCompare(nameOf(b),'en')),has=Object.keys(states).filter(s=>ids.some(id=>rep[id]===s))
 if(!has.includes(filter))filter=''
 const next=await call('library',{state:state.lib,actions:[]}).catch(()=>({learn:[],complete:0,total:0}))
 const box=$('#library');if(!box)return
 const learn=next.learn.filter(t=>state.known[t.tid]).slice(0,5)
 const shown=ids.filter(id=>!filter||rep[id]===filter)
 box.innerHTML='<section><div class="row"><h2>My repertoire</h2><small>'+(ids.length?plural(ids.length,'tune'):'')+'</small></div>'+
 (ids.length?(has.length>1?'<div class="chips" role="group" aria-label="Filter by status">'+['',...has].map(s=>'<button class="chip" data-act="status:'+s+'" aria-pressed="'+(filter===s)+'">'+(s?states[s]:'All')+' <small>'+(s?ids.filter(id=>rep[id]===s).length:ids.length)+'</small></button>').join('')+'</div>':'')+
 '<div class="card list">'+shown.map(id=>row(known(id))).join('')+'</div>':'<div class="card lone"><p>Tunes you add appear here. Search for one above, or confirm a tune in a recording.</p></div>')+'</section>'+
 (learn.length?'<section><div class="row"><h2>Learn next</h2><small>'+(next.total?'You can play '+next.complete+' of '+plural(next.total,'recorded set'):'')+'</small></div><div class="card list">'+learn.map(t=>row(known(t.tid),'Heard '+plural(t.plays,'time')+(t.sets_unlocked?' · completes '+plural(t.sets_unlocked,'set'):''))).join('')+'</div></section>':'')
}
acts.status=s=>{filter=s||'';library()}
changes.addEventListener('change',()=>{if($('#library'))library()})
book.addEventListener('change',()=>{const o=$('#tunesoffer');if(o&&book.info){o.remove();paintSearch()}})
function paintSearch(){const i=$('#query');if(i){i.placeholder=book.info?'Search by name':'Search my repertoire';return results()}}
export async function tunes(main,arg,here){
 await Promise.all([stored,booted.catch(()=>{})])
 if(!here())return
 main.innerHTML='<div class="page"><div class="head"><h1 tabindex="-1">Tunes</h1></div><label class="search big">'+icon('search',22)+'<input id="query" type="search" aria-label="Search tunes by name" autocomplete="off" enterkeyhint="search" value="'+esc(query)+'"></label>'+
 (book.info?'':'<div id="tunesoffer">'+offer('Search every tune on The Session by name, with sheet music, offline.')+'</div>')+'<div id="results"></div><div id="library"></div></div>'
 const i=$('#query');let wait
 i.oninput=()=>{query=i.value;clearTimeout(wait);wait=setTimeout(results,90)}
 await Promise.all([paintSearch(),library()])
}
export async function tune(main,tid,here){
 await Promise.all([stored,booted.catch(()=>{})])
 if(!here())return
 const local=tid.startsWith('local-'),base=known(tid)
 main.innerHTML='<article class="page tunepage"><button class="text back" data-act="up:tunes">'+icon('back',18)+'Back</button><div class="head"><h1 tabindex="-1" id="tunetitle">'+esc(state.known[tid]?.title||(local?'Untitled tune':'Loading…'))+'</h1><p class="meta" id="tunefacts">'+esc(facts(base))+'</p><p class="alias" id="tunealias"></p></div><div id="tunestatus">'+(state.known[tid]||local?status(base):'')+'</div>'+
 (local?'<section class="card"><p>You named this tune yourself, so there is no catalogue sheet music for it.</p></section>':'<section class="card" id="tunesheet"></section>')+'<section id="tunesessions"></section></article>'
 const rows=state.historyRows.filter(r=>(state.lib?.sessions?.[r.id]||[]).some(set=>set.includes(tid)))
 $('#tunesessions').innerHTML='<h2>In my sessions</h2>'+(rows.length?'<div class="card list">'+rows.map(r=>'<a class="listrow" href="#session/'+esc(r.id)+'"><span class="grow"><b>'+esc(r.title)+'</b><small>'+esc(when(r.date))+' · '+clock(r.duration)+'</small></span>'+icon('right')+'</a>').join('')+'</div>':'<p class="quietline">Recordings where you confirm this tune are listed here.</p>')
 let view
 const load=async()=>{view?.destroy();view=await sheet($('#tunesheet'),base,{onload(t){
  if(!here())return
  const s=t.settings[0],full={...s,tid,title:t.title}
  $('#tunetitle').textContent=tuneName(t.title);document.title=tuneName(t.title)+' · TuneCore'
  $('#tunefacts').textContent=[facts(s),s.meter,plural(t.settings.length,'setting')].join(' · ')
  $('#tunestatus').innerHTML=status(full)
  const also=[...new Set((t.aliases||[]).map(tuneName))].filter(a=>a!==tuneName(t.title))
  if(also.length)$('#tunealias').textContent='Also called '+also.slice(0,8).join(', ')+(also.length>8?' and '+(also.length-8)+' more':'')
 }})
 if(!view&&$('#tunetitle')?.textContent==='Loading…')$('#tunetitle').textContent='Tune '+tid}
 const again=()=>{if(here()&&book.info&&!view)load()}
 if(!local){book.addEventListener('change',again);load()}
 return ()=>{view?.destroy();book.removeEventListener('change',again)}
}
