/** Catalogue sheet music with its settings and transposition, and the repertoire status control. */
import {call} from './client.mjs'
import {createViewer,key,keyWord,movedKey,tuneAbc} from './score.mjs'
import {state,update} from './store.mjs'
import {esc,icon,mode as modeName,notice,signed,tuneName} from './ui.mjs'
import {book,offer} from './views-catalogue.mjs'
export const states={want:'Want to learn',learning:'Learning',rusty:'Rusty',recognise:'Recognise',join:'Can join in',start:'Can start'}
export const isSample=tid=>+tid>=900000
const seen=new Map()
const add=short=>short?'Add':'Add to repertoire'
export function status(t,short=false){
 const id=String(t.tid);seen.set(id,t)
 const now=state.lib?.repertoire?.[id]
 return '<select class="status'+(now?' set':'')+'" aria-label="Repertoire status for '+esc(tuneName(t.title||''))+'" data-status="'+esc(id)+'"'+(short?' data-short':'')+'><option value="">'+(now?'Remove from repertoire':add(short))+'</option>'+Object.entries(states).map(([v,n])=>'<option value="'+v+'"'+(now===v?' selected':'')+'>'+n+'</option>').join('')+'</select>'
}
export const changes=new EventTarget()
document.addEventListener('change',async e=>{
 const id=e.target.dataset?.status;if(!id)return
 const value=e.target.value,t=seen.get(id)
 try{
  await update([value?{type:'status',id,status:value}:{type:'forget',id}],state.historyRows,[],{...state.known,[id]:t?.title?{title:tuneName(t.title),tid:id,mode:t.mode,dance:t.dance,meter:t.meter}:state.known[id]})
  document.querySelectorAll('[data-status="'+CSS.escape(id)+'"]').forEach(el=>{el.value=value;el.classList.toggle('set',!!value);el.options[0].textContent=value?'Remove from repertoire':add('short' in el.dataset)})
  notice(value?states[value]+': '+(state.known[id]?.title||'tune'):'Removed from repertoire');changes.dispatchEvent(new Event('change'))
 }catch(err){console.error(err);e.target.value=state.lib?.repertoire?.[id]||'';notice('Could not save that on this device.')}
})
/** Move a catalogue key such as Edorian by some semitones, spelt as the staves spell it. */
export const transposed=(m,n)=>keyWord(movedKey(key(m),n))
const wrap=n=>((n+5)%12+12)%12-5
/** Settings of one tune differ in key. Keep the sounding key when another is chosen. */
const carry=(shift,from,to)=>{return wrap(shift+key(from).pc-key(to).pc)}
/** Mount sheet music for tune `c` in `el`. With `played`, `shift` is how far above the setting it was played. */
export async function sheet(el,c,{shift=0,played=false,onload}={}){
 el.innerHTML='<p class="wait">Opening the sheet music…</p>'
 let view,gone=false
 const self={destroy(){gone=true;view?.destroy()}}
 let tune
 try{tune=await call('tune',{tid:String(c.tid)},undefined,isSample(c.tid))}
 catch(e){
  if(gone||!el.isConnected)return null
  if(e.message==='sheet_missing'&&book.info)el.innerHTML=offer('The catalogue on this device was installed before sheet music was included. Download it again to see the notes.',true)
  else if(e.message==='sheet_missing')el.innerHTML=offer('Sheet music comes with the tune catalogue.')
  else{console.error(e);el.innerHTML='<p>No sheet music for this tune.</p>'}
  return null
 }
 if(gone||!el.isConnected)return null
 onload?.(tune)
 const list=tune.settings;let i=Math.max(0,list.findIndex(s=>String(s.sid)===String(c.sid))),home=played?carry(shift,c.mode,list[i].mode):shift,n=home
 el.innerHTML='<div class="key"><div class="stepper" role="group" aria-label="Transpose"><button class="icon" data-k="-1" aria-label="Down a semitone">'+icon('minus',18)+'</button><output></output><button class="icon" data-k="1" aria-label="Up a semitone">'+icon('plus',18)+'</button></div><button class="chip" data-k="0"></button>'+
 (list.length>1?'<label class="setting"><span>Setting</span><select aria-label="Setting">'+list.map((s,j)=>'<option value="'+j+'"'+(j===i?' selected':'')+'>'+(j+1)+' of '+list.length+' · '+esc(modeName(s.mode))+'</option>').join('')+'</select></label>':'')+'</div><div class="paper"></div>'
 const q=s=>el.querySelector(s)
 const label=()=>{const s=list[i];q('output').innerHTML='<b>'+esc(modeName(transposed(s.mode,n)))+'</b><small>'+(n?signed(n)+' from the book':'The book’s key')+(played&&n===home?' · as you played':'')+'</small>'
  const b=q('[data-k="0"]'),to=played&&n!==home?home:0;b.textContent=to===home&&played?'As I played it':'As in the book';b.hidden=n===to;b.dataset.to=to}
 async function draw(){
  view?.destroy();view=null;const s=list[i],p=q('.paper');p.innerHTML=''
  const v=await createViewer(p,{abc:tuneAbc({...s,title:tuneName(tune.title)}),transpose:n,title:tuneName(tune.title)})
  if(gone||!el.isConnected)v.destroy();else view=v
 }
 el.onclick=e=>{const b=e.target.closest('[data-k]');if(!b)return;const k=+b.dataset.k;n=k?Math.max(-12,Math.min(12,n+k)):+b.dataset.to;label();view?.setTranspose(n)}
 const pick=q('select');if(pick)pick.onchange=()=>{const old=list[i];i=+pick.value;if(played){home=carry(home,old.mode,list[i].mode);n=home}label();draw()}
 label();await draw()
 return self
}
