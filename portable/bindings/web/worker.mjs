import {open} from './engine.mjs';
let engine;
let queue=Promise.resolve();
self.onmessage=({data:{id,request,payload}})=>{
  queue=queue.then(async()=>{
    try {
      let result;
      if(request.op==='init'){
        const replacement=await open(payload);
        engine?.close();
        engine=replacement;
        result=engine.call({op:'info'});
      } else if(request.op==='close'){
        engine?.close(); engine=undefined; result=null;
      } else {
        if(!engine) throw new Error('not_initialized');
        result=engine.call(request,payload);
      }
      self.postMessage({id,result},result instanceof Uint8Array?[result.buffer]:[]);
    } catch(e) { self.postMessage({id,error:e.message}); }
  });
};
