/**
 * Saved sessions and unfinished recordings.
 * Sessions stay in the original database at its original version, so old and cached copies of the app still open them.
 * Recordings in progress have a database of their own.
 */
import {call} from './client.mjs'
import {tuneName} from './ui.mjs'
const fault=e=>Object.assign(Error('storage'),{cause:e,name:e?.name||'Error'})
function database(name,stores){
 let link
 const connect=()=>link??=new Promise((ok,no)=>{
  const r=indexedDB.open(name,1)
  r.onupgradeneeded=()=>stores.forEach(s=>r.result.createObjectStore(s))
  r.onsuccess=()=>{
   const db=r.result
   // Safari can drop the connection in the background. Reconnect on next use.
   db.onclose=()=>{link=null}
   db.onversionchange=()=>{db.close();link=null}
   ok(db)
  }
  r.onerror=()=>no(r.error)
 }).catch(e=>{link=null;throw fault(e)})
 /** Run fn(...objectStores) in one transaction. Resolves with the result of the request it returns. */
 return async function run(mode,fn){
  for(let i=0;;i++){
   const db=await connect()
   let tx
   try{tx=db.transaction(stores,mode)}catch(e){link=null;if(i)throw fault(e);continue}
   return new Promise((ok,no)=>{
    let r
    tx.oncomplete=()=>ok(r?.result);tx.onabort=()=>no(fault(tx.error))
    try{r=fn(...stores.map(s=>tx.objectStore(s)))}catch(e){no(fault(e));tx.abort()}
   })
  }
 }
}
const local=database('tunecore-app-v1',['local'])
export const drafts=database('tunecore-drafts-v1',['drafts','chunks'])
export const state={lib:undefined,historyRows:[],known:{}}
export const read=id=>local('readonly',s=>s.get(id))
/** Drafts by the blob made from them. Saving a record with that blob settles its draft. */
export const tapes=new WeakMap()
export const settled=id=>drafts('readwrite',s=>{const r=s.get(id);r.onsuccess=()=>{if(r.result)s.put({...r.result,done:true},id)}})
/** Write [key,value] pairs together. A null value removes the key. */
export async function store(changes){
 await local('readwrite',s=>{for(const [k,v] of changes)v==null?s.delete(k):s.put(v,k)})
 for(const [,v] of changes){const id=tapes.get(v?.blob);if(id)await settled(id).catch(()=>{})}
}
const take=v=>Object.assign(state,{historyRows:v?.historyRows||[],lib:v?.lib,known:v?.known||{}})
/** The line of the sessions list that belongs to a saved session. */
export const rowOf=v=>({id:v.id,title:v.title||'Recording',date:v.date,duration:v.duration,mode:v.mode||'identify',tunes:(v.sections||[]).map(s=>s.chosen||s.state==='match'&&s.candidates[0]).filter(Boolean).map(t=>tuneName(t.title))})
/** Older versions could lose a row when two tabs saved at once. The session itself is still stored, so list it again. */
async function mend(){
 const [keys,all]=await local('readonly',s=>{const out=[];s.getAllKeys().onsuccess=e=>{out[0]=e.target.result};s.get('user').onsuccess=e=>{out[1]=e.target.result};return {get result(){return out}}})
 const listed=new Set((all?.historyRows||[]).map(r=>r.id)),lost=[]
 for(const k of keys||[])if(k!=='user'&&!listed.has(k)){const v=await read(k);if(v?.id===k&&v.doc&&v.date)lost.push({...rowOf(v),mended:true})}
 if(lost.length)state.historyRows=[...state.historyRows,...lost].sort((a,b)=>b.date-a.date)
}
/** Resolves true once the saved state is loaded, or false when this browser has no usable storage. */
export const ready=read('user').then(async v=>{take(v);await mend().catch(()=>{});return true}).catch(()=>false)
/** Another tab saved something: state is already up to date when this fires. */
export const elsewhere=new EventTarget()
const tabs=globalThis.BroadcastChannel&&new BroadcastChannel('tunecore-user')
if(tabs)tabs.onmessage=async()=>{try{take(await read('user'));elsewhere.dispatchEvent(new Event('change'))}catch{}}
const alone=fn=>globalThis.navigator?.locks?navigator.locks.request('tunecore-user',fn):fn()
let turn=Promise.resolve()
/**
 * Apply library actions and save them, with put (a session row), drop (the id of one to remove), tune names and
 * extra [key,value] pairs. The stored state is read again first, so tabs never write over each other's work.
 */
export function update(actions,{put,drop,names,extra=[]}={}){
 const job=turn.then(()=>alone(async()=>{
  await ready
  const user=await read('user')||{},result=await call('library',{state:user.lib,actions}),id=put?.id??drop
  // Rows that were mended at the start are only in memory until the first save.
  const all=new Map([...state.historyRows.filter(r=>r.mended).map(({mended,...r})=>r),...user.historyRows||[]].map(r=>[r.id,r]))
  if(id)all.delete(id)
  if(put)all.set(id,put)
  const next={lib:result.state,historyRows:[...all.values()].sort((a,b)=>b.date-a.date),known:{...user.known,...names}}
  await store([['user',next],...extra])
  Object.assign(state,next);tabs?.postMessage(0)
  return result
 }))
 turn=job.catch(()=>{})
 return job
}
/** Remove sessions, repertoire, unfinished recordings and the catalogue. */
export async function erase(){
 await local('readwrite',s=>s.clear())
 await drafts('readwrite',(a,b)=>{a.clear();b.clear()})
 Object.assign(state,{lib:undefined,historyRows:[],known:{}})
 tabs?.postMessage(0)
 await call('remove')
}
