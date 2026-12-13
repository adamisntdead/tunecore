from blend import *
from focus import focus
def trial(args):
 a,b,start,level=args
 def excerpt(f,t):
  x=read(f,t,8).astype(float);return x/(np.std(x)+1e-8)
 lead=excerpt(a,start);other=excerpt(b,start+4)
 anchor=excerpt(a,1)
 x=lead+other*10**(-level/20)
 return [Path(a).stem,Path(b).stem,start,level]+[round(sisdr(y,lead),2) for y in [x,focus(x),focus(x,anchor)]]
if __name__=='__main__':
 files=sorted(Path(sys.argv[1]).glob('*.m4a'));jobs=[]
 for i,f in enumerate(files):
  for j,other in enumerate(files):
   if i==j:continue
   for level in [0,6]:jobs.append((f,other,14+3*j,level))
 w=csv.writer(sys.stdout);w.writerow('target other start level input auto anchor'.split())
 with mp.Pool(4) as pool:w.writerows(pool.imap(trial,jobs))
