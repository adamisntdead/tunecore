/**
 * Recording, uploads and crash recovery.
 *
 * record({mode,onlevel,onupdate,onwarn,onend,onstate,signal,limit}) -> handle {stop,cancel,mark,pause,resume,seconds,marks,state,id}
 *  onwarn(error)   recording goes on. message: 'storage' (audio held in memory only) or 'engine' (analysis repeated at stop).
 *  onend(reason)   the microphone has closed by itself: 'limit' or 'device'. Call stop() for the result.
 *  onstate(state)  'recording', 'paused' or 'interrupted' (call, sleep or another app took the microphone).
 *  signal          cancels, including while the permission prompt is open. record then rejects with AbortError.
 * record rejects with message 'denied', 'missing', 'taken', 'mic' or 'busy' and the browser's error name.
 * A new record or analyse call replaces a start that is still waiting for permission.
 * stop rejects with 'short' below one second. If analysis fails, the error carries blob, duration and marks.
 * All results: {doc,blob,duration,marks}. A recording adds id, its draft, which outlives the page until
 * store() has saved a record with that blob or discard(id) is called.
 */
import {call} from './client.mjs'
import {drafts as db,settled,tapes} from './store.mjs'
import {pcm16,wav,recording,reducer,listener,open} from './wav.mjs'
const maximum=3600,flush=3,batch=.5,behind=90
const aborted=()=>new DOMException('Cancelled','AbortError')
const fail=(message,cause)=>Object.assign(Error(message),{cause,name:cause?.name||'Error'})
const within=(p,ms)=>Promise.race([p,new Promise(r=>setTimeout(r,ms))])
/** Reject at once on abort, whatever the promise is still waiting for. */
function until(signal,p){
 if(!signal)return p
 return new Promise((ok,no)=>{
  const stop=()=>no(aborted())
  if(signal.aborted){p.catch(()=>{});return stop()}
  signal.addEventListener('abort',stop,{once:true})
  p.then(ok,no).finally(()=>signal.removeEventListener('abort',stop))
 })
}
// One stream at a time: each engine holds a single session.
let owner=null
function claim(start){
 owner?.start?.abort()
 if(owner)throw Error('busy')
 return owner={start}
}
const settle=token=>{if(owner===token)owner=null}
const current=[]
/** Feed one engine session and collect what it reports. Calls run in order in the worker. */
function stream(rate,sample=false,notes=true){
 const live={windows:[],notes:[]},self={}
 let error=null
 current[+sample]=self
 const send=(op,args,x)=>call(op,args,x,sample).catch(e=>{error??=e;throw e})
 send('cancel',{}).catch(()=>{})
 send('start',{rate,picks:10,live:notes}).catch(()=>{})
 return {live,get error(){return error},
  async push(x){
   if(error)throw error
   if(current[+sample]!==self)throw aborted()
   const {windows=[],notes=[]}=await send('push',{},x)
   for(const w of windows)live.windows.push(w)
   for(const n of notes)live.notes.push(n)
   return !!(windows.length||notes.length)
  },
  finish(){return error?Promise.reject(error):send('finish',{})},
  // A later stream has already cleared this one. Cancelling now would end that stream instead.
  cancel(){if(current[+sample]===self){current[+sample]=null;call('cancel',{},undefined,sample).catch(()=>{})}}
 }
}
async function feed(source,{mode,sample,onupdate,signal}){
 const {rate,length}=source,step=rate*5,duration=length/rate
 if(length<rate)throw Error('short')
 // Early notes cost more than all the rest, so read them only where they are shown and the wait stays short.
 const s=stream(rate,sample,!!onupdate&&mode==='transcribe'&&duration<=600)
 let done=false
 try{
  for(let i=0;i<length;i+=step){
   const x=await until(signal,source.read(i,Math.min(step,length-i)))
   await until(signal,s.push(x))
   onupdate?.({...s.live,seconds:Math.min(duration,(i+step)/rate),duration})
  }
  const doc=await until(signal,s.finish())
  done=true
  return doc
 }finally{if(!done)s.cancel()}
}
/** Analyse an upload, a recovered blob or 12 kHz samples. onupdate also reports duration, for progress, and notes in transcribe mode up to ten minutes. */
export async function analyse(input,{sample=false,mode='identify',onupdate,signal}={}){
 const token=claim()
 try{
  const source=await until(signal,open(input))
  const doc=await feed(source,{mode,sample,onupdate,signal})
  return {doc,blob:input instanceof Float32Array?wav(input,source.rate):input,duration:source.length/source.rate,marks:[]}
 }finally{settle(token)}
}

// Drafts. A page holds a lock on each recording it made, so other tabs neither offer nor delete it.
// Safari cannot read a blob once its row is gone, so a draft that this page has opened is only marked, and deleted on a later visit.
const locks=navigator.locks,mine=new Map(),opened=new Set()
const letGo=id=>{mine.get(id)?.();mine.delete(id)}
const handOut=(id,blob)=>{opened.add(id);tapes.set(blob,id);return blob}
function hold(id){
 if(!locks)return mine.set(id,()=>{})
 locks.request('tunecore-draft-'+id,()=>mine.has(id)&&new Promise(r=>mine.set(id,r))).catch(()=>{})
 mine.set(id,()=>{})
}
async function list(){
 const [rows,all]=await Promise.all([db('readonly',s=>s.getAll()),locks?.query().catch(()=>null)])
 const busy=new Set(all?.held.map(l=>l.name))
 return rows.filter(d=>!mine.has(d.id)&&!busy.has('tunecore-draft-'+d.id))
}
const chunks=id=>IDBKeyRange.bound([id,0],[id,Infinity])
export const discard=id=>opened.has(id)?settled(id):wipe(id)
async function wipe(id){
 await db('readwrite',(a,b)=>{a.delete(id);b.delete(chunks(id))})
 letGo(id)
}
/**
 * Recordings that never became sessions, newest first. complete marks those that were analysed but not saved: these
 * lapse after a week, and short ones as soon as there is a newer one. Whatever is saved, discarded or lapsed is deleted here.
 */
export async function drafts(){
 const out=[];let later=false
 for(const d of (await list().catch(()=>[])).sort((a,b)=>b.date-a.date)){
  const {id,mode,date,seconds,marks,complete=false}=d
  if(d.done||complete&&(later&&seconds<60||Date.now()-date>6048e5)){if(!opened.has(id))await wipe(id).catch(()=>{})}
  else out.push({id,mode,date,seconds,marks,complete})
  later||=complete&&!d.done
 }
 return out
}
export async function recover(id){
 const d=await db('readonly',s=>s.get(id))
 if(!d)throw Error('storage')
 return handOut(id,recording(await db('readonly',(_,b)=>b.getAll(chunks(id))),d.samples,d.rate))
}
/** Write PCM16 to storage as it arrives. Whatever cannot be written stays in memory. */
function tape(rate,mode,warn){
 const id=crypto.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2),meta={id,mode,date:Date.now(),rate,samples:0,seconds:0,marks:[]}
 const waiting=[]
 let blocks=[],held=0,count=0,warned=false,skip=0,job=null,dropped=false
 hold(id)
 function cut(){
  if(!held)return
  waiting.push({key:count++,n:held,blob:new Blob(blocks)});blocks=[];held=0
 }
 async function drain(){
  while(waiting.length&&!dropped){
   const {key,n,blob}=waiting[0],next={...meta,samples:meta.samples+n}
   next.seconds=next.samples/rate
   try{await db('readwrite',(a,b)=>{b.put(blob,[id,key]);a.put(next,id)})}
   catch(e){
    skip=8
    if(!warned){warned=true;warn(e)}
    return
   }
   meta.samples=next.samples;meta.seconds=next.seconds;waiting.shift()
  }
 }
 const save=()=>job??=drain().finally(()=>{job=null})
 return {id,marks:meta.marks,
  add(x){blocks.push(pcm16(x));held+=x.length;if(held>=flush*rate)this.sync()},
  sync(){cut();if(skip)skip--;else save()},
  async blob(){
   cut();if(job)await job
   await save()
   const rest=waiting.map(w=>w.blob),n=meta.samples+waiting.reduce((s,w)=>s+w.n,0)
   const saved=meta.samples?await db('readonly',(_,b)=>b.getAll(chunks(id))):[]
   return recording([...saved,...rest],n,rate)
  },
  /** Keep the last marks. Without a saved chunk there is nothing to recover. */
  async done(blob,complete){handOut(id,blob);if(meta.samples)await db('readwrite',s=>s.put({...meta,complete},id)).catch(()=>{})},
  async leave(){this.sync();await job;letGo(id)},
  async drop(){dropped=true;await job;await wipe(id).catch(()=>{})}
 }
}
async function microphone(){
 const media=navigator.mediaDevices
 if(!media?.getUserMedia)throw Error('mic')
 try{return await media.getUserMedia({audio:{channelCount:1,noiseSuppression:false,echoCancellation:false,autoGainControl:false}})}
 catch(e){throw fail({NotAllowedError:'denied',SecurityError:'denied',NotFoundError:'missing',NotReadableError:'taken'}[e.name]||'mic',e)}
}
/** Deliver blocks of samples to take. Resolves with an async function that sends the remainder. */
async function tap(ctx,source,take){
 if(ctx.audioWorklet){
  try{
   await ctx.audioWorklet.addModule('./capture.mjs')
   const node=new AudioWorkletNode(ctx,'capture')
   let flushed
   node.port.onmessage=e=>e.data?take(e.data):flushed?.()
   source.connect(node);node.connect(ctx.destination)
   return async()=>{
    await within(new Promise(r=>{flushed=r;node.port.postMessage('stop')}),150)
    node.port.onmessage=null;node.disconnect()
   }
  }catch(e){if(ctx.state==='closed')throw e}
 }
 const node=ctx.createScriptProcessor(2048,1,1)
 node.onaudioprocess=e=>take(e.inputBuffer.getChannelData(0).slice())
 source.connect(node);node.connect(ctx.destination)
 return async()=>{node.onaudioprocess=null;node.disconnect()}
}
export async function record({mode='identify',onlevel,onupdate,onwarn,onend,onstate,signal,limit=maximum}={}){
 if(signal?.aborted)throw aborted()
 const start=new AbortController(),token=claim(start),quit=()=>start.abort()
 signal?.addEventListener('abort',quit,{once:true})
 // Release the claim at once on abort, so that the call replacing this one can proceed.
 start.signal.addEventListener('abort',()=>settle(token))
 let media,ctx
 const close=()=>{media?.getTracks().forEach(t=>t.stop());if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})}
 try{
  if(!globalThis.AudioContext)throw Error('mic')
  // Create the context while the tap still counts as a gesture. resume may never settle in Safari, so nothing waits on it alone.
  ctx=new AudioContext()
  const awake=ctx.resume().catch(()=>{})
  const asked=microphone()
  asked.then(m=>{if(start.signal.aborted)m.getTracks().forEach(t=>t.stop())},()=>{})
  media=await until(start.signal,asked)
  await until(start.signal,within(awake,1500))
  const handle=await until(start.signal,begin())
  token.start=null
  return handle
 }catch(e){close();settle(token);throw e}
 finally{signal?.removeEventListener('abort',quit)}

 async function begin(){
  const down=reducer(ctx.sampleRate),rate=down.rate,ear=listener(rate),track=media.getAudioTracks()[0]
  const saved=tape(rate,mode,e=>onwarn?.(e)),marks=saved.marks,cap=Math.floor(limit*rate)
  let engine=stream(rate),n=0,status='recording',paused=false,ended=false,dead=false,over=false,result=null,release,lamp,heard=performance.now()
  let queue=[],queued=0,sent=0,read=0,told=false,drain
  const failed=e=>{if(!told&&!dead&&!result){told=true;onwarn?.(fail('engine',e))}}
  function analyseMore(x){
   queue.push(x);queued+=x.length
   if(queued>=batch*rate)pushAll()
  }
  function pushAll(){
   if(engine.error)failed(engine.error)
   // A device too slow to keep up would pile audio in memory. Leave the rest for finish to read from the tape.
   else if(sent-read>behind*rate)failed(Error('slow'))
   if(!queued||told){queue=[];queued=0;return}
   const x=new Float32Array(queued);let i=0
   for(const q of queue){x.set(q,i);i+=q.length}
   queue=[];queued=0
   const seconds=n/rate
   sent+=x.length
   engine.push(x).then(fresh=>{read+=x.length;if(fresh&&!dead&&!result)onupdate?.({...engine.live,seconds})},failed)
  }
  function keep(x){
   x=x.subarray(0,Math.min(x.length,cap-n))
   if(!x.length)return
   n+=x.length;saved.add(x);analyseMore(x)
  }
  function take(raw){
   heard=performance.now()
   if(ended||paused)return
   if(status==='interrupted'&&!track.muted)set('recording')
   const x=down.push(raw)
   if(!x.length)return
   keep(x)
   const {rms,midi,cents}=ear.push(x)
   onlevel?.({level:Math.min(1,Math.max(0,(20*Math.log10(rms+1e-9)+60)/54)),midi,cents,seconds:n/rate})
   if(n>=cap)end('limit')
  }
  function set(next){
   if(next===status)return
   status=next;onstate?.(next)
   if(next!=='recording')onlevel?.({level:0,midi:null,cents:0,seconds:n/rate})
  }
  const lost=()=>{if(!ended&&!paused)set('interrupted')}
  async function light(){
   if(document.hidden||ended||lamp&&!lamp.released)return
   try{lamp=await navigator.wakeLock?.request('screen');if(ended)lamp?.release()}catch{}
  }
  const wake=()=>{if(!ended&&!paused&&ctx.state!=='running')ctx.resume().catch(()=>{})}
  function shown(){if(document.hidden)saved.sync();else{wake();light()}}
  const leave=()=>saved.sync()
  const watch=setInterval(()=>{if(!paused&&performance.now()-heard>2500){lost();wake()}},1000)
  /** Close the microphone. Audio, analysis and draft stay ready for stop. */
  function end(reason){
   return drain??=(async()=>{
    clearInterval(watch)
    document.removeEventListener('visibilitychange',shown);for(const k of ['pagehide','beforeunload'])removeEventListener(k,leave)
    if(!paused)await release?.()
    ended=true
    lamp?.release().catch(()=>{})
    close()
    if(!dead){keep(down.flush());pushAll();saved.sync()}
    if(reason&&!dead&&!result)onend?.(reason)
   })()
  }
  async function finish(){
   await end()
   if(dead)throw aborted()
   if(n<rate){engine.cancel();await saved.drop();throw Error('short')}
   let blob
   try{
    blob=await saved.blob()
    let doc
    try{
     const source=sent<n&&!engine.error?await open(blob):null
     for(let i=sent;source&&i<n;i+=5*rate)await engine.push(await source.read(i,Math.min(5*rate,n-i)))
     doc=await engine.finish()
    }
    catch{
     engine.cancel()
     if(dead)throw aborted()
     doc=await feed(await open(blob),{mode,signal:halt.signal})
    }
    if(dead)throw aborted()
    await saved.done(blob,true)
    return {id:saved.id,doc,blob,duration:n/rate,marks}
   }catch(e){
    if(!dead&&blob)await saved.done(blob,false)
    throw dead?aborted():Object.assign(e,{id:saved.id,blob,duration:n/rate,marks})
   }
  }
  const halt=new AbortController()
  document.addEventListener('visibilitychange',shown);for(const k of ['pagehide','beforeunload'])addEventListener(k,leave)
  ctx.onstatechange=()=>{if(ctx.state==='running')heard=performance.now();else{lost();if(!document.hidden)wake()}}
  track.onmute=lost
  track.onended=()=>{if(!ended)end('device')}
  const drop=()=>handle.cancel()
  const handle={
   id:saved.id,marks,
   get seconds(){return n/rate},
   get state(){return ended?'ended':status},
   mark(){const t=n/rate;marks.push(t);return t},
   pause(){if(ended||paused)return;paused=true;set('paused');lamp?.release().catch(()=>{});lamp=null;saved.sync();ctx.suspend().catch(()=>{})},
   resume(){if(ended||!paused)return;paused=false;heard=performance.now();set('recording');wake();light()},
   stop(){
    signal?.removeEventListener('abort',drop)
    return result??=until(halt.signal,finish()).finally(()=>{over=true;settle(token)})
   },
   /** Discard the recording, or with keep leave it in drafts. Also abandons a stop in progress. */
   async cancel(keep=false){
    if(dead||over)return
    dead=true;halt.abort();engine.cancel();queue=[];queued=0
    signal?.removeEventListener('abort',drop)
    await end();settle(token);await (keep?saved.leave():saved.drop())
   }
  }
  try{release=await tap(ctx,ctx.createMediaStreamSource(media),take)}
  catch(e){handle.cancel();throw e}
  if(start.signal.aborted){handle.cancel();throw aborted()}
  signal?.addEventListener('abort',drop,{once:true})
  if(track.readyState==='ended')end('device')
  light()
  return handle
 }
}
