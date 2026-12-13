from stable import *
from simulate import sample
import csv,sys,multiprocessing as mp
def sisdr(y,x):
 target=x*(y@x)/(x@x)
 return 10*np.log10((target@target)/np.sum((y-target)**2))
def test(seed):
 mix=seed%4
 lead,bg,events,labels,clock=sample(seed,mix)
 x=lead+bg
 p,att,cf,t,y=analyze(x)
 ref=truth(events,len(p));v=ref>0
 step=tempo(p,att);found=detect(p,att,local(p,att))
 row=[seed,mix,round(clock,3),round(step/200,3),round(np.mean(p[v]==ref[v]),4),round(np.mean(p[v]%12==ref[v]%12),4),round(sisdr(x,lead),2) if mix else '',round(sisdr(y,lead),2)]
 for k in ['roll','cut','treble','triplet']:
  a=next(a for n,a,m in labels if n==k)
  rr=[j for n,j,b,m,c in found if n==k]
  row.extend([int(any(abs(j/200-a)<.065 for j in rr)),len(rr)])
 return row
if __name__=='__main__':
 w=csv.writer(sys.stdout);w.writerow('seed mix ref_step step pitch pc input_dB out_dB roll roll_calls cut cut_calls treble treble_calls triplet triplet_calls'.split())
 with mp.Pool(4) as pool:w.writerows(pool.imap(test,range(int(sys.argv[1]),int(sys.argv[2]))))
