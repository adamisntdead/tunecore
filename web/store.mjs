/**
 * Saved sessions and unfinished recordings.
 * Sessions stay in the original database at its original version, so old and cached copies of the app still open them.
 * Recordings in progress have a database of their own.
 */
import {call} from './client.mjs'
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
/** Resolves true once the saved state is loaded, or false when this browser has no usable storage. */
export const ready=read('user').then(v=>{
 if(v){state.historyRows=v.historyRows||[];state.lib=v.lib;state.known=v.known||{}}
 return true
}).catch(()=>false)
let turn=Promise.resolve()
/** Apply library actions and save them with the session rows, extra pairs and tune names. */
export function update(actions,rows,extra=[],names){
 const job=turn.then(async()=>{
  await ready
  const result=await call('library',{state:state.lib,actions})
  const next={lib:result.state,historyRows:rows||state.historyRows,known:names||state.known}
  await store([['user',next],...extra])
  Object.assign(state,next)
  return result
 })
 turn=job.catch(()=>{})
 return job
}
/** Remove sessions, repertoire, unfinished recordings and the catalogue. */
export async function erase(){
 await local('readwrite',s=>s.clear())
 await drafts('readwrite',(a,b)=>{a.clear();b.clear()})
 Object.assign(state,{lib:undefined,historyRows:[],known:{}})
 await call('remove')
}
