from listen import *
from library import split
import ctypes as ct,collections,json
root=Path(__file__).resolve().parent
def ptr(a):return ct.c_void_p(a.ctypes.data)
@lru_cache(None)
def kernel():
 so=root/'scan.so';cpp=root/'repeat.cpp'
 if not so.exists() or so.stat().st_mtime<cpp.stat().st_mtime:subprocess.run(['c++','-O3','-std=c++17','-shared','-fPIC',str(cpp),'-o',str(so)],check=True)
 f=ct.CDLL(str(so)).scan;f.restype=None;return f
def align(p,parts,shift):
 # Pool four 5ms frames per 20ms observation. Match pitch classes, including octave doubles.
 n=len(p)//4
 em=np.ascontiguousarray(((p[None,:4*n]%12==np.arange(12)[:,None])&(p[None,:4*n]>0)).reshape(12,n,4).mean(2)-.14,'f')
 cand=[]
 for index,part in enumerate(parts):
  ref=np.ascontiguousarray((part+shift)%12,'i')
  trace=np.zeros((len(ref),n+1),'B');start=np.zeros(n+1,'i');out=np.zeros(n+1,'f')
  for step in np.arange(4.5,15,.9):
   kernel()(n,len(ref),ptr(em),ptr(ref),ct.c_float(step),ptr(out),ptr(start),ptr(trace))
   ids=signal.find_peaks(out,distance=step*len(ref)*.42,height=.40)[0]
   if out[-1]>.40:ids=np.append(ids,n)
   for b in ids:
    edges=[int(b)]
    for row in trace[::-1]:edges.append(edges[-1]-int(row[edges[-1]]))
    cand.append((int(start[b]),int(b),float(out[b]),index,edges[::-1]))
 # Weighted interval scheduling. Permit modest overlaps at cadences and pickups.
 cand.sort(key=lambda c:c[1]);values=[];prev=[]
 for i,(a,b,q,k,edges) in enumerate(cand):
  best=0;jj=-1
  for j,(_,end,_,_,_) in enumerate(cand[:i]):
   if end>a+20:break
   v=values[j]+.035*np.exp(-abs(a-end)/9)-.004*max(0,end-a)
   if v>best:best=v;jj=j
  values.append(best+q-.40);prev.append(jj)
 result=[]
 if values:
  i=np.argmax(values)
  while i>=0:
   a,b,q,k,e=cand[i];result.append(dict(part=chr(65+k),quality=round(q,3),edges=[j*4 for j in e]))
   i=prev[i]
 result.reverse()
 for l,r in zip(result,result[1:]):
  x,y=l['edges'],r['edges']
  if abs(x[-1]-y[0])<110 or y[0]<x[-1]:
   t=max(x[-2]+1,min(y[1]-1,round(.22*x[-1]+.78*y[0])))
   if x[-2]<t<y[1]:x[-1]=y[0]=t
 return result
def load(name):
 with np.load('kin.npz' if name=='query' else Path('../tracks')/(name+'.npz')) as z:return z['p'],z['u']
if __name__=='__main__':
 group=json.load(open('library.json'))
 for f in ['query']+list(group)[:-1]:
  p,u=load(f);g=group[f]
  items=align(p,split(g['temp']),g['shift'])
  print(f, ''.join(r['part'] for r in items), round(sum((r['edges'][-1]-r['edges'][0]) for r in items)/len(p),2),[round(r['quality'],2) for r in items][:6],flush=True)
  if f=='query':print([(r['edges'][0]/200,r['edges'][-1]/200) for r in items])
