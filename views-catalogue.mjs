/** The optional tune catalogue: its state, download and the in-page offer shown wherever it is needed. */
import {call,failure} from './client.mjs'
import {acts,btn,esc,notice} from './ui.mjs'
export const book=Object.assign(new EventTarget(),{info:null,busy:false,error:'',part:null,waiting:false})
export const booted=call('boot').then(()=>call('restore')).then(d=>{take(d);change()}).catch(e=>{if(e.message==='engine')throw e;return null})
booted.catch(()=>{})
const take=d=>{book.waiting=!!d?.pending;book.info=book.waiting?null:d}
failure.addEventListener('book',e=>{take(e.detail);change()})
const change=()=>{paint();book.dispatchEvent(new Event('change'))}
failure.addEventListener('progress',e=>{if(!book.busy)return;const {loaded,total}=e.detail;book.part=total?Math.min(1,loaded/total):null;paint()})
const mb=34
function inner(text,refresh){
 if(book.busy)return '<p class="offer-text"><b>'+(book.part>=1?'Building the index…':'Downloading the catalogue…')+'</b></p><progress aria-label="Catalogue download"'+(book.part==null||book.part>=1?'':' value="'+book.part+'"')+'></progress>'
 if(book.waiting&&!book.error)return '<p class="offer-text" role="status"><b>Downloaded.</b> Ready when this recording ends.</p>'
 return '<p class="offer-text">'+(book.error?'<b class="bad">'+esc(book.error)+'</b>':text)+'</p>'+btn('install'+(refresh?':refresh':''),book.error?'Try again':'Download · '+mb+' MB','down','btn small')
}
/** `text` is trusted markup. The element repaints itself during a download. */
export const offer=(text,refresh=false)=>'<div class="offer" data-offer="'+esc(text)+'"'+(refresh?' data-refresh':'')+'>'+inner(text,refresh)+'</div>'
function paint(){
 document.querySelectorAll('[data-offer]').forEach(el=>{
  const bar=el.querySelector('progress')
  if(bar&&book.busy&&book.part!=null&&book.part<1)bar.value=book.part
  else if(!bar||!book.busy||book.part!=null){const held=el.contains(document.activeElement);el.innerHTML=inner(el.dataset.offer,'refresh' in el.dataset);if(held)(el.querySelector('button')||el).focus?.()}
 })
}
export async function install(refresh=false){
 if(book.busy)return
 book.busy=true;book.error='';book.part=null;paint()
 try{take(await call('install',refresh?{refresh:true}:{}));if(refresh)notice('Catalogue ready')}
 catch(e){console.error(e);book.error=e.message==='catalogue_changed'?'The published catalogue has changed and this version cannot use it.':!navigator.onLine?'You are offline. Connect once to download it.':'The download did not finish. Check your connection.'}
 book.busy=false;change()
}
acts.install=v=>install(v==='refresh')
acts.uninstall=async()=>{
 try{await call('remove')}catch(e){if(e.message!=='busy')throw e;return notice('A recording is being analysed. Try again when it has finished.')}
 take(null);book.error='';change();notice('Catalogue removed')}
