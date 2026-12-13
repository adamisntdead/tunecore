"""Measure recovery of substitutions absent from the reference, with a known grid length."""
from engine import *
import string
from threadpoolctl import threadpool_limits
threadpool_limits(1)
db=json.load(open(sys.argv[1]))['settings']
def test(seed,sid,mix):
 rng=np.random.default_rng(seed)
 seq=[48+string.ascii_letters.index(c) for c in db[sid]['contour']]
 shift=int(rng.integers(-5,7))
 at=int(rng.integers(len(seq)-64))
 ref=np.array(seq[at:at+64])+shift
 orig=ref.copy()
 changed=rng.choice(np.arange(2,62),10,replace=False)
 orig[changed]+=rng.choice([-4,-3,-2,2,3,4],10)
 period=rng.uniform(.115,.222); swing=rng.uniform(0,.27)
 dur=period*(1+swing*(-1.)**np.arange(64))*rng.uniform(.93,1.07,64)*np.linspace(1.05,.95,64)
 edge=np.rint((rng.uniform(.35,1)+np.r_[0,np.cumsum(dur)])*12000).astype(int)
 cents=rng.uniform(-30,30)
 k=np.arange(1,10)
 x=np.zeros(edge[-1]+8000)
 def play(time,length,m,amp,weights):
  t=np.arange(length)/12000
  freq=440*2**((m-69+(cents+rng.normal(0,7))/100)/12)
  osc=np.sin((2*np.pi*t*freq+.14*np.sin(32*t))[:,None]*k+rng.uniform(0,6.28,9))
  x[time:time+length]+=amp*np.minimum(1,t*120)*np.minimum(1,(length/12000-t)*60)*(osc@(weights*(k*freq<5800)))
 w=rng.uniform(.27,1.4,9)/k**rng.uniform(.45,1.45)
 for i,m in enumerate(orig):
  length=edge[i+1]-edge[i]
  play(edge[i],length+130,m,rng.uniform(.68,1.15),w)
  if mix:
   play(edge[i]+260,length,m-12,.52,1/k)
   if i%4==0:play(edge[i],edge[i+4]-edge[i],m-12+rng.choice([0,5,7]),.48,1/k)
  if rng.random()<.14:play(edge[i],380,m+rng.choice([-3,2,3]),.95,w)
 x+=rng.normal(0,(.35 if mix else .08)*x.std(),len(x))
 x+=.19*np.roll(x,1150)
 p,c,e=hear(x,0)
 score,b=align(c,ref)
 chosen,raw,guide,margin=decode(p,c,b,ref)
 return [seed,sid,mix,round(score,3),sum(chosen==orig),sum(raw==orig),sum(guide==orig),sum(chosen[changed]==orig[changed]),sum(raw[changed]==orig[changed]),sum(chosen%12==orig%12),sum(abs(b*.02+.03-edge/12000)<.05)]
if __name__=='__main__':
 w=csv.writer(sys.stdout);w.writerow('seed setting ensemble score guided raw guide altered_guided altered_raw pitch_class boundaries_50ms'.split())
 used={r[1] for r in map(json.loads,open(root/'sim.jsonl'))}
 candidates=sorted(sid for sid,s in db.items() if int(s['tune_id'])%10==0 and s['tune_id'] not in used and len(s['contour'])>=110 and len(set(s['contour']))>=9)
 rng=np.random.default_rng(4130);rng.shuffle(candidates)
 seen=set()
 for sid in candidates:
  tid=db[sid]['tune_id']
  if tid in seen:continue
  seen.add(tid)
  if len(seen)>100:w.writerow(test(80100+len(seen),sid,len(seen)%2))
  if len(seen)==200:break
