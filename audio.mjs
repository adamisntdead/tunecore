import {open} from './engine.mjs'
import {tunes,phrases} from './melodies.mjs'
const source='https://folkfriend-app-data.web.app/folkfriend-non-user-data.json'
const pin='1cac9c638169ab090d5532a211ef20a8c7cc288460d137a3e449588a3a18820c'
const utf=new TextEncoder()
const tab=Array.from({length:256},(_,c)=>{for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);return c})
function pack(rows,digest){
 let a=new Uint8Array(12*1024*1024),d=new DataView(a.buffer),n=40
 a.set(utf.encode('TCD1'));a.set(digest,8)
 const u=x=>{d.setUint32(n,x,true);n+=4}
 const word=x=>{d.setUint16(n,x,true);n+=2}
 const text=s=>{let b=utf.encode(s);word(b.length);a.set(b,n);n+=b.length}
 u(rows.length)
 for(const [id,t,title,mode,meter,dance,p] of rows){
   u(id);u(t);text(title);text(mode);text(meter);text(dance);word(p.length)
   for(let i=0;i<p.length;i+=2)a[n++]=p[i]*16+(p[i+1]||0)
 }
 let c=-1;for(let i=8;i<n;i++)c=tab[(c^a[i])&255]^(c>>>8)
 d.setUint32(4,~c,true);return a.slice(0,n)
}
function small(){
 return pack(tunes.map(([title,dance,mode,meter],i)=>{
  let last=0
  const p=phrases(i).flatMap(s=>s.map(v=>(last=v||last)%12))
  return [900000+i,900000+i,title,mode,meter,dance,p]
 }),new Uint8Array(32))
}
const cacheName='tunecore-book-v1',url=new URL('./book-'+pin,self.location.href)
async function catalogue(install){
 let cache;try{cache=await caches.open(cacheName)}catch{}
 const cached=await cache?.match(url)
 if(cached)return new Uint8Array(await cached.arrayBuffer())
 if(!install)return
 const res=await fetch(source,{credentials:'omit',referrerPolicy:'no-referrer'})
 if(!res.ok)throw Error('catalogue_download')
 const bytes=await res.arrayBuffer()
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
 if([...digest].map(v=>v.toString(16).padStart(2,'0')).join('')!==pin)throw Error('catalogue_changed')
 const obj=JSON.parse(new TextDecoder().decode(bytes)),letters='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
 const data=pack(Object.entries(obj.settings).map(([id,v])=>[id,v.tune_id,obj.aliases[v.tune_id]?.[0]||'?',v.mode,v.meter,v.dance,Uint8Array.from(v.contour,c=>letters.indexOf(c)%12)]),digest)
 try{await cache?.put(url,new Response(data))}catch{}
 return data
}
let engine,examples,info=null
let queue=Promise.resolve()
async function run({request,payload,sample}){
 const op=request.op
 if(op==='boot'){
   const res=await fetch('./tunecore.wasm');if(!res.ok)throw Error('engine')
   const wasm=await res.arrayBuffer()
   engine=await open(wasm);examples=await open(wasm)
   examples.call({op:'load'},small())
   return engine.call({op:'info'})
 }
 if(op==='install'||op==='restore'){
   if(info)return info
   const book=await catalogue(op==='install')
   if(book)info=engine.call({op:'load'},book)
   return info
 }
 if(op==='remove'){
   await caches.delete(cacheName);engine.call({op:'unload'});info=null;return true
 }
 const e=sample?examples:engine
 return e.call(request,payload)
}
self.onmessage=({data})=>{queue=queue.then(async()=>{
 const id=data.id
 try{
  const result=await run(data)
  self.postMessage({id,result},result instanceof Uint8Array?[result.buffer]:[])
 }catch(err){self.postMessage({id,error:err.message})}
})}
