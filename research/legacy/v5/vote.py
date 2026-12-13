"""Weighted plurality over available top picks. Same horizon as context.py."""
import sys,csv,collections
from pathlib import Path
codes=['Joe C','Joc','Joh','Ki','La','Don','Dr o','Drun','Dun','T','Gar','Fat','Hig','Far']
if len(sys.argv)>1:
 with open('ff_windows.csv','w') as dst:
  writer=csv.writer(dst);writer.writerow(['file','start','id'])
  for code in codes:
   filename=next(r['file'] for r in csv.DictReader(open('references.csv')) if r['file'].startswith(code))
   for line in open(Path(sys.argv[1])/(code+'.f')).readlines()[2:]:
    t,i,*_=line.split()
    writer.writerow([filename,int(t),i])
def table(path,col):return {(r['file'],int(r['start'])):r[col] for r in csv.DictReader(open(path))}
ff=table('ff_windows.csv','id')
ctx=table('context.csv','context_id')
v4={(r['file'],int(r['start_s'])):r['id'] for r in csv.DictReader(open('clips.csv'))}
def pick(p,f,t):
 c=collections.Counter()
 for d in [0,-1,1,-2,2]:
  if (f,t+5*d) in p:c[p[f,t+5*d]]+=[1,.76,.52][abs(d)]
 return c.most_common(1)[0][0]
totals=collections.defaultdict(list)
with open('matched.csv','w') as out:
 w=csv.writer(out);w.writerow(['group','file','start','label','V4','FF','V4_vote','FF_vote','V4_context'])
 for r in csv.DictReader(open('references.csv')):
  f,t=r['file'],int(r['start']);a=[v4[f,t],ff[f,t],pick(v4,f,t),pick(ff,f,t),ctx[f,t]]
  assert ff[f,t]==r['FolkFriend']
  totals[r['group']].append([v==r['reference'] for v in a])
  w.writerow([r['group'],f,t,r['reference'],*a])
for k,v in totals.items():print(k,len(v),list(map(sum,zip(*v))))
