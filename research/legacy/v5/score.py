import json,csv,collections
from gate import status
def rows(file):
 return {(f,t):r for f,t,c,r in map(json.loads,open(file))}
v=rows('raw.jsonl');u=rows('control.jsonl')
refs=list(csv.DictReader(open('references.csv')))
with open('comparison.csv','w') as dst:
 w=csv.writer(dst)
 w.writerow(list(refs[0])+['control','V4','gate'])
 for group in ['dev','test']:
  scores=[]
  for ref in refs:
   k=ref['file'],int(ref['start'])
   if ref['group']!=group or k not in v or k not in u:continue
   cand=v[k]
   w.writerow(list(ref.values())+[u[k][0][0],cand[0][0],status(cand)])
   scores.append([ref['reference']==pred for pred in [ref['V3'],ref['FolkFriend'],u[k][0][0],cand[0][0]]])
  print(group,len(scores),list(map(sum,zip(*scores))))
print('synthetic',sum(r[1]==r[4][0][0] for r in map(json.loads,open('sim.jsonl'))))
