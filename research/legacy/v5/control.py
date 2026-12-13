import numpy as np,ctypes as ct,sys,json,string,subprocess,re,csv
from pathlib import Path
from scipy.signal import find_peaks
from scipy.ndimage import gaussian_filter1d
def ptr(x): return ct.c_void_p(x.ctypes.data)
def setup(path):
 global lib,data,settings,notes,off
 lib=ct.CDLL(str(Path(__file__).with_name('retrieve.so').resolve()))
 data=json.load(open(path))
 settings=list(data['settings'].items())
 lookup=bytes.maketrans(string.ascii_letters.encode(),bytes(i%12 for i in range(52)))
 items=[s['contour'].encode().translate(lookup) for _,s in settings]
 notes=np.frombuffer(b''.join(items),np.uint8)
 off=np.cumsum([0]+list(map(len,items)),dtype='i')
 lib.elastic.restype=ct.c_float
 lib.build(len(items),ptr(notes),ptr(off))
def sense(x):
 frames=np.lib.stride_tricks.sliding_window_view(x,960)[::120]
 spec=np.abs(np.fft.rfft(frames*np.hanning(960),4096))[:,:1650]
 # Estimate fractional tuning from prominent spectral peaks.
 i,j=np.where((spec[:,1:-1]>spec[:,:-2])&(spec[:,1:-1]>spec[:,2:])&(spec[:,1:-1]>.22*spec.max(1)[:,None]))
 j=j+1
 cents=np.angle(np.sum(spec[i,j]*np.exp(2j*np.pi*12*np.log2(j*12000/4096/440))))/(2*np.pi)
 f=440*2**((np.arange(43,92)+cents-69)/12)*4096/12000
 def h(n):
  return spec[:,np.rint(f*n).astype(int).clip(0,1649)]**.78
 p=h(1)+.53*h(2)+.32*h(3)+.21*h(4)+.14*h(5)-.43*h(.5)-.15*h(1.5)
 c=np.stack([p[:,(np.arange(43,92)%12)==i].max(1) for i in range(12)],1)
 c=c/(c.max(1)[:,None]+1e-6)
 y=spec[:,40:700]**.6
 flux=np.maximum(y[2:]-y[:-2],0).sum(1)
 return c,flux,cents
def clocks(c,flux):
 rate=np.arange(300,1041)/100
 def energy(z):
  a=abs(np.fft.rfft(np.hanning(len(z))*(z-z.mean()),10000))
  return a/(np.mean(a[200:1400])+1e-6)
 a=energy(flux)+energy(np.maximum(c[4:]-c[:-4],0).sum(1))
 z=sum(w*a[np.rint(100*rate*h).astype(int)] for h,w in [(1,1),(.5,.46),(.25,.28),(1/3,.38),(2,.28)])
 peaks=find_peaks(z,distance=14)[0]
 return rate[peaks[np.argsort(-z[peaks])[:7]]]
def identify(c,flux):
 final=np.full(len(settings),-1000,"f");bestkey=np.zeros(len(settings),"i")
 out=np.full(len(settings),-1000,'f');key=np.zeros(len(settings),'i')
 for rate in clocks(c,flux):
  out.fill(-1000)
  step=100/rate
  smooth=gaussian_filter1d(c,.225*step,axis=0)
  for phase in [0,.333,.667]:
   v=smooth[np.rint(np.arange(6+phase*step,len(c)-6,step)).astype(int)]
   q=v-v.mean(1)[:,None]
   q-=q.mean(0)*.62
   q=np.ascontiguousarray(q/(np.sqrt(np.mean(q*q,axis=1,keepdims=True))+.045)*.43,'f')
   lib.search(ptr(q),len(q),ptr(out),ptr(key))
  # Rerank against finer-grained pitch evidence before comparing rates.
  h=gaussian_filter1d(c,.095*step,axis=0)[np.arange(0,len(c)-1,step/4).astype(int)]
  h=h-h.mean(1,keepdims=True)
  h-=.78*h.mean(0)
  h=np.ascontiguousarray(h/(np.sqrt(np.mean(h*h,axis=1,keepdims=True))+.045)*.1075,'f')
  for j in np.argpartition(-out,14)[:14]:
   if out[j]<-999:continue
   v=lib.elastic(ptr(h),len(h),int(j),int(key[j]))
   value=v+.20*out[j]/np.sqrt(len(h)*.25)
   if value>final[j]:final[j]=value;bestkey[j]=key[j]
 out,key=final,bestkey
 rows=[];seen=set()
 for j in np.argsort(-out):
  sid,s=settings[j];tid=s['tune_id']
  if tid in seen:continue
  if out[j]<-999:break
  seen.add(tid)
  rows.append((tid,data['aliases'].get(tid,['?'])[0],sid,s['mode'],int((key[j]+5)%12)-5,round(float(out[j]),3)))
  if len(rows)==12:break
 return rows
def read(path):
 return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-ac','1','-ar','12000','-f','f32le','-']),np.float32)
def run(t):
 c,flux,tuning=sense(audio[t*12000:(t+10)*12000])
 return (t,round(100*tuning),identify(c,flux))
if __name__=='__main__':
 import multiprocessing as mp
 from threadpoolctl import threadpool_limits
 threadpool_limits(1)
 setup(sys.argv[1])
 for file in sys.argv[2:]:
  audio=read(file)
  with mp.get_context('fork').Pool(4) as pool:
   for row in pool.imap(run,range(0,len(audio)//12000-9,5)):print(json.dumps([Path(file).name,*row]),flush=True)
