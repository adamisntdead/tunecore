class Capture extends AudioWorkletProcessor{
 constructor(){super();this.buf=new Float32Array(4096);this.n=0;this.closed=false;this.port.onmessage=()=>{this.closed=true;if(this.n)this.port.postMessage(this.buf.slice(0,this.n));this.port.postMessage(null)}}
 process(inputs){if(this.closed)return false
  const channel=inputs[0]?.[0];if(channel)for(const v of channel){
    this.buf[this.n++]=v
    if(this.n===this.buf.length){this.port.postMessage(this.buf,[this.buf.buffer]);this.n=0;this.buf=new Float32Array(4096)}
  }
  return true
 }
}
registerProcessor('capture',Capture)
