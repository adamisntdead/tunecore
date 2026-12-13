"""Look up to ten seconds on either side. Require separate corroborating audio."""
import json,sys,csv
from collections import Counter
from itertools import groupby
from context import smooth
from gate import status,evidence
def decide(ws):
 for i,(_,t,tid) in enumerate(smooth(ws)):
  pool=ws[max(0,i-2):i+3]
  yes=[(a,r) for _,a,_,r in pool if r and r[0][0]==tid]
  strong=[a for a,r in yes if evidence(r)>=2.0]
  accepted=len(strong)
  support=sum(any(v[0]==tid for v in rows[:3]) for _,_,_,rows in pool)
  independent=len(strong)>1 and strong[-1]-strong[0]>=10
  if independent and len(yes)>=min(3,len(pool)) and accepted>=2 and support>=len(pool)-1:
   verdict='accept'
  elif len(yes)>=2 and support>=len(pool)*.5:verdict='review'
  else:verdict='unknown'
  yield t,tid,verdict,len(yes)
def write(src,out):
 w=csv.writer(out);w.writerow(['file','start','candidate','decision','votes'])
 for f,group in groupby(map(json.loads,src),key=lambda x:x[0]):
  for row in decide(list(group)):w.writerow([f,*row])
if __name__=='__main__':write(sys.stdin,sys.stdout)
