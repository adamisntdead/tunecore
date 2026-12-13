from challenge import *
def drift(seed):
 x,l,_=jig(seed)
 r=np.random.default_rng(seed+120)
 t=np.arange(len(x))/sr
 # Nonlinear tempo changes and pitch drift coupled as in a record played at variable speed.
 rate=1+.055*np.cos(2*np.pi*t/5.5)+.1*(t/t[-1]-.5)
 warp=np.cumsum(1/rate)/sr
 sig=np.interp(np.arange(0,warp[-1],1/sr),warp,x)
 labels=np.interp(l,t,warp)
 sig+=np.roll(sig,1210)*.20+r.normal(0,.1,len(sig))
 p,u,*_=analyze(sig,False)
 row=[seed]
 for items in [old(p,u),detect(p,u,local(p,u))]:
  calls=[i/200 for k,i,j,m,z in items if k=='triplet']
  hit=sum(any(abs(t-x)<.065 for t in calls) for x in labels)
  row.extend([hit,len(calls)-hit])
 return row
if __name__=='__main__':
 w=csv.writer(sys.stdout);w.writerow('seed v6_hit v6_extra v7_hit v7_extra'.split())
 with mp.Pool(4) as pool:w.writerows(pool.imap(drift,range(28101,28161)))
