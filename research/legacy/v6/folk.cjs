const fs=require('fs'),vm=require('vm');
let ctx={console,TextDecoder,TextEncoder,Response,WebAssembly,performance,addEventListener:()=>{},location:{href:"https://folkfriend.app/js/153.bf4047b7.js"},fetch:async()=>new Response(fs.readFileSync("ff.wasm"),{headers:{'Content-Type':'application/wasm'}}),importScripts:()=>vm.runInContext(fs.readFileSync('chunk.js','utf8'),ctx)}
ctx.self=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync('worker.js','utf8').replace('t.expose(p)','self.worker=p'),ctx)
;(async()=>{
let w=ctx.worker;await w.loadedWASM;let f=w.folkfriendWASM;console.log(f.version());let idx=JSON.parse(fs.readFileSync('index.json'));for(let s of Object.values(idx.settings))s.abc='';console.log(Object.keys(idx.settings).length);f.load_index_from_json_obj(idx);f.set_sample_rate(44100)
let x=new Float32Array(fs.readFileSync(process.argv[2]+'.pcm').buffer)
{let start=0,end=x.length/44100;
for(let i=start;i<=end-10;i+=10){
f.flush_pcm_buffer();for(let j=i*44100;j+1024<=(i+10)*44100;j+=1024)f.feed_single_pcm_window(x.subarray(j,j+1024))
let c=f.transcribe_pcm_buffer(),r=JSON.parse(f.run_transcription_query(c))
console.log(i,r[0]?.setting.tune_id,r[0]?.score?.toFixed(2),r[0]?.display_name)
}}})()
