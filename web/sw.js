const version='tunecore-shell-091b'
const files=['./','./index.html','./mark.svg','./manifest.webmanifest','./styles.css','./app.mjs','./landscape.mjs','./melodies.mjs','./audio.mjs','./engine.mjs','./capture.mjs','./tunecore.wasm','./fonts/fraunces.woff2','./fonts/dm-sans.woff2']
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(cache=>cache.addAll(files))))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('tunecore-shell-')&&k!==version).map(k=>caches.delete(k))))))
self.addEventListener('fetch',e=>{
 if(e.request.method==='GET'&&new URL(e.request.url).href.startsWith(self.registration.scope))e.respondWith(caches.open(version).then(async c=>(await c.match(e.request,{ignoreSearch:true}))||fetch(e.request)))
})
