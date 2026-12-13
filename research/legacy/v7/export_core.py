from batch import *
from verify import verdict,consensus
def evaluate(f):
 p,u=load(f)
 d=process(p,u,jobs[f],db)
 data=[]
 for g in d['groups']:
  g['decision'],g['reasons']=verdict(g);g['consensus']=consensus(g)
  g['retrieval_status']=g.pop('status')
  data.append([f,g['title'],g['tid'],g['decision'],g['shift'],g['meter'],g['coverage'],''.join(r['part'] for r in g['items']),' / '.join(g['reasons'])])
 save(d,Path('results')/f)
 return data or [[f,'','','unknown','','',0,'','no stable ID']]
if __name__=='__main__':
 jobs={}
 for src in ['../v5/raw.jsonl',next(Path('../kil').glob('TradR*/results.jsonl'))]:
  for f,grp in groupby(map(json.loads,open(src)),key=lambda v:v[0]):
   jobs[Path(f).stem]=list(settings(list(grp)))
 db=templates('../index.json',{s['sid'] for rows in jobs.values() for s in rows})
 kernel()
 with mp.get_context('fork').Pool(4) as pool,open('summary.csv','w') as dst:
  w=csv.writer(dst);w.writerow('file candidate id decision shift meter coverage proposed_order reasons'.split())
  for r in pool.imap(evaluate,['query']+list(jobs)[:-1]):w.writerows(r)
