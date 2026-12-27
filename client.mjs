/** Promise client for the analysis worker. Calls run in order. Binary payloads are copied.
 *  The worker may post {id,progress:{loaded,total}} while a call runs, which `failure` emits as a 'progress' event,
 *  and {book} once a catalogue that had to wait for a recording is loaded, which it emits as 'book'. */
let failed=false,serial=0
const pending=new Map()
export const failure=new EventTarget()
function start(onfail){
 const w=new Worker('./audio.mjs',{type:'module'})
 w.onmessage=({data:{id,error,result,progress,book}})=>{
  if(book)return failure.dispatchEvent(new CustomEvent('book',{detail:book}))
  const wait=pending.get(id)
  if(progress){if(wait)failure.dispatchEvent(new CustomEvent('progress',{detail:{op:wait.op,...progress}}));return}
  pending.delete(id);if(wait)error?wait.no(Error(error)):wait.ok(result)
 }
 w.onerror=()=>{for(const [id,wait] of pending)if(wait.w===w){pending.delete(id);wait.no(Error('engine'))}onfail?.()}
 return w
}
const worker=start(()=>{failed=true;failure.dispatchEvent(new Event('engine'))})
const ask=(w,op,args={},payload,sample=false)=>new Promise((ok,no)=>{
 const id=++serial
 pending.set(id,{ok,no,op,w});w.postMessage({id,request:{op,...args},payload,sample})
})
/** Fetch and index the catalogue in a worker of its own, so that recording and analysis carry on meanwhile. */
async function install(args){
 const side=start()
 try{await ask(side,'boot');await ask(side,'install',args)}finally{side.terminate()}
 const got=await ask(worker,'restore')
 return got?.sheets||got?.pending?got:ask(worker,'install',args)
}
export const call=(op,args,payload,sample)=>failed?Promise.reject(Error('engine')):op==='install'?install(args):ask(worker,op,args,payload,sample)
