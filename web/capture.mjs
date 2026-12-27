/** Microphone worklet. Sends mono blocks of 50 ms, then null once stopped. */
class Capture extends AudioWorkletProcessor{
 constructor(){
  super()
  this.size=Math.round(sampleRate/20);this.buf=new Float32Array(this.size);this.n=0;this.closed=false
  this.port.onmessage=()=>{
   if(this.closed)return
   this.closed=true
   if(this.n)this.port.postMessage(this.buf.slice(0,this.n))
   this.port.postMessage(null)
  }
 }
 process(inputs){
  if(this.closed)return false
  const x=inputs[0]?.[0]
  if(x)for(let i=0;i<x.length;){
   const n=Math.min(x.length-i,this.size-this.n)
   this.buf.set(x.subarray(i,i+n),this.n)
   this.n+=n;i+=n
   if(this.n===this.size){this.port.postMessage(this.buf,[this.buf.buffer]);this.n=0;this.buf=new Float32Array(this.size)}
  }
  return true
 }
}
registerProcessor('capture',Capture)
