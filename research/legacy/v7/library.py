from pathlib import Path
import collections,json,subprocess
from itertools import groupby
import numpy as np
root=Path(__file__).parent
def templates(db,sids):
 return json.loads(subprocess.check_output(['node',str(root/'bars.cjs'),str(db)],input=json.dumps(sorted(sids)).encode()))
def split(temp):
 if "parts" in temp:
  parts=[]
  for v in temp["parts"]:
   r=np.array(v)
   if not any(len(old)==len(r) and (old%12==r%12).mean()>=.9 for old in parts):parts.append(r)
  return parts
 n=temp['unit']*8
 grid=temp['grid']
 if len(grid)<n*.85:n//=2
 parts=[]
 for i in range(0,len(grid),n):
  r=grid[i:i+n]
  if len(r)<.83*n:continue
  r=np.pad(r,(0,n-len(r)),mode='edge')
  if not any((old%12==r%12).mean()>=.74 for old in parts):parts.append(r)
 return parts
def pick(ws):
 votes=collections.Counter(tuple([v[0],v[1],v[2],v[4]]) for _,a,_,rows in ws for v in rows[:1])
 return votes.most_common(1)[0] if votes else None
if __name__=='__main__':
 group={}
 for src in ['../v5/raw.jsonl',next(Path('../kil').glob('TradR*/results.jsonl'))]:
  for f,g in groupby(map(json.loads,open(src)),key=lambda v:v[0]):
   choice=pick(list(g))
   if not choice:continue
   (tid,title,sid,shift),votes=choice
   group[Path(f).stem]=dict(tid=tid,title=title,sid=sid,shift=shift,votes=votes)
 info=templates('../index.json',{r['sid'] for r in group.values()})
 for f,r in group.items():
  r['temp']=info[r['sid']]
  print(f,r['sid'],r['shift'],r['votes'],r['temp']['meter'],list(map(len,r['temp']['parts'])),len(split(r['temp'])))
 json.dump(group,open('library.json','w'))
