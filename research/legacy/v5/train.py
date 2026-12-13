"""One random note per indexed setting. Tune IDs divisible by 10 stay out of fit."""
import numpy as np,sys,json,string
from acoustic import features
from sklearn.neural_network import MLPClassifier
rng=np.random.default_rng(413)
u=rng.uniform
def render(batch):
 n=len(batch)
 mid=np.array([string.ascii_letters.index(s['contour'][rng.integers(len(s['contour']))])+48 for s in batch])
 mid=np.clip(mid+rng.integers(-6,7,n),40,91)
 t=np.arange(960)/12000
 def voice(m,power):
  f=440*2**((m[:,None]+rng.normal(0,.14,(n,1))-69)/12)
  decay=u(.25,1.8,(n,1))
  phase=2*np.pi*f*t
  y=np.zeros((n,len(t)))
  for k in range(1,9):
   amp=u(.15,1.5,(n,1))*k**(-decay)*(f*k<5900)
   y+=amp*np.cos(phase*k+u(0,6.28,(n,1)))
  return power*y
 y=voice(mid,1)
 y+=voice(mid+rng.choice([-12,-7,-5,0,0,0,4,7,12],n),u(.0,.75,(n,1)))
 # Adjacent notes, bow attacks, room tails and background noise
 y+=voice(mid+rng.integers(-6,7,n),np.exp(-t*u(8,80,(n,1)))*u(0,1.35,(n,1)))
 y+=rng.normal(size=y.shape)*u(.0,.6,(n,1))
 s=np.abs(np.fft.rfft(y*np.hanning(960),4096))[:,:1650]
 return features(s,0),mid%12
settings=list(json.load(open(sys.argv[1]))['settings'].values())
settings=[s for s in settings if s['contour']]
xs=[];ys=[]
for i in range(0,len(settings),384):
 a,b=render(settings[i:i+384]);xs.append(a);ys.append(b)
x=np.concatenate(xs);y=np.concatenate(ys)
use=np.array([int(s['tune_id'])%10!=0 for s in settings])
clf=MLPClassifier(hidden_layer_sizes=(24,12),batch_size=1024,random_state=42,max_iter=18,learning_rate_init=.003)
clf.fit(x[use].reshape(-1,19),(y[use,None]==np.arange(12)).ravel())
np.savez('pitch.npz',*[p.astype('f') for pair in zip(clf.coefs_,clf.intercepts_) for p in pair])
from acoustic import predict
print('fit and eval',sum(use),sum(~use),'harmonic, neural',np.mean(x[~use,:,0].argmax(1)==y[~use]),np.mean(predict(x[~use]).argmax(1)==y[~use]))
