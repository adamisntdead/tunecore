from process import *
from verify import verdict
from itertools import groupby
import multiprocessing as mp
def audit(job):
 name,kind,goal,ws=job
 f=Path(name).stem
 if kind.startswith('external'):
  with np.load(Path('held')/(f+'.npz')) as z:p,u=z['p'],z['u']
 else:p,u=load(f)
 groups=process(p,u,list(settings(ws)),db)['groups']
 for g in groups:
  if verdict(g)[0]=='accept':
   a=np.array([r['quality'] for r in g['items']]);d=np.array([r['bpm'] for r in g['items']]);print(kind,goal,g['tid'],g['coverage'],round(np.median(a),3),round(np.std(d)/np.mean(d),3),''.join(r['part'] for r in g['items']),flush=True)
 ok=[g['tid'] for g in groups if verdict(g)[0]=='accept']
 return [kind,name,goal,' '.join(ok),' '.join(g['tid'] for g in groups),'; '.join(', '.join(verdict(g)[1]) for g in groups),int(goal in ok),int(any(x!=goal for x in ok))]
if __name__=='__main__':
 jobs=[]
 refs=collections.defaultdict(set)
 for r in csv.DictReader(open('../v5/references.csv')):refs[r['file']].add(r['reference'])
 outside=[r['target'] for r in csv.DictReader(open('external_ids.csv')) if r['second']=='0']
 for kind,path in [('prior','../v5/raw.jsonl'),('prior_removed','../v5/missing.jsonl'),('external','../predictions/matcher.jsonl'),('external_removed','exclude.jsonl')]:
  if not Path(path).exists():continue
  for i,(name,grp) in enumerate(groupby(map(json.loads,open(path)),key=lambda r:r[0])):
   ws=list(grp)
   if kind.startswith('prior') and len(refs[name])!=1:continue
   goal=outside[i] if kind.startswith('external') else next(iter(refs[name]))
   jobs.append((name,kind,goal,ws))
 db=templates('../index.json',{s['sid'] for _,_,_,ws in jobs for s in settings(ws)})
 with mp.get_context('fork').Pool(4) as pool,open('audit7.csv','w') as dst:
  w=csv.writer(dst);w.writerow('batch file target accepted candidates reasons correct wrong'.split())
  for r in pool.imap(audit,jobs):w.writerow(r);dst.flush()
