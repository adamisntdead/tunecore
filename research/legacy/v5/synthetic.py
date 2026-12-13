"""Generate new, tempo-varying phrases from withheld IDs. No tune titles sent to matcher."""
import sys,json,string,numpy as np,multiprocessing as mp
import trad
from threadpoolctl import threadpool_limits
threadpool_limits(1)
trad.setup(sys.argv[1])
rng=np.random.default_rng(94562)
pool=[(sid,r) for sid,r in trad.settings if int(r['tune_id'])%10==0 and len(r['contour'])>=110 and len(set(r['contour']))>=9]
rng.shuffle(pool)
cases={r['tune_id']:(s,r) for s,r in pool}
def sample(item):
 i,(sid,r)=item
 rand=np.random.default_rng(987+i)
 shift=rand.integers(-5,7)
 q=rand.uniform(.115,.19); swing=rand.uniform(0,.27)
 notes=np.array([string.ascii_letters.index(k)+48 for k in r['contour']])+shift
 idx=rand.integers(len(notes)-100)
 notes=notes[idx:idx+100]
 timbre=rand.uniform(.2,1.3,9)/np.arange(1,10)**rand.uniform(.45,1.3)
 voices=np.arange(1,10)
 x=np.zeros(16000*12)
 f0=440*2**(rand.uniform(-.29,.29)/12)
 def add(offset,duration,pitch,gain):
  t=np.arange(int(12000*duration))/12000
  freq=f0*2**((pitch-69+rand.normal(0,.06))/12)
  phase=2*np.pi*freq*t[:,None]*voices
  y=(np.sin(phase+rand.uniform(0,6.28,9))@(timbre*(voices*freq<5800)))
  x[offset:offset+len(t)]+=gain*np.minimum(1,t*120)*np.minimum(1,(duration-t)*65)*y
 at=0
 for n,pitch in enumerate(notes):
  if at>121000:break
  dt=q*(1+swing*(-1)**n)*(1-.001*n)*rand.uniform(.94,1.06)
  if rand.random()<.12:add(at,.032,pitch+rand.choice([-2,2,3]),.83)
  add(at,dt+.016,pitch,rand.uniform(.65,1.18))
  if n%4==0:add(at,q*3.9,pitch-12+rand.choice([0,5,7]),.27)
  at+=int(dt*12000)
 x=x[:120000]+.19*np.roll(x[:120000],722)+rand.normal(0,.14,120000)
 c,f,_=trad.sense(x)
 rows=trad.identify(c,f)
 return [sid,r['tune_id'],int(shift),round(q,3),rows]
with mp.get_context('fork').Pool(3) as p:
 for result in p.imap(sample,enumerate(list(cases.values())[:60])):print(json.dumps(result),flush=True)
