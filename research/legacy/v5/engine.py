import numpy as np,ctypes as ct,sys,json,subprocess,csv,collections
from pathlib import Path
from scipy.ndimage import gaussian_filter1d
from acoustic import features,predict
from trad import read,ptr
root=Path(__file__).resolve().parent
lib=ct.CDLL(str(root/'grid.so'))
lib.align_grid.restype=ct.c_float
def hear(x,cents=0):
 frames=np.lib.stride_tricks.sliding_window_view(x,960)[::240]
 midi=np.arange(36,96)
 f=440*2**((midi+cents/100-69)/12)*4096/12000
 P=[];C=[];E=[]
 for k in range(0,len(frames),500):
  y=frames[k:k+500]
  spec=np.abs(np.fft.rfft(y*np.hanning(960),4096))[:,:1650]
  feats=features(spec,cents/100)
  def h(m):
   ix=np.rint(f*m).astype(int)
   return spec[:,ix.clip(0,1649)]**.78*(ix<1650)
  p=h(1)+.57*h(2)+.36*h(3)+.26*h(4)+.21*h(5)-.55*h(.5)-.22*h(1.5)
  p=p/(p.max(1,keepdims=True)+1e-6)
  c=.5*feats[:,:,0]+.5*predict(feats)
  P.append(p);C.append(c);E.append(np.sqrt(np.mean(y**2,axis=1)))
 p,c,e=map(np.concatenate,(P,C,E))
 c-=.60*c.mean(0)
 c-=c.mean(1,keepdims=True)
 c=c/(.15+c.std(1,keepdims=True))*.46
 c*=np.minimum(1,e[:,None]/(.12*np.median(e)+1e-7))
 return p,np.ascontiguousarray(c,'f'),e
def align(c,ref):
 ref=np.ascontiguousarray(ref,'i')
 def trial(step):
  b=np.zeros(len(ref)+1,'i')
  score=lib.align_grid(len(c),len(ref),ptr(c),ptr(ref),ct.c_float(step),ptr(b))
  return score,b
 return max((trial(step) for step in np.arange(4.5,15,.75)),key=lambda t:t[0])
def decode(p,c,b,ref):
 v=np.array([p[i:j].mean(0) for i,j in zip(b,b[1:])])
 chrom=np.array([c[i:j].mean(0) for i,j in zip(b,b[1:])])
 m=np.arange(36,96)
 ev=1.5*v+.47*chrom[:,m%12]
 # Infer the register of this performance as a whole.
 def reg(d):
  idx=ref+d-36
  weight=np.clip((ref+d-52)/8,0,1)*np.clip((95-ref-d)/6,0,1)
  return np.mean(np.where((idx>=0)&(idx<60),ev[np.arange(len(ev)),idx.clip(0,59)],-1)+.50*weight)-.086*abs(d)
 delta=max([-24,-12,0,12,24],key=reg)
 guide=ref+delta
 dist=abs(m[:,None]-m)
 trans=-.017*dist-.14*(dist>9)
 def path(scores):
  a=scores[0];prev=[]
  for row in scores[1:]:
   z=a[:,None]+trans
   prev.append(z.argmax(0));a=z.max(0)+row
  idx=[a.argmax()]
  for r in prev[::-1]:idx.append(r[idx[-1]])
  return np.array(idx[::-1])+36
 raw=path(ev)
 # Smooth the tessitura without forcing the reference pitch.
 bias=-.15*np.minimum(9,np.maximum(0,abs(m[None,:]-guide[:,None])-5))
 folded=ev.reshape(-1,5,12).max(1)[:,m%12]
 chosen=path(.48*ev+.52*folded+.23*(m[None,:]==guide[:,None])+bias)
 margin=np.sort(ev,axis=1)[:,-1]-np.sort(ev,axis=1)[:,-2]
 return chosen,raw,guide,margin
