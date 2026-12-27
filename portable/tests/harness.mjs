/** Runs the real web/audio.mjs worker inside Node with in-memory Cache Storage and a stubbed download. */
import {mkdtempSync,copyFileSync,readFileSync as read,rmSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
const root=join(dirname(fileURLToPath(import.meta.url)),'../..')
export const wasm=process.env.TUNECORE_WASM||join(root,'portable/target/wasm32-unknown-unknown/release/tunecore.wasm')
export async function worker(json){
 const dir=mkdtempSync(join(tmpdir(),'tunecore-'))
 for(const f of ['web/audio.mjs','web/melodies.mjs','portable/bindings/web/engine.mjs'])copyFileSync(join(root,f),join(dir,f.split('/').pop()))
 const store=new Map(),waits=new Map(),net={bytes:Buffer.from(JSON.stringify(json)),count:0}
 let serial=0
 const real=crypto.subtle.digest.bind(crypto.subtle),pin='1cac9c638169ab090d5532a211ef20a8c7cc288460d137a3e449588a3a18820c'
 const honest=createHash('sha256').update(net.bytes).digest('hex')
 // The app pins the published catalogue. Treat this fixture, and only this fixture, as that file.
 crypto.subtle.digest=async(k,b)=>{const d=await real(k,b);return Buffer.from(d).toString('hex')===honest?new Uint8Array(Buffer.from(pin,'hex')).buffer:d}
 globalThis.caches={
  open:async()=>({match:async u=>store.get(String(u))?.clone(),put:async(u,r)=>{if(net.full)throw Error('QuotaExceededError');store.set(String(u),new Response(await r.arrayBuffer()))}}),
  delete:async()=>{store.clear();return true}}
 globalThis.fetch=async u=>{
  if(String(u).endsWith('.wasm'))return new Response(read(wasm))
  net.count++;if(net.offline)throw TypeError('fetch');return new Response(net.bytes)}
 globalThis.self={location:{href:'http://app.test/audio.mjs'},CompressionStream:globalThis.CompressionStream,
  postMessage:({id,result,error,progress,book})=>{if(book)return net.book=book;if(progress)return net.progress=progress;const [ok,no]=waits.get(id);waits.delete(id);error?no(Error(error)):ok(result)}}
 const load=()=>import(pathToFileURL(join(dir,'audio.mjs'))+'?'+Math.random())
 await load()
 const call=(op,args={},payload,sample=false)=>new Promise((ok,no)=>{const id=++serial;waits.set(id,[ok,no]);self.onmessage({data:{id,request:{op,...args},payload,sample}})})
 await call('boot')
 return {call,store,net,async restart(){await load();await call('boot')},close:()=>rmSync(dir,{recursive:true})}
}
