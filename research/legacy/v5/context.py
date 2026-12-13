"""Optional delayed decision combining five windows over up to 30 seconds."""
import csv,sys,json
from itertools import groupby
from collections import Counter
def smooth(windows):
 for i,(name,t,c,rows) in enumerate(windows):
  votes=Counter()
  for j in range(max(i-2,0),min(i+3,len(windows))):
   rr=windows[j][3]
   if not rr:continue
   for r in rr:
    votes[r[0]]+=max(0,r[-1]-max(.58,rr[0][-1]-.12))*[1,.76,.52][abs(j-i)]
  pick=votes.most_common(1)
  yield [name,t,pick[0][0] if pick and pick[0][1]>.10 else '']
if __name__=='__main__':
 w=csv.writer(sys.stdout);w.writerow(['file','start','context_id'])
 for name,g in groupby(map(json.loads,sys.stdin),key=lambda r:r[0]):w.writerows(smooth(list(g)))
