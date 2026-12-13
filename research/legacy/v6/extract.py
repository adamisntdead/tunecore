"""Standard intermediate file for recording review. No access to setting, meter or title."""
from listen import *
import json,sys,multiprocessing as mp
def extract(pair):
 f,dest=pair
 x=read(f)
 p,u,c,t,y=analyze(x,False)
 ev=notes(p,u)
 out=[];steps=[]
 for a in range(0,len(p),3200):
  lo=max(0,a-360);hi=min(a+3560,len(p))
  if hi-lo<400:break
  d=tempo(p[lo:hi],u[lo:hi]);steps.append([a,round(float(d),3)])
  for k,i,j,m,s in gestures(p[lo:hi],u[lo:hi],d):
   if a<=lo+i<a+3200:out.append([k,i+lo,j+lo,m,s])
 np.savez(dest,p=p,u=u,c=c,t=t)
 dest.with_suffix('.json').write_text(json.dumps(dict(events=ev,marks=out,steps=steps,tuning=t)))
 print(f,len(out),flush=True)
if __name__=='__main__':
 dest=Path(sys.argv[1]);dest.mkdir(exist_ok=True)
 jobs=[(f,dest/(Path(f).stem+'.npz')) for f in sys.argv[2:]]
 with mp.Pool(3) as pool:pool.map(extract,jobs)
