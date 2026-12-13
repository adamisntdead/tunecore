from outside import *
import sqlite3,edlib
c=sqlite3.connect(sys.argv[1])
db=c.execute("select x,search_key from tuneindex join tunekeys on tunekeys.tuneid=tuneindex.id where source=1 and length(search_key)>=50 order by tuneindex.id").fetchall()
print(len(db),'keys. Missing targets',set(targets.values())-{str(x) for x,k in db})
def match(job):
 f,t,q=job;best=len(q)+1;pick=None;ids=set()
 for x,k in db:
  d=edlib.align(q,k,mode='HW',task='distance',k=best)['editDistance']
  if d<0:continue
  if d<best:best=d;pick=x;ids=set()
  ids.add(x)
 return identify(f),t,pick,len(ids),best
if __name__=='__main__':
 with mp.Pool(4) as pool:
  result={(r,t):(x,n,d) for r,t,x,n,d in pool.map(match,map(json.loads,open('predictions/tp.jsonl')))}
 with open('comparison6.csv','w') as dst:
  w=csv.writer(dst)
  for i,r in enumerate(csv.reader(open('contest.csv'))):
   w.writerow(r+(['tp_proxy','tie_count','distance'] if not i else list(result[(r[0],int(r[1]))])))
