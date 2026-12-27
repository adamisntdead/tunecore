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
const cacheName='tunecore-book-v1',url=new URL('./book-'+pin,self.location.href),shelfUrl=new URL('./sheets-'+pin,self.location.href)
const shelfCache=async()=>{try{return await caches.open(cacheName)}catch{}}
/** Read a body in place and report about once per megabyte. The served length can be the compressed one, so expect the known size. */
const bookSize=34871422
async function download(progress){
 const res=await fetch(source,{credentials:'omit',referrerPolicy:'no-referrer'})
 if(!res.ok)throw Error()
 const reader=res.body.getReader();let out=new Uint8Array(bookSize),n=0,told=0
 for(;;){
  const {done,value}=await reader.read();if(done)break
  if(n+value.length>out.length){const more=new Uint8Array(2*(n+value.length));more.set(out);out=more}
  out.set(value,n);n+=value.length
  if(n-told>1e6){told=n;progress({loaded:Math.min(n,bookSize),total:bookSize})}
 }
 progress({loaded:bookSize,total:bookSize})
 return out.subarray(0,n)
}
async function catalogue(install,refresh,progress){
 const cache=await shelfCache()
 const cached=!refresh&&await cache?.match(url)
 if(cached)return new Uint8Array(await cached.arrayBuffer())
 if(!install)return
 let bytes=await download(progress).catch(()=>{throw Error('catalogue_download')})
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
 if([...digest].map(v=>v.toString(16).padStart(2,'0')).join('')!==pin)throw Error('catalogue_changed')
 const obj=JSON.parse(new TextDecoder().decode(bytes)),letters='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
 bytes=null
 const data=pack(Object.entries(obj.settings).map(([id,v])=>[id,v.tune_id,obj.aliases[v.tune_id]?.[0]||'?',v.mode,v.meter,v.dance,Uint8Array.from(v.contour,c=>letters.indexOf(c)%12)]),digest)
 try{await cache?.put(url,new Response(data))}catch{}
 names=null;shelf=await bind(obj)
 try{await cache.put(shelfUrl,new Response(shelf));shelf=null}catch{}
 return data
}
/* Sheets: one file beside the pack, read a slice at a time. A table of little-endian offsets, then gzip blocks:
   block 0 is the name index, block 1+floor(tid/256) holds the aliases and settings of those tunes. */
const span=256
const through=(blob,stream)=>new Response(blob.stream().pipeThrough(stream))
async function bind({settings,aliases}){
 const tunes={},blocks=[]
 for(const [sid,v] of Object.entries(settings))(tunes[v.tune_id]??=[]).push([sid,v.abc.replace(/\r\n?/g,'\n'),v.meter,v.mode,v.dance])
 blocks[0]=[]
 for(const [tid,list] of Object.entries(tunes)){
  const alias=aliases[tid]?.length?aliases[tid]:['?'],[sid,,meter,mode,dance]=list[0]
  blocks[0].push([tid,sid,mode,meter,dance,list.length,alias]);
  (blocks[1+Math.floor(tid/span)]??={})[tid]=[alias,list]
 }
 const table=new Uint32Array(blocks.length+1),parts=[]
 let at=table[0]=table.byteLength
 for(let i=0;i<blocks.length;i++){
  let b=new Blob([JSON.stringify(blocks[i]??{})])
  if(self.CompressionStream)b=await through(b,new CompressionStream('gzip')).blob()
  parts.push(b);table[i+1]=at+=b.size
 }
 return new Blob([table,...parts])
}
let shelf=null,names=null
const sheets=async()=>shelf||await (await (await shelfCache())?.match(shelfUrl))?.blob()
async function block(i){
 const file=await sheets()
 if(!file)throw Error('sheet_missing')
 const u32=async(a,b)=>new Uint32Array(await file.slice(a,b).arrayBuffer())
 const [size]=await u32(0,4),edge=4*i+8<=size?await u32(4*i,4*i+8):[0,0]
 if(edge[0]===edge[1])return {}
 const b=file.slice(...edge),zip=new Uint8Array(await b.slice(0,1).arrayBuffer())[0]===31
 return zip?through(b,new DecompressionStream('gzip')).json():JSON.parse(await b.text())
}
const setting=([sid,abc,meter,mode,dance])=>({sid,abc,meter,mode,dance})
async function tune(tid,sample){
 const row=sample?own()[tid]:(await block(1+Math.floor(tid/span)))[tid]
 if(!row)throw Error('tid')
 return {tid:String(tid),title:row[0][0],aliases:row[0].slice(1),settings:row[1].map(setting)}
}
/** The practice tunes in the shape of a sheet block. */
function own(){
 return Object.fromEntries(tunes.map(([title,dance,key,meter,...parts],i)=>{
  const bar=meter==='6/8'?6:8,mode=key.replace(' ','')
  const abc=parts.map(p=>{
   const s=p.replaceAll(' ','');let out='|:'
   for(let k=0;k<s.length;){
    // A held note stops at the bar line and is tied over it.
    const held=s[k]==='-',c=held?s.slice(0,k).match(/[^-](?=-*$)/)[0]:s[k];let n=1
    while(s[k+n]==='-'&&(k+n)%bar)n++
    k+=n;out+=(c==='c'&&!/^D/.test(mode)?'^c':c)+(n>1?n:'')+(s[k]==='-'?'-':'')
    out+=k===s.length?':|':k%bar?k%(bar===6?3:4)?'':' ':'|'
   }
   return out
  }).join('\n')
  return [900000+i,[[title],[[String(900000+i),abc,meter,mode,dance.toLowerCase()]]]]
 }))
}
const fold=s=>s.normalize('NFD').replace(/\p{M}|['’‘`´]/gu,'').toLowerCase().replace(/^(.+), (the|an?|na)$/,'$2 $1').replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\bsaint\b/g,'st').trim().replace(/^(the|an?) (?=.)/,'')
const kinds=/ (reel|jig|slip jig|hornpipe|polka|slide|waltz|march|barndance|mazurka|strathspey)s?$/
/** How well a name fits: whole, start, start of a word, anywhere, every word in some order. */
function fit(name,q,words){
 if(name===q)return 5
 const at=name.indexOf(q)
 if(at===0)return name[q.length]===' '?4.1:4
 if(at>0)return name[at-1]===' '?3:2
 return words.length>1&&words.every(w=>(' '+name).includes(' '+w))?1:0
}
const grams=s=>{const v=new Set();s=' '+s+' ';for(let i=0;i+3<=s.length;i++)v.add(s.slice(i,i+3));return v}
async function query({q,limit=50},sample){
 const text=fold(String(q??'')),find=()=>(sample?examples:engine).call({op:'find',q:String(q)}).slice(0,limit)
 if(!text)return []
 if(sample)return find()
 // An installation from before sheet storage still searches primary titles.
 if(!names)try{names=(await block(0)).map(r=>[...r,r[6].map(fold)])}catch(e){if(e.message==='sheet_missing')return find();throw e}
 const words=text.split(' '),kind=text.match(kinds)?.[1],bare=kind&&text.replace(kinds,''),few=bare?.split(' ')
 const rate=(name,dance)=>Math.max(fit(name,text,words),kind&&dance.endsWith(kind)?fit(name,bare,few)-.2:0)
 let hits=[]
 const best=(row,f)=>{let k=0,top=0;row[7].forEach((n,i)=>{const v=f(n);if(v>top+.1){top=v;k=i}});return [top&&top+Math.log2(row[5])/20,k,row]}
 for(const row of names){const h=row[0]===text?[9,0,row]:best(row,n=>rate(n,row[4]));if(h[0])hits.push(h)}
 // Nothing contains the words. Offer near spellings.
 if(!hits.length&&text.length>3){
  const a=grams(bare||text)
  hits=names.map(row=>best(row,n=>{const b=grams(n);let c=0;for(const g of a)c+=b.has(g);const v=2*c/(a.size+b.size);return v>.45?v:0})).filter(h=>h[0])
 }
 return hits.sort((a,b)=>b[0]-a[0]||a[2][6][0].length-b[2][6][0].length).slice(0,limit).map(([,k,[tid,sid,mode,meter,dance,,alias]])=>({tid,sid,title:alias[0],mode,meter,dance,...k&&{alias:alias[k]}}))
}
let engine,examples,info=null,later=null
let queue=Promise.resolve(),gate=queue
const known=async()=>info?{...info,sheets:!!await sheets()}:later&&{pending:true}
/** The engine takes no catalogue while it holds a recording. Keep it until that ends, then announce it. */
function shelve(book){
 try{info=engine.call({op:'load'},book);later=null}
 catch(e){if(e.message!=='busy')throw e;later=book}
}
async function settle(){
 if(!later)return
 try{shelve(later);if(info)self.postMessage({book:await known()})}catch{later=null}
}
async function run({id,request,payload,sample}){
 const op=request.op
 if(op==='boot'){
   const res=await fetch('./tunecore.wasm');if(!res.ok)throw Error('engine')
   const wasm=await res.arrayBuffer()
   engine=await open(wasm);examples=await open(wasm)
   examples.call({op:'load'},small())
   return engine.call({op:'info'})
 }
 if(op==='install'||op==='restore'){
   if((info||later)&&!request.refresh)return known()
   const book=await catalogue(op==='install',request.refresh,progress=>self.postMessage({id,progress}))
   if(book&&!info)shelve(book)
   return known()
 }
 if(op==='remove'){
   // First, as it fails while a recording is held, and then nothing should be lost.
   engine.call({op:'unload'})
   shelf=names=later=info=null;await caches.delete(cacheName);return true
 }
 const e=sample?examples:engine
 return e.call(request,payload)
}
const quick=({op,q})=>op==='tune'||op==='query'&&q!=null
self.onmessage=({data})=>{
 const {id,request,sample}=data,look=quick(request)
 // Lookups wait for catalogue changes but not for audio still to be analysed.
 const job=(look?gate:queue).then(async()=>{
  try{
   const result=await (!look?run(data):request.op==='tune'?tune(+request.tid,sample||request.tid>=900000):query(request,sample))
   self.postMessage({id,result},result instanceof Uint8Array?[result.buffer]:[])
   if(!look&&!sample&&/^(finish|cancel)$/.test(request.op))await settle()
  }catch(err){self.postMessage({id,error:err.message})}
 })
 if(!look)queue=job
 if(/^(boot|install|restore|remove)$/.test(request.op))gate=job
}
