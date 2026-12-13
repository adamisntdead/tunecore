"""Known targets with tempo jumps, ordinary jig groups and changed ordering."""
from stable import *
import multiprocessing as mp,csv,sys
def jig(seed):
 rng=np.random.default_rng(seed)
 steps=[rng.uniform(.22,.285),rng.uniform(.135,.19)]
 if seed%2:steps.reverse()
 key=rng.integers(53,66)
 scale=key+np.array([0,2,4,5,7,9,10,12,14,16,17])
 events=[];a=.37;labels=[]
 for d in steps:
  for i in range(16):
   pattern=rng.choice([-1,1])*np.array([0,1,2])+rng.integers(2,9)
   trip=i in (3,7,12)
   if trip:labels.append(a)
   for n,m in enumerate(scale[pattern]):
    duration=d*((2/3) if trip else [1.08,.94,.98][n])*rng.uniform(.93,1.07)
    events.append((a,duration,m));a+=duration
   if trip:events.append((a,d,m+2));a+=d
 x=np.zeros(round((a+.25)*sr))
 color=rng.uniform(.25,1.35,8)/np.arange(1,9)**.86
 for i,d,m in events:
  z=x[round(i*sr):round((i+d)*sr)]
  t=np.arange(len(z))/sr
  f=440*2**((m-69+rng.uniform(-.1,.1))/12)
  osc=np.sin((t[:,None]*2*np.pi*f+.1*np.sin(35*t[:,None]))*np.arange(1,9)+rng.uniform(0,6.28,8))
  z+=osc@color*np.minimum(1,t*120)*np.minimum(1,(d-t)*70)
  if seed%4>=2:z+=.36*np.sin(np.pi*t*f)+.18*np.sin(2*np.pi*t*220)
 x+=rng.normal(0,.045,len(x))+.19*np.roll(x,815)
 return x,labels,steps
def trial(s):
 x,labels,steps=jig(s)
 p,u,*_=analyze(x,False)
 row=[s,*steps]
 for items in [old(p,u),detect(p,u,local(p,u))]:
  calls=[i/200 for k,i,j,m,z in items if k=='triplet']
  hit=sum(any(abs(t-x)<.065 for t in calls) for x in labels)
  row.extend([hit,len(calls)-hit])
 return row
if __name__=='__main__':
 w=csv.writer(sys.stdout);w.writerow('seed early late v6_hit v6_extra v7_hit v7_extra'.split())
 with mp.Pool(4) as pool:w.writerows(pool.imap(trial,range(18001,18081)))
