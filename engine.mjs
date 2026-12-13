/** Use in a dedicated Worker. One engine per recording stream. */
export async function open(bytes) {
  const {instance} = await WebAssembly.instantiate(bytes, {});
  const e=instance.exports, enc=new TextEncoder(), dec=new TextDecoder();
  let handle=e.tc_new();
  return {
    call(request,payload=new Uint8Array()) {
      if(!handle) throw new Error('closed');
      const header=enc.encode(JSON.stringify(request));
      const body=ArrayBuffer.isView(payload) ? new Uint8Array(payload.buffer,payload.byteOffset,payload.byteLength) : new Uint8Array(payload);
      if (body.length+header.length>96*1024*1024) throw new RangeError('input size');
      const ptr=e.tc_input(handle,body.length+header.length);
      if(!ptr) throw new RangeError('input size');
      const mem=new Uint8Array(e.memory.buffer);
      mem.set(header,ptr);
      mem.set(body,ptr+header.length);
      const kind=e.tc_run(handle,header.length);
      // The heap may grow during a call. Borrow the new buffer only until the next call.
      const out=new Uint8Array(e.memory.buffer,e.tc_output(handle),e.tc_len(handle));
      if(kind===1) return out.slice();
      const value=JSON.parse(dec.decode(out));
      if(kind!==0) throw new Error(value.error);
      return value.result;
    },
    close(){ if(handle) e.tc_free(handle); handle=0; }
  };
}
