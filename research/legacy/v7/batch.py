from process import *
import multiprocessing as mp
from itertools import groupby
def run(f):
 p,u=load(f)
 doc=process(p,u,jobs[f],db)
 save(doc,Path('results')/f)
 for g in doc['groups']:print(f,g['title'],g['coverage'],''.join(r['part'] for r in g['items']),flush=True)
if __name__=='__main__':
 jobs={}
 for src in ['../v5/raw.jsonl',next(Path('../kil').glob('TradR*/results.jsonl'))]:
  for f,grp in groupby(map(json.loads,open(src)),key=lambda v:v[0]):
   jobs[Path(f).stem]=list(settings(list(grp)))
 db=templates('../index.json',{s['sid'] for rows in jobs.values() for s in rows})
 kernel()
 with mp.get_context('fork').Pool(4) as pool:pool.map(run,['query']+list(jobs)[:-1])
