"""Beat-only pitch draft with no reference contour."""
from engine import *
def free(x,start,step,n,beat=6):
 p,c,e=hear(x)
 b=np.rint((start+np.arange(n+1)*step-.03)/.02).astype(int)
 def quality(i):
  a=p[b[i]:b[i+1]].mean(0)
  return int(a.argmax()+36)
 guide=np.array([quality(i) for i in range(n)])
 _,raw,_,margin=decode(p,c,b,guide)
 return dict(times=np.round(b*.02+.03,3).tolist(),pitch=raw.tolist(),raw=raw.tolist(),guide=[],margin=margin.round(3).tolist(),unit=beat)
if __name__=='__main__':
 x=read(sys.argv[1])
 for start in [1.55,9.68,17.82,25.98,34.10,42.22,50.34]:
  a=free(x,start,.169,48)
  print(start,' '.join(''.join(('CXDYEFSGZATB'[n%12].lower() if n>=60 else 'CXDYEFSGZATB'[n%12])+(',' if n<48 else '') for n in a['pitch'][j:j+6]) for j in range(0,48,6)))
