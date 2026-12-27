/** Shell: navigation, routing and the click dispatcher. Pages live in views-*.mjs. */
import {failure} from './client.mjs'
import {ready as stored} from './store.mjs'
import {$,acts,cap,close,dialog,icon,lit,notice} from './ui.mjs'
import {listen,busy} from './views-listen.mjs'
import {session,atRisk} from './views-session.mjs'
import {sessions} from './views-sessions.mjs'
import {tunes,tune} from './views-tunes.mjs'
import {dress} from './views-settings.mjs'
const main=$('main'),routes={listen,sessions,session,tunes,tune}
const titles={listen:'Listen',sessions:'Sessions',session:'Session',tunes:'Tunes',tune:'Tune'}
$('nav').innerHTML=['listen','sessions','tunes'].map(k=>'<a href="#'+k+'">'+icon(k,20)+'<span>'+cap(k)+'</span></a>').join('')
$('#prefs').innerHTML=icon('settings',22)
$('#prefs').dataset.act='prefs'
dress()
let turn=0,leave,step=0,first=true
const places=new Map()
const plain=v=>{try{return decodeURIComponent(v)}catch{return ''}}
const parse=()=>{const [,k,v]=/^#(\w+)(?:\/(.+))?$/.exec(location.hash)||[];return k==='learn'?['tunes']:routes[k]?[k,v&&plain(v)]:['listen']}
async function render(){
 const mine=++turn,here=()=>mine===turn,[k,v]=parse()
 // History entries are numbered, so an entry that already has a number is being returned to.
 const returning=history.state?.n!=null,n=returning?history.state.n:first?0:step+1
 step=n;if(!returning)history.replaceState({n},'')
 leave?.();leave=null
 if(dialog.open)close()
 // A session lights its own section, as one that is not saved yet still belongs to Listen.
 if(k!=='session')lit(k==='tune'?'tunes':k)
 document.title=titles[k]+' · TuneCore';main.dataset.page=k;main.setAttribute('aria-busy','true')
 let done
 try{done=await routes[k](main,v,here)}catch(e){
  console.error(e)
  if(here())main.innerHTML='<section class="card lone"><h1 tabindex="-1">This page did not open</h1><p>Reload to try again. Your saved sessions are not affected.</p><button class="btn" data-act="reload">Reload</button></section>'
 }
 if(!here())return done?.()
 leave=done;main.removeAttribute('aria-busy')
 if(k==='session'&&$('h1'))document.title=$('h1').textContent.trim()+' · TuneCore'
 scrollTo(0,returning&&places.get(n)||0)
 if(!first&&!main.contains(document.activeElement))$('h1')?.focus({preventScroll:true})
 first=false
}
acts.reload=()=>location.reload()
acts.close=()=>close()
/** Back within the app when there is somewhere to go back to, else up to the list. */
acts.up=k=>{if(step>0)history.back();else location.hash='#'+k}
acts.back=()=>acts.up('sessions')
addEventListener('hashchange',()=>{
 if(busy()){
  // Only browser back or forward gets here, as links are held in the click handler.
  history.pushState({n:step},'','#listen');notice('Stop or cancel the recording first.');return
 }
 render()
})
addEventListener('scroll',()=>places.set(step,scrollY),{passive:true})
document.addEventListener('click',e=>{
 const link=e.target.closest('a[href^="#"]')
 if(link){
  if(busy()){e.preventDefault();return notice('Stop or cancel the recording first.')}
  if(link.hash===location.hash){e.preventDefault();return scrollTo({top:0})}
  return
 }
 const el=e.target.closest('[data-act]')
 if(!el||el.disabled)return
 const [k,...args]=el.dataset.act.split(':')
 if(k==='prefs'&&busy())return notice('Stop or cancel the recording first.')
 const act=acts[k];if(!act)return
 Promise.resolve().then(()=>act(...args)).catch(err=>{console.error(err);notice('That did not work. Please try again.')})
})
document.addEventListener('keydown',e=>{
 const tab=e.target.closest?.('[role=tab]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
 const all=[...tab.parentElement.children],i=all.indexOf(tab),n=all.length
 e.preventDefault();all[e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowRight'?1:n-1))%n].click()
})
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}})
addEventListener('beforeunload',e=>{if(busy()||atRisk()){e.preventDefault();e.returnValue=true}})
failure.addEventListener('engine',()=>notice('The audio engine stopped. Reload the page to restart it.'))
stored.then(ok=>{if(!ok)notice('This browser is not storing data, so sessions cannot be saved.')})
render()
if('serviceWorker' in navigator){
 const had=!!navigator.serviceWorker.controller
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had){const n=$('#update');n.hidden=false}})
 navigator.serviceWorker.register('./sw.js').then(r=>{
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})})
 }).catch(()=>{})
}
