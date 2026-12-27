// Bump the version with any change to the files below. Pages that are already open keep the shell they loaded, so files from two versions never mix.
const version='tunecore-shell-101',pins='tunecore-pins'
const files=['./','./index.html','./mark.svg','./manifest.webmanifest','./styles.css','./score.css','./fonts/fraunces.woff2','./fonts/dm-sans.woff2',
 './app.mjs','./client.mjs','./ui.mjs','./landscape.mjs','./melodies.mjs','./evidence.mjs','./audio.mjs','./recorder.mjs','./store.mjs','./capture.mjs','./wav.mjs','./score.mjs','./synth.mjs',
 './views-catalogue.mjs','./views-listen.mjs','./views-player.mjs','./views-session.mjs','./views-sessions.mjs','./views-settings.mjs','./views-sheet.mjs','./views-staff.mjs','./views-tunes.mjs',
 './engine.mjs','./tunecore.wasm','./abcjs-basic-min.js']
const extras=['./ABCJS-LICENSE','./fonts/fraunces-LICENSE.txt','./fonts/dm-sans-LICENSE.txt']
const fresh=f=>new Request(f,{cache:'reload'})
const shells=async()=>(await caches.keys()).filter(k=>k.startsWith('tunecore-shell-'))
self.addEventListener('install',e=>{
 self.skipWaiting()
 e.waitUntil(caches.open(version).then(async c=>{await c.addAll(files.map(fresh));await Promise.all(extras.map(f=>c.add(fresh(f)).catch(()=>{})))}).catch(async err=>{await caches.delete(version);throw err}))
})
// Open pages are pinned by client id to the newest earlier shell, which stays cached until they close.
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 const book=await caches.open(pins),old=(await shells()).filter(k=>k!==version),open=await self.clients.matchAll({includeUncontrolled:true,type:'all'}),ids=new Set(open.map(c=>c.id)),used=new Set()
 for(const r of await book.keys())if(!ids.has(r.url.split('pin-')[1]))await book.delete(r)
 for(const c of open){
  const at='./pin-'+c.id,held=await book.match(at),shell=held?await held.text():old.at(-1)
  if(shell&&old.includes(shell)){used.add(shell);if(!held)await book.put(at,new Response(shell))}
 }
 await Promise.all(old.filter(k=>!used.has(k)).map(k=>caches.delete(k)))
 if(!old.length)await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
 e.respondWith((async()=>{
  const pin=e.request.mode!=='navigate'&&e.clientId&&await caches.match('./pin-'+e.clientId,{cacheName:pins}),name=pin?await pin.text():version
  // A worker started by a pinned page is pinned with it.
  if(pin&&e.resultingClientId)await (await caches.open(pins)).put('./pin-'+e.resultingClientId,new Response(name))
  const find=async n=>await caches.has(n)&&(await caches.open(n)).match(e.request,{ignoreSearch:true})
  return await find(name)||pin&&await find(version)||fetch(e.request)
 })())
})
