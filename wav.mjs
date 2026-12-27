/** PCM helpers without DOM or worker state. Everything is mono. */
export function pcm16(x){
 const y=new Int16Array(x.length)
 for(let i=0;i<x.length;i++)y[i]=Math.min(1,Math.max(-1,x[i]))*32767
 return y.buffer
}
export const wav=(x,hz)=>recording([pcm16(x)],x.length,hz)
/** Join PCM16 blocks (buffers or blobs) holding n samples into one WAV blob. */
export function recording(blocks,n,hz){
 const buf=new ArrayBuffer(44),v=new DataView(buf)
 function str(at,s){for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))}
 str(0,'RIFF');str(8,'WAVEfmt ');str(36,'data')
 for(const [a,b] of [[4,36+n*2],[16,16],[24,hz],[28,hz*2],[40,n*2]])v.setUint32(a,b,true)
 for(const [a,b] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(a,b,true)
 return new Blob([buf,...blocks],{type:'audio/wav'})
}
/** Find the samples of an uncompressed WAV so that it can be read in slices. Null for anything else. */
async function layout(blob){
 const at=async(i,n)=>new DataView(await blob.slice(i,i+n).arrayBuffer())
 const tag=(v,i)=>v.byteLength<i+4?'':String.fromCharCode(...new Uint8Array(v.buffer,i,4))
 const head=await at(0,12)
 if(tag(head,0)!=='RIFF'||tag(head,8)!=='WAVE')return null
 let format
 for(let p=12,k=0;k<64&&p+8<=blob.size;k++){
  const v=await at(p,48),name=tag(v,0),size=v.getUint32(4,true)
  if(name==='fmt '&&v.byteLength>=24){
   let type=v.getUint16(8,true)
   if(type===0xfffe&&v.byteLength>=34)type=v.getUint16(32,true)
   format={type,channels:v.getUint16(10,true),rate:v.getUint32(12,true),bits:v.getUint16(22,true)}
  }
  if(name==='data'){
   if(!format)return null
   const {type,channels,rate,bits}=format,bytes=bits/8*channels
   if(!channels||!(type===1&&[16,24,32].includes(bits)||type===3&&bits===32))return null
   // Streaming writers leave the size at zero or at its maximum.
   const n=Math.min(size||Infinity,blob.size-p-8)
   return {...format,bytes,start:p+8,length:Math.floor(n/bytes)}
  }
  p+=8+size+size%2
 }
 return null
}
function samples(buf,{type,bits,channels}){
 const v=new DataView(buf),w=bits/8,n=Math.floor(buf.byteLength/w/channels),y=new Float32Array(n)
 const get=type===3?i=>v.getFloat32(i,true):bits===16?i=>v.getInt16(i,true)/32768:bits===32?i=>v.getInt32(i,true)/2147483648:i=>(v.getUint16(i,true)|v.getInt8(i+2)<<16)/8388608
 for(let i=0,p=0;i<n;i++){
  let s=0
  for(let c=0;c<channels;c++,p+=w)s+=get(p)
  y[i]=s/channels
 }
 return y
}
/**
 * Open audio for reading in steps: {rate,length,read(from,count)}.
 * WAV stays on disk. Other formats are decoded once by the browser at 12 kHz and mixed as they are read.
 */
export async function open(blob){
 if(blob instanceof Float32Array)return {rate:12000,length:blob.length,read:async(i,n)=>blob.slice(i,i+n)}
 const f=await layout(blob)
 if(f&&f.rate>=12000&&f.rate<=96000)return {rate:f.rate,length:f.length,read:async(i,n)=>samples(await blob.slice(f.start+i*f.bytes,f.start+Math.min(f.length,i+n)*f.bytes).arrayBuffer(),f)}
 const buffer=await unpack(blob),parts=Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c))
 return {rate:12000,length:buffer.length,read:async(i,n)=>{
  const y=parts[0].slice(i,i+n)
  if(parts.length>1){
   for(const p of parts.slice(1))for(let j=0;j<y.length;j++)y[j]+=p[i+j]
   for(let j=0;j<y.length;j++)y[j]/=parts.length
  }
  return y
 }}
}
const unpack=async blob=>new OfflineAudioContext(1,1,12000).decodeAudioData(await blob.arrayBuffer())
/** Mono samples at 12 kHz. Give a range in seconds to avoid decoding the rest of a long WAV. */
export async function decode(blob,from=0,seconds){
 const f=await layout(blob)
 let clipped=false
 if(f&&(from||seconds)){
  const at=Math.min(f.length,Math.round(from*f.rate)),n=Math.min(f.length-at,Math.round((seconds??Infinity)*f.rate))
  if(n<=0)return new Float32Array()
  const x=samples(await blob.slice(f.start+at*f.bytes,f.start+(at+n)*f.bytes).arrayBuffer(),f)
  if(f.rate===12000)return x
  blob=wav(x,f.rate);clipped=true
 }
 const buffer=await unpack(blob),mono=buffer.getChannelData(0),k=buffer.numberOfChannels
 // Mix into the first channel. A separate mono copy would add half as much again.
 for(let c=1;c<k;c++){const x=buffer.getChannelData(c);for(let i=0;i<x.length;i++)mono[i]+=x[i]}
 if(k>1)for(let i=0;i<mono.length;i++)mono[i]/=k
 return clipped||!from&&seconds==null?mono:mono.slice(Math.round(from*12000),seconds==null?undefined:Math.round((from+seconds)*12000))
}
/** Whole-number rate reduction to 22.05–32 kHz: enough for the third harmonic of a whistle's top octave. */
export function reducer(hz){
 const m=Math.max(1,Math.floor(hz/22050)),rate=Math.round(hz/m)
 if(m===1)return {rate,push:x=>x,flush:()=>new Float32Array()}
 // Kaiser-windowed sinc, flat to 0.42 of the new rate and down 70 dB before it can fold below 0.48.
 const half=21*m,n=2*half+1,fc=.47/m,taps=new Float32Array(n)
 const bessel=x=>{let s=1,t=1;for(let k=1;k<30;k++)s+=t*=(x/2/k)**2;return s}
 let sum=0
 for(let i=0;i<n;i++){
  const t=i-half,w=bessel(6.76*Math.sqrt(1-(t/half)**2))
  sum+=taps[i]=(t?Math.sin(2*Math.PI*fc*t)/(Math.PI*t):2*fc)*w
 }
 for(let i=0;i<n;i++)taps[i]/=sum
 // Starting half a filter in cancels its delay, so the stored audio stays on the input's clock.
 let tail=new Float32Array(half)
 function push(x){
  const all=new Float32Array(tail.length+x.length)
  all.set(tail);all.set(x,tail.length)
  const k=Math.max(0,Math.floor((all.length-n)/m)+1),y=new Float32Array(k)
  for(let i=0,p=0;i<k;i++,p+=m){
   let s=taps[half]*all[p+half]
   for(let j=0;j<half;j++)s+=taps[j]*(all[p+j]+all[p+n-1-j])
   y[i]=s
  }
  tail=all.slice(k*m)
  return y
 }
 return {rate,push,flush:()=>push(new Float32Array(half))}
}
/**
 * Streaming pitch reading for the live display. push(x) -> {rms,midi,cents}, midi null without a clear note.
 * Normalised autocorrelation over 43 ms from 185 to 2900 Hz. The octave comes from the first strong peak
 * and the cents from the furthest multiple of it, where the same sampling error counts for less.
 */
export function listener(rate){
 const size=Math.round(rate*.043),low=Math.floor(rate/2900),high=Math.ceil(rate/185),span=2*high,all=size+span
 const buf=new Float32Array(all),r=new Float32Array(span+2),power=new Float64Array(all+1)
 const drag=1-Math.exp(-2*Math.PI*140/rate)
 let dc=0,held=null
 /** Fill r[t]. The newest samples are the fixed window and older ones slide past it. */
 function match(t){
  if(r[t]===r[t]||t>span)return r[t]
  let s=0
  for(let i=span,j=span-t;i<all;i++,j++)s+=buf[i]*buf[j]
  return r[t]=2*s/(power[all]-power[span]+power[all-t]-power[span-t]+1e-12)
 }
 const peak=i=>{
  const a=match(i-1),b=match(i),c=match(i+1),d=a-2*b+c,s=d<0?.5*(a-c)/d:0
  return [i+s,b-.25*(a-c)*s]
 }
 function read(){
  for(let i=0;i<all;i++)power[i+1]=power[i]+buf[i]*buf[i]
  const rms=Math.sqrt((power[all]-power[span])/size)
  if(rms<.0008)return {rms,f:0}
  r.fill(NaN)
  for(let t=low-1;t<=high+1;t++)match(t)
  const peaks=[]
  let best=0
  for(let t=low;t<=high;t++)if(r[t]>.5&&r[t]>=r[t-1]&&r[t]>r[t+1]){const p=peak(t);peaks.push(p);best=Math.max(best,p[1])}
  if(best<.8)return {rms,f:0}
  let [lag]=peaks.find(p=>p[1]>.86*best),k=1
  for(;;){
   const j=Math.min(2*k,Math.floor((span-2)*k/lag)),i=Math.round(lag/k*j)
   if(j<=k)break
   let t=i
   for(const v of [i-1,i+1])if(match(v)>match(t))t=v
   if(match(t)<.8*best||match(t)<match(t-1)||match(t)<match(t+1))break
   lag=peak(t)[0];k=j
  }
  return {rms,f:rate*k/lag}
 }
 return {push(v){
  if(v.length>all)v=v.subarray(v.length-all)
  buf.copyWithin(0,v.length)
  for(let i=0,p=all-v.length;i<v.length;i++,p++){dc+=drag*(v[i]-dc);buf[p]=v[i]-dc}
  const {rms,f}=read()
  if(!f){held=null;return {rms,midi:null,cents:0}}
  const m=69+12*Math.log2(f/440),midi=Math.round(m),was=held
  held=midi
  // Two readings must agree within a semitone. Attacks and breath rarely do.
  return was!=null&&Math.abs(was-midi)<2?{rms,midi,cents:Math.round(100*(m-midi))}:{rms,midi:null,cents:0}
 }}
}
