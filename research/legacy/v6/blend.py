"""Known targets using two actual recordings at controlled levels."""
from stress6 import *
def blend(args):
 a,b,start,level=args
 def excerpt(f,t):
  x=read(f,t,8).astype(float);return x/(np.std(x)+1e-8)
 lead=excerpt(a,start);other=excerpt(b,7+start)
 x=lead+other*10**(-level/20)
 p,u,c,t,y=analyze(x)
 return Path(a).stem,Path(b).stem,start,level,round(sisdr(x,lead),2),round(sisdr(y,lead),2)
if __name__=='__main__':
 files=sorted(Path(sys.argv[1]).glob('*.m4a'));jobs=[]
 for i,f in enumerate(files):
  for level in [0,6]:jobs.append((f,files[(i+3)%len(files)],10+2*i,level))
 w=csv.writer(sys.stdout);w.writerow('target other start level input output'.split())
 with mp.Pool(4) as pool:w.writerows(pool.imap(blend,jobs))
